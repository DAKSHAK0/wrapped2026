/* Shared by the browser and Node. Everything stays in memory. */
const Wrapped = (() => {
  const skip = new Set(('this that here there what when where who why how would could should ' +
    'your yours about then have will with from into just like also need want make give help ' +
    'please tell more which using user some after before only other first them they their these ' +
    'those being been very every through same again check than best something everything ' +
    'create build write find next work review make read does show suggest explain look ' +
    'lets project chatgpt codex chat chats file files code http https com www').split(' '));

  function localDate(zone) {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit'
    });
    return stamp => {
      if (!stamp || typeof stamp === 'boolean') return null;
      const n = Number(stamp);
      const date = new Date(Number.isFinite(n) ? (n < 1e11 ? n * 1000 : n) : stamp);
      if (!Number.isFinite(+date)) return null;
      const parts = Object.fromEntries(fmt.formatToParts(date).map(p => [p.type, p.value]));
      return [parts.year, parts.month, parts.day].join('-');
    };
  }

  // Inclusive dates. On Feb 29 the previous anniversary is Feb 28.
  function period(year, zone, now = Date.now()) {
    if (year != null) {
      if (!Number.isInteger(year) || year < 2000 || year > 2100)
        throw Error('Choose a year from 2000 to 2100.');
      return {start:year+'-01-01', end:year+'-12-31'};
    }
    const end = localDate(zone)(now);
    const [y,m,d] = end.split('-').map(Number);
    const last = new Date(Date.UTC(y-1,m,0)).getUTCDate();
    const start = new Date(Date.UTC(y-1,m-1,Math.min(d,last)+1)).toISOString().slice(0,10);
    return {start,end};
  }

  function calendar(range, zone) {
    const {start,end} = typeof range === 'object' && range ? range : period(range,zone);
    const date = localDate(zone);
    return stamp => {
      const d = date(stamp);
      return d && d >= start && d <= end ? d : null;
    };
  }

  function ranked(map) {
    return [...map].sort((a,b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }

  function terms(text, counts) {
    const clean = text.toLowerCase().replace(/https?:\S+|\S+@\S+|\S*[\\/._]\S*|\S*\d\S*/gu, ' ');
    const words = clean.match(/[\p{L}\p{M}]+/gu) || [];
    for (const w of new Set(words)) {
      if ((w.length >= 4 || w === 'ai') && w.length <= 22 && !skip.has(w)) {
        counts.set(w, (counts.get(w) || 0) + 1);
      }
    }
  }

  function record(source, id, title, created, day) {
    const dates = new Map(), counts = new Map();
    let messages = 0, words = 0;
    return {
      add(stamp, text) {
        const d = day(stamp);
        if (!d) return;
        messages++;
        dates.set(d, (dates.get(d) || 0) + 1);
        if (typeof text !== 'string') return;
        words += (text.match(/[\p{L}\p{M}\p{N}]+/gu) || []).length;
        terms(text.slice(0, 1800), counts);
      },
      finish(indexOnly = false) {
        const start = day(created);
        if (!messages && (!indexOnly || !start)) return null;
        if (title && title !== id) terms(String(title), counts);
        return { source, id: String(id), start, dates: [...dates].sort(), messages, words,
          topics: ranked(counts).slice(0, 8).map(([w]) => w) };
      }
    };
  }

  function chat(c, day) {
    if (!c?.mapping || typeof c.mapping !== 'object') throw Error('Expected a ChatGPT conversations export.');
    const id = c.conversation_id || c.id || c.current_node;
    if (!id) throw Error('Conversation ID missing. Check the export format.');
    const r = record('ChatGPT', id, c.title, c.create_time, day);
    const seen = new Set();
    let node = c.mapping[c.current_node];
    while (node && !seen.has(node)) {
      seen.add(node);
      node = c.mapping[node.parent];
    }
    for (const item of seen.size ? seen : Object.values(c.mapping)) {
      const m = item?.message;
      if (m?.author?.role !== 'user' || m.metadata?.is_visually_hidden_from_conversation ||
          m.content?.content_type === 'user_editable_context') continue;
      const parts = m.content?.parts || [m.content?.text];
      r.add(m.create_time, parts.filter(x => typeof x === 'string').join(' '));
    }
    return r.finish();
  }

  // Consume one object at a time, even when a conversation spans many chunks.
  async function* objects(chunks) {
    let opened = false, closed = false, depth = 0, string = false, escape = false;
    let part = '', any = false, comma = false;
    const invalid = () => { throw Error('Select the unzipped conversations JSON array.'); };
    for await (const chunk of chunks) {
      let begin = depth ? 0 : -1;
      for (let i = 0; i < chunk.length; i++) {
        const ch = chunk[i];
        if (!depth) {
          if (/\s/.test(ch)) continue;
          if (!opened && ch === '[') { opened = true; continue; }
          if (!opened || closed) invalid();
          if (ch === ']' && !comma) { closed = true; continue; }
          if (ch === ',' && any && !comma) { comma = true; continue; }
          if (ch !== '{' || (any && !comma)) invalid();
          begin = i; depth = 1; comma = false; continue;
        }
        if (string) {
          if (escape) escape = false;
          else if (ch === '\\') escape = true;
          else if (ch === '"') string = false;
          continue;
        }
        if (ch === '"') string = true;
        else if (ch === '{') depth++;
        else if (ch === '}' && --depth === 0) {
          let obj;
          try { obj = JSON.parse(part + chunk.slice(begin, i + 1)); }
          catch { invalid(); }
          yield obj;
          part = ''; begin = -1; any = true;
        }
      }
      if (begin >= 0) part += chunk.slice(begin);
    }
    if (!closed || depth) invalid();
  }

  function unique(records) {
    const byId = new Map();
    for (const row of records) {
      if (!row) continue;
      const key = row.source + '/' + row.id;
      if (!byId.has(key) || byId.get(key).messages < row.messages) byId.set(key, row);
    }
    return [...byId.values()];
  }

  function summary(records, range) {
    const rows = unique(records), days = new Map(), topics = new Map();
    const months = [];
    const monthIndex = new Map();
    const cursor = new Date(range.start.slice(0,7)+'-01');
    while (cursor.toISOString().slice(0,10) <= range.end) {
      const key = cursor.toISOString().slice(0,7);
      monthIndex.set(key,months.length);
      months.push({key, threads:0, messages:0, terms:new Map()});
      cursor.setUTCMonth(cursor.getUTCMonth()+1);
    }
    const sources = {Codex:0, ChatGPT:0};
    let messages = 0, words = 0, metadata = 0;
    const bump = (map, key) => map.set(key, (map.get(key) || 0) + 1);
    for (const r of rows) {
      sources[r.source]++;
      messages += r.messages; words += r.words;
      if (!r.messages) metadata++;
      const active = new Set();
      for (const [d, n] of r.messages ? r.dates : [[r.start,0]]) {
        bump(days, d);
        const index = monthIndex.get(d.slice(0,7));
        months[index].messages += n;
        active.add(index);
      }
      for (const w of r.topics) bump(topics,w);
      for (const i of active) {
        months[i].threads++;
        for (const w of r.topics) bump(months[i].terms,w);
      }
    }
    let prev, run = 0, streak = 0, end;
    const dates = [...days.keys()].sort();
    for (const d of dates) {
      run = Date.parse(d) - prev === 86400000 ? run + 1 : 1;
      prev = Date.parse(d);
      if (run > streak) { streak = run; end = d; }
    }
    return {threads:rows.length, sources, messages, words, metadata, days:days.size, streak, end,
      first:dates[0], last:dates.at(-1), peak:ranked(days)[0],
      topics:ranked(topics).slice(0,10),
      months:months.map(m => ({...m,terms:ranked(m.terms).slice(0,3)}))};
  }
  return {period, calendar, record, chat, objects, unique, summary};
})();
if (typeof module !== 'undefined') module.exports = Wrapped;
