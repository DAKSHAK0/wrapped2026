import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, readFileSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import W from './engine.js';
import {session,report} from './wrapped.mjs';

const day = W.calendar(2026,'UTC');
const stamp = '2026-01-02T11:00:00Z';
const user = text => ({message:{author:{role:'user'},create_time:stamp,content:{parts:[text]}}});
const chat = {id:'a',title:'Origami',create_time:1700000000,current_node:'b',mapping:{
  a:user('paper folds'),b:{parent:'a',message:{author:{role:'assistant'}}},c:user('unused branch')
}};
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(),'wrapped-test-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}

test('local year boundaries and milliseconds',()=>{
  const local=W.calendar(2026,'Europe/Berlin');
  assert.equal(local('2025-12-31T23:00:00Z'),'2026-01-01');
  assert.equal(local(Date.parse('2026-12-31T23:00:00Z')),null);
  assert.equal(day(Date.parse(stamp)/1000),'2026-01-02');
  assert.equal(day('bad'),null);
});
test('active branch in an older conversation, no assistant messages',()=>{
  const row=W.chat(chat,day);
  assert.equal(row.start,null);
  assert.equal(row.words,2);
  assert.equal(row.messages,1);
  assert.ok(!row.topics.includes('unused'));
  assert.equal(W.chat({...chat,mapping:{b:{...user('hidden'),message:{...user('hidden').message,metadata:{is_visually_hidden_from_conversation:true}}}}},day),null);
});
test('stream split inside escaped strings and reject truncated JSON',async()=>{
  const raw=JSON.stringify([{text:'a " } { 🦙 \\ b'},chat]);
  const result=[];
  for await(const x of W.objects([...raw])) result.push(x);
  assert.deepEqual(result,JSON.parse(raw));
  for(const bad of ['[{},]','[{}','{}','[] []','[{}{}]'])
    await assert.rejects(async()=>{ for await(const x of W.objects([bad])) void x; });
});
test('deduplicate sources and count active days, threads and months separately',()=>{
  const meta=W.record('ChatGPT','a','Origami',stamp,day).finish(true);
  const r=W.record('Codex','a','',stamp,day);
  for(const d of ['2026-01-31','2026-01-31','2026-02-01']) r.add(d,'Paper origami');
  const s=W.summary([meta,r.finish(),W.chat(chat,day),r.finish(),null]);
  assert.deepEqual([s.threads,s.messages,s.days,s.streak,s.metadata],[2,4,3,2,0]);
  assert.deepEqual(s.months.slice(0,2).map(x=>x.threads),[2,1]);
  assert.equal(W.summary([meta]).messages,0);
  assert.equal(W.summary([]).threads,0);
});
test('prefer Codex user events over fallback and skip subagents',async t=>{
  const file=join(temp(t),'rollout-test.jsonl'), warnings={invalidLines:0,noMetadata:0};
  const meta={type:'session_meta',payload:{id:'hello'}};
  const fallback={type:'response_item',timestamp:stamp,payload:{role:'user',type:'message',content:[{type:'input_text',text:'fallback'}]}};
  const event={type:'event_msg',timestamp:stamp,payload:{type:'user_message',message:'paper folds'}};
  const run = (...items)=>{
    writeFileSync(file,items.map(x=>JSON.stringify(x)).join('\n')+'\n{');
    return session(file,day,warnings);
  };
  assert.equal((await run(meta,fallback,event)).words,2);
  assert.equal((await run(meta,fallback)).words,1);
  assert.equal(await run(meta),null);
  meta.payload.source={subagent:{}};
  assert.equal(await run(meta,event),null);
  assert.equal(warnings.invalidLines,3);
});
test('standalone output escapes story text and excludes raw prompts',()=>{
  const html=report({records:[W.chat(chat,day)],story:{headline:'</script><img src=x>'}});
  assert.ok(!html.includes('</script><img'));
  assert.ok(!html.includes('paper folds'));
  assert.ok(!html.includes('src="engine.js"'));
});
test('CLI merges split files and refuses to overwrite',t=>{
  const dir=temp(t), file=join(dir,'data.json'), out=join(dir,'result.html');
  writeFileSync(file,JSON.stringify([chat]));
  const run=()=>execFileSync(process.execPath,['wrapped.mjs','--chatgpt',file,'--chatgpt',file,'--out',out],{stdio:'pipe'});
  assert.equal(JSON.parse(run()).threads,1);
  assert.ok(readFileSync(out,'utf8').includes('Wrapped'));
  assert.throws(run);
});
