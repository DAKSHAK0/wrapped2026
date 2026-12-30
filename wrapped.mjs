import {createReadStream, existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync} from 'node:fs';
import {homedir} from 'node:os';
import {join, resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline';
import {parseArgs} from 'node:util';
import W from './engine.js';

const read = p => readFileSync(p, 'utf8');
const asset = p => read(new URL(p, import.meta.url));
const json = p => {
  try { return JSON.parse(read(p)); }
  catch { throw Error('Cannot read input. Check the file path and JSON syntax.'); }
};

function* rollouts(dir) {
  if (!existsSync(dir)) return;
  for (const f of readdirSync(dir, {withFileTypes:true})) {
    if (f.isDirectory()) yield* rollouts(join(dir, f.name));
    if (f.isFile() && /^rollout-.*\.jsonl$/.test(f.name)) yield join(dir, f.name);
  }
}

export async function session(path, day, warnings) {
  const lines = createInterface({input:createReadStream(path, 'utf8'), crlfDelay:Infinity});
  let events, fallback, hasEvents = false;
  for await (const line of lines) {
    if (!line.trim()) continue;
    let obj;
    try { obj = JSON.parse(line); }
    catch { warnings.invalidLines++; continue; }
    const p = obj?.payload;
    if (!p) continue;
    if (obj.type === 'session_meta' && !events) {
      if (!p.id || p.source?.subagent || p.source === 'subagent') return null;
      const make = () => W.record('Codex', p.id, '', p.timestamp || obj.timestamp, day);
      events = make(); fallback = make();
    }
    if (!events) continue;
    if (obj.type === 'event_msg' && p.type === 'user_message') {
      hasEvents = true;
      events.add(obj.timestamp, p.message);
    }
    if (obj.type === 'response_item' && p.type === 'message' && p.role === 'user') {
      const text = (p.content || []).filter(x => x.type === 'input_text').map(x => x.text).join(' ');
      if (text && !/^\s*(?:<(?:environment_context|permissions instructions|skills_instructions|user_instructions|turn_aborted)|# AGENTS\.md instructions)/i.test(text))
        fallback.add(obj.timestamp, text);
    }
  }
  if (!events) warnings.noMetadata++;
  return (hasEvents ? events : fallback)?.finish() || null;
}

export function report(data) {
  const safe = JSON.stringify(data).replaceAll('<', '\\u003c');
  return asset('index.html')
    .replace('<script src="engine.js"></script>', () => '<script>' + asset('engine.js') + '</script>')
    .replace('/*DATA*/null', () => safe);
}

async function main() {
  const flag = {type:'boolean'}, str = {type:'string'}, files = {...str, multiple:true};
  const {values:v} = parseArgs({options:{
    codex:flag, home:str, year:str, zone:str, out:str, index:files, chatgpt:files, story:str, help:flag
  }});
  if (v.help) {
    console.log('node wrapped.mjs [--codex] [--home CODEX_HOME] [--index threads.json] [--chatgpt conversations.json] [--year 2026] [--zone Europe/Paris] [--story story.json] [--out private/Wrapped.html]');
    return;
  }
  const year = Number(v.year || 2026), zone = v.zone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw Error('Choose a year from 2000 to 2100.');
  const day = W.calendar(year,zone), rows = [], warnings = {invalidLines:0,noMetadata:0};
  if (v.codex || v.home) {
    const root = v.home || process.env.CODEX_HOME || join(homedir(),'.codex');
    for (const folder of ['sessions','archived_sessions']) {
      for (const path of rollouts(join(root,folder))) {
        const row = await session(path,day,warnings);
        if (row) rows.push(row);
      }
    }
  }
  for (const file of v.index || []) {
    const index = json(file);
    for (const t of index.threads || index) {
      const source = String(t.kind || t.source || 'codex').toLowerCase();
      if (!['codex','chatgpt'].includes(source) || !t.id || !t.createdAt)
        throw Error('Index rows need id, createdAt and kind (codex or chatgpt).');
      const row = W.record(source==='chatgpt'?'ChatGPT':'Codex',t.id,t.title,t.createdAt,day).finish(true);
      if (row) rows.push(row);
    }
  }
  for (const file of v.chatgpt || []) {
    for await (const obj of W.objects(createReadStream(file,'utf8'))) {
      const row = W.chat(obj,day);
      if (row) rows.push(row);
    }
  }
  const records = W.unique(rows), stats = W.summary(records);
  const story = v.story ? json(v.story) : {};
  if (!story || typeof story !== 'object' || Array.isArray(story)) throw Error('Expected a story object.');
  const out = resolve(v.out || 'private/Wrapped-' + year + '.html');
  if (!out.toLowerCase().endsWith('.html')) throw Error('Use an .html output path.');
  mkdirSync(dirname(out), {recursive:true,mode:0o700});
  writeFileSync(out,report({year,zone,records,story,warnings}),{mode:0o600,flag:'wx'});
  console.log(JSON.stringify({year,zone,...stats,warnings,out},null,2));
  if (!stats.threads) console.error('No activity found. Open the generated file to add a ChatGPT export.');
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(e => {console.error(e.code === 'EEXIST' ? 'Output exists. Use a fresh --out path.' : e.message);process.exitCode=1;});
}
