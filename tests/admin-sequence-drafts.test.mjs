import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {parseSequenceDraft,saveSequenceDraft,loadSequenceDraft,listSequenceDrafts,sequencePipelines,buildSequencePreview,sequencePreviewClientSource,sequenceTriggerLimit} from '../src/admin-sequence-drafts.mjs';
const d={id:'294fffdf-a64e-4b38-8b4a-588dc5c62046',revision:0,name:'Demo draft',trigger:'booking_confirmed',
steps:[{type:'wait',amount:2,unit:'hours'},{type:'email',subject:'Hello',body:'{{first_name}}'},{type:'sms',body:''}]};
const read=d=>parseSequenceDraft(JSON.stringify(d));
const canonical=({trigger,pipeline,stage,...data})=>({
  ...data,triggers:[trigger==="lead_stage_entered"?{trigger,pipeline,stage}:{trigger}],
});
test('draft validation bounds trigger, allowed steps, delays, and payload size',()=>{
  assert.deepEqual(read(d),canonical(d));
  for(const change of [{id:'invalid'},{revision:1.2},{trigger:'unsupported'},
    {steps:[{type:'wait',amount:31,unit:'days'}]},{steps:[{type:'sms',body:'x'.repeat(481)}]},
    {steps:[{type:'email',subject:'a\nb',body:''}]},{steps:[{type:'unsupported'}]}])
    assert.equal(read({...d,...change}),null);
  assert.deepEqual(read({...d,enabled:true}).steps,d.steps);
  assert.equal(Object.hasOwn(read({...d,enabled:true}),'enabled'),false);
});
test('saves and reopens only draft data, protecting concurrent changes',async()=>{
  const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../migrations/0019_admin_sequence_drafts.sql',import.meta.url),'utf8'));
  const db={prepare(q){return {bind(...args){return {async run(){
    const s=sql.prepare(q);return s.columns().length?{results:s.all(...args)}:{meta:s.run(...args)};
  }};}};}};
  assert.equal(await saveSequenceDraft(db,d),true);
  assert.equal(await saveSequenceDraft(db,d),false);
  assert.deepEqual(await loadSequenceDraft(db,d.id),canonical({...d,revision:1}));
  assert.equal(await saveSequenceDraft(db,{...d,revision:1,name:'Changed'}),true);
  assert.equal(await saveSequenceDraft(db,{...d,revision:1,name:'Old tab'}),false);
  assert.equal((await listSequenceDrafts(db))[0].revision,2);
  assert.equal((await loadSequenceDraft(db,d.id)).name,'Changed');
});

test("only concrete boards and a stage on that board are accepted",()=>{
  const trigger="lead_stage_entered";
  assert.deepEqual(Object.keys(sequencePipelines),["b2b","b2c","facebook","instagram"]);
  for(const [pipeline,{stages}] of Object.entries(sequencePipelines))
    for(const [stage] of stages)
      assert.deepEqual(read({...d,trigger,pipeline,stage}),canonical({...d,trigger,pipeline,stage}));
  for(const [pipeline,stage] of [["all","new"],["b2b","paid"],["b2c","engaged"],["instagram","closed"],
     ["facebook","followed_up"],["constructor","new"],[[], "new"], [{toString:null}, "new"]])
    assert.equal(read({...d,trigger,pipeline,stage}),null);
  assert.equal(read({...d,trigger,pipeline:"b2b"}),null);
  assert.deepEqual(read({...d,pipeline:"all",stage:"new"}),canonical(d));
  assert.equal(read({...d,steps:[{type:"wait",amount:1,unit:{toString:null}}]}),null);
  const byteLimit={...d,steps:Array.from({length:8},()=>({type:"email",subject:"",body:"日".repeat(1500)}))};
  assert.equal(read(byteLimit),null);
});
test("scoped trigger and manual call serialize as draft only in the legacy schema",async()=>{
  const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../migrations/0019_admin_sequence_drafts.sql',import.meta.url),'utf8'));
  const db={prepare(q){return {bind(...args){return {async run(){
    const s=sql.prepare(q);return s.columns().length?{results:s.all(...args)}:{meta:s.run(...args)};
  }};}};}};
  const step={type:"call",note:"Ask about a good time to follow up.",dueHours:48};
  const scoped={...d,trigger:"lead_stage_entered",pipeline:"instagram",stage:"replied",steps:[...d.steps,step]};
  assert.equal(await saveSequenceDraft(db,{...scoped,steps:[{type:"call",dueHours:721}]}),false);
  assert.equal(await saveSequenceDraft(db,{...scoped,steps:[{type:"call",dueHours:"24"}]}),false);
  assert.equal(await saveSequenceDraft(db,scoped),true);
  const row=sql.prepare("SELECT trigger_key,steps_json FROM practice_sequence_drafts").get();
  assert.equal(row.trigger_key,"lead_stage_entered:instagram:replied");
  assert.deepEqual(JSON.parse(row.steps_json).at(-1),step);
  assert.deepEqual(await loadSequenceDraft(db,d.id),canonical({...scoped,revision:1}));
  assert.equal(await saveSequenceDraft(db,{...scoped,revision:1,name:"Moved draft",stage:"booked"}),true);
  assert.equal(await saveSequenceDraft(db,{...scoped,revision:1,name:"Stale copy"}),false);
  assert.equal((await loadSequenceDraft(db,d.id)).triggers[0].stage,"booked");
  assert.equal(await saveSequenceDraft(db,{...d,revision:2}),true);
  assert.deepEqual(await loadSequenceDraft(db,d.id),canonical({...d,revision:3}));
});
test("fictional preview is deterministic, preserves order, and never schedules or sends",()=>{
  const draft={steps:[
    {type:"sms",body:"Hi {{ first_name }}. {{unknown}}"},
    {type:"wait",amount:2,unit:"hours"},
    {type:"call",note:"Review {{phone}}",dueHours:18},
    {type:"wait",amount:1,unit:"days"},
    {type:"email",subject:"Hi {{full_name}}",body:"<img onerror=example> {{email}}"},
    {type:"wait",amount:99999,unit:"hours"},
    {type:"untrusted",amount:1},
  ]};
  const expected={contact:{name:"Avery Sample",firstName:"Avery",email:"avery@example.com",phone:"(503) 555-0142"},timeline:[
    {type:"sms",offsetMinutes:0,body:"Hi Avery. {{unknown}}"},
    {type:"wait",offsetMinutes:120,amount:2,unit:"hours"},
    {type:"call",offsetMinutes:120,note:"Review (503) 555-0142",dueHours:18},
    {type:"wait",offsetMinutes:1560,amount:1,unit:"days"},
    {type:"email",offsetMinutes:1560,subject:"Hi Avery Sample",body:"<img onerror=example> avery@example.com"},
    {type:"wait",offsetMinutes:1560,amount:0,unit:"hours"},
  ]};
  assert.deepEqual(buildSequencePreview(draft),expected);
  assert.deepEqual(JSON.parse(runInNewContext(`JSON.stringify(${sequencePreviewClientSource}(draft))`,{draft})),expected);
});

const scopedBranch=(pipeline,stage)=>({trigger:"lead_stage_entered",pipeline,stage});
test("validates ordered OR branches, rejects duplicates, and bounds possible trigger count",()=>{
  const {trigger,...base}=d;
  const booking={trigger};
  const branches=[booking,scopedBranch("b2c","checkout"),scopedBranch("facebook","checkout")];
  assert.deepEqual(read({...base,triggers:branches}).triggers,branches);
  assert.deepEqual(read({...base,triggers:[{...booking,enabled:true}]}).triggers,[booking]);
  for(const invalid of [[],null,"booking_confirmed",[null],[[]],[{}],[booking,booking],
    [branches[1],{...branches[1]}],[scopedBranch("all","new")],[{...booking,stage:"new"}]])
    assert.equal(read({...base,triggers:invalid}),null);
  for(const stray of [{trigger},{pipeline:"b2c"},{stage:"checkout"}])
    assert.equal(read({...base,triggers:branches,...stray}),null);
  const unique=sequencePipelines.instagram.stages.map(([stage])=>scopedBranch("instagram",stage));
  assert.equal(read({...base,triggers:unique}),null);
  assert.equal(read({...base,triggers:unique.slice(0,sequenceTriggerLimit)}).triggers.length,sequenceTriggerLimit);
});
test("keeps old disk trigger formats, round-trips OR conditions, and protects stale revisions",async()=>{
  const sql=new DatabaseSync(":memory:");sql.exec(readFileSync(new URL("../migrations/0019_admin_sequence_drafts.sql",import.meta.url),"utf8"));
  const db={prepare(q){return {bind(...args){return {async run(){
    const statement=sql.prepare(q);return statement.columns().length?{results:statement.all(...args)}:{meta:statement.run(...args)};
  }};}};}};
  const legacy={...d,trigger:"lead_stage_entered",pipeline:"facebook",stage:"engaged"};
  sql.prepare("INSERT INTO practice_sequence_drafts(id,name,trigger_key,steps_json) VALUES(?,?,?,?)")
    .run(legacy.id,legacy.name,"lead_stage_entered:facebook:engaged",JSON.stringify(legacy.steps));
  const previous=await loadSequenceDraft(db,d.id);
  assert.deepEqual(previous,canonical({...legacy,revision:1}));
  const triggers=[...previous.triggers,{trigger:"booking_confirmed"},scopedBranch("b2c","checkout")];
  const draft={...previous,triggers};
  assert.equal(await saveSequenceDraft(db,draft),true);
  assert.equal(await saveSequenceDraft(db,previous),false);
  const key=()=>sql.prepare("SELECT trigger_key FROM practice_sequence_drafts").get().trigger_key;
  assert.equal(key(),'or:v1:["lead_stage_entered:facebook:engaged","booking_confirmed","lead_stage_entered:b2c:checkout"]');
  assert.deepEqual(await loadSequenceDraft(db,d.id),{...draft,revision:2});
  const [list]=await listSequenceDrafts(db);
  assert.deepEqual(list.triggers,triggers);
  assert.equal(list.triggerCount,3);
  assert.equal(list.stepCount,3);
  assert.equal(await saveSequenceDraft(db,{...draft,revision:2,triggers:[triggers[2]]}),true);
  assert.equal(key(),"lead_stage_entered:b2c:checkout");
  const forceMalformed=sql.prepare("UPDATE practice_sequence_drafts SET trigger_key=?");
  for(const broken of ["or:v2:[]","or:v1:Undefined",'or:v1:["lead_created","lead_created"]','or:v1:[{},{}]']){
    forceMalformed.run(broken);
    assert.equal(await loadSequenceDraft(db,d.id),null);
    assert.deepEqual((await listSequenceDrafts(db))[0].triggers,[]);
  }
});
