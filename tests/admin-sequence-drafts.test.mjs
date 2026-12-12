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

test("rich email validates and round-trips subject, preheader, native blocks and regenerated plaintext",async()=>{
  const sql=new DatabaseSync(":memory:");
  sql.exec(readFileSync(new URL("../migrations/0019_admin_sequence_drafts.sql",import.meta.url),"utf8"));
  const db={prepare(q){return {bind(...args){return {async run(){
    const s=sql.prepare(q);return s.columns().length?{results:s.all(...args)}:{meta:s.run(...args)};
  }};}};}};
  const rich={version:1,preheader:"A note for {{first_name}}",blocks:[
    {type:"heading",text:"Welcome, {{first_name}}"},
    {type:"paragraph",text:"A **gentle** note from us. [More](https://masonpalmer.co/book/)"},
    {type:"list",text:"Opt in\nChoose a time"},
    {type:"button",text:"See appointment times",href:"https://masonpalmer.co/book/"},
    {type:"divider"},
  ]};
  const edited={...d,steps:[{type:"email",subject:"Hi {{first_name}}",body:"Untrusted fallback should not be stored",rich}]};
  assert.equal(await saveSequenceDraft(db,edited),true);
  const saved=await loadSequenceDraft(db,d.id),email=saved.steps[0];
  assert.deepEqual(email.rich,rich);
  assert.match(email.body,/A gentle note from us\. More \(https:\/\/masonpalmer\.co\/book\/\)/);
  assert.match(email.body,/• Opt in\n• Choose a time/);
  assert.match(email.body,/See appointment times \(https:\/\/masonpalmer\.co\/book\/\)/);
  assert.doesNotMatch(email.body,/Untrusted|\*\*gentle/);
  assert.deepEqual(buildSequencePreview(saved).timeline[0].preheader,"A note for Avery");
  for(const unsafe of ["javascript:alert(1)","https://evil.test@trusted.test/","http://example.com","https:\\example.com","https://x.test/<img>"]){
    const candidate={...edited,steps:[{...edited.steps[0],rich:{...rich,blocks:[{type:"button",text:"Bad",href:unsafe}]}}]};
    assert.equal(read(candidate),null);
  }
  assert.equal(read({...edited,steps:[{...edited.steps[0],rich:{...rich,blocks:[{type:"script",text:"Bad"}]}}]}),null);
  assert.equal(await saveSequenceDraft(db,{...d,revision:1}),true);
  assert.deepEqual((await loadSequenceDraft(db,d.id)).steps,d.steps);
});

test("optional draft-only entry settings validate booleans and preserve legacy defaults",()=>{
  const enrollment={firstBookingOnly:true,noReentry:false};
  assert.deepEqual(read({...d,enrollment}),{...canonical(d),enrollment});
  assert.deepEqual(read({...d,enrollment:{firstBookingOnly:false,noReentry:true}}),canonical(d));
  for(const bad of [null,{},[],{firstBookingOnly:"true",noReentry:false},{firstBookingOnly:true},
    {firstBookingOnly:false,noReentry:0},{firstBookingOnly:null,noReentry:true}]){
    assert.equal(read({...d,enrollment:bad}),null);
    assert.equal(parseSequenceDraft(JSON.stringify({...d,enrollment:bad}),{partial:true}),null);
  }
  assert.deepEqual(read({...d,enrollment:{...enrollment,enabled:true}}).enrollment,enrollment);
});

test("entry settings round-trip after autosave and strict save alongside OR triggers",async()=>{
  const sql=new DatabaseSync(":memory:");sql.exec(readFileSync(new URL("../migrations/0019_admin_sequence_drafts.sql",import.meta.url),"utf8"));
  const db={prepare(q){return {bind(...args){return {async run(){
    const statement=sql.prepare(q);return statement.columns().length?{results:statement.all(...args)}:{meta:statement.run(...args)};
  }};}};}};
  const enrollment={firstBookingOnly:true,noReentry:false};
  const draft={id:d.id,revision:0,name:"",triggers:[{trigger:"booking_confirmed"},scopedBranch("b2c","")],
    enrollment,steps:[{type:"wait",amount:null,unit:"days"}]};
  assert.equal(await saveSequenceDraft(db,draft,{partial:true}),true);
  assert.deepEqual(await loadSequenceDraft(db,d.id),{...draft,revision:1});
  assert.deepEqual((await listSequenceDrafts(db))[0].enrollment,enrollment);
  const valid={...draft,revision:1,name:"Two starts",triggers:[{trigger:"booking_confirmed"},scopedBranch("b2c","checkout")],steps:[]};
  assert.equal(await saveSequenceDraft(db,valid),true);
  assert.deepEqual(await loadSequenceDraft(db,d.id),{...valid,revision:2});
  assert.equal(await saveSequenceDraft(db,valid),false);
  assert.equal(await saveSequenceDraft(db,{...valid,revision:2,enrollment:{firstBookingOnly:false,noReentry:true}}),true);
  const {enrollment:_default,...withoutDefaults}=valid;
  assert.deepEqual(await loadSequenceDraft(db,d.id),{...withoutDefaults,revision:3});
  assert.equal(sql.prepare("SELECT trigger_key FROM practice_sequence_drafts").get().trigger_key,
    'or:v1:["booking_confirmed","lead_stage_entered:b2c:checkout"]');
  sql.prepare("UPDATE practice_sequence_drafts SET trigger_key=?").run('enrollment:v1:{"key":"booking_confirmed","enrollment":{"firstBookingOnly":true,"noReentry":"false"}}');
  assert.equal(await loadSequenceDraft(db,d.id),null);
  assert.deepEqual((await listSequenceDrafts(db))[0].triggers,[]);
});

test("exit triggers are bounded, validated apart from starts, and support draft-only incomplete editing",()=>{
  const enrollment={firstBookingOnly:false,noReentry:true,
    exitTriggers:[{trigger:"lead_replied"},{trigger:"lead_archived"},scopedBranch("b2c","paid")]};
  assert.deepEqual(read({...d,enrollment}),{...canonical(d),enrollment});
  assert.equal(read({...d,trigger:"lead_replied"}),null);
  assert.equal(read({...d,trigger:"lead_archived"}),null);
  assert.deepEqual(read({...d,enrollment:{...enrollment,exitTriggers:[]}}),canonical(d));
  for(const bad of [null,"lead_replied",[{trigger:"lead_replied"},{trigger:"lead_replied"}],
      [scopedBranch("all","new")],[{trigger:"send_email"}],sequencePipelines.instagram.stages.map(([stage])=>scopedBranch("instagram",stage))]){
    assert.equal(read({...d,enrollment:{...enrollment,exitTriggers:bad}}),null);
  }
  const incomplete={...d,enrollment:{...enrollment,exitTriggers:[{trigger:""},{trigger:"lead_archived"},scopedBranch("b2c","")]}};
  assert.equal(read(incomplete),null);
  assert.deepEqual(parseSequenceDraft(JSON.stringify(incomplete),{partial:true}).enrollment,incomplete.enrollment);
});

test("exit trigger edits reopen with new options without altering the common draft",async()=>{
  const sql=new DatabaseSync(":memory:");sql.exec(readFileSync(new URL("../migrations/0019_admin_sequence_drafts.sql",import.meta.url),"utf8"));
  const db={prepare(q){return {bind(...args){return {async run(){
    const statement=sql.prepare(q);return statement.columns().length?{results:statement.all(...args)}:{meta:statement.run(...args)};
  }};}};}};
  const triggers=sequencePipelines.instagram.stages.slice(0,8).map(([stage])=>scopedBranch("instagram",stage));
  const {trigger:_legacy,...base}=d;
  const enrollment={firstBookingOnly:false,noReentry:true,
    exitTriggers:[{trigger:""},{trigger:"lead_archived"},...triggers.slice(1,7)]};
  const draft={...base,triggers,enrollment};
  assert.equal(await saveSequenceDraft(db,draft,{partial:true}),true);
  assert.deepEqual(await loadSequenceDraft(db,d.id),{...draft,revision:1});
  const complete={...draft,revision:1,enrollment:{...enrollment,exitTriggers:[
    {trigger:"lead_replied"},{trigger:"lead_archived"},...triggers.slice(1,7)]}};
  assert.equal(await saveSequenceDraft(db,complete),true);
  assert.deepEqual(await loadSequenceDraft(db,d.id),{...complete,revision:2});
  assert.equal((await listSequenceDrafts(db))[0].enrollment.exitTriggers.length,8);
});

test("Add tag is bounded draft text, round-trips, and previews without changing contact records",async()=>{
  const sql=new DatabaseSync(":memory:");sql.exec(readFileSync(new URL("../migrations/0019_admin_sequence_drafts.sql",import.meta.url),"utf8"));
  const db={prepare(q){return {bind(...args){return {async run(){
    const statement=sql.prepare(q);return statement.columns().length?{results:statement.all(...args)}:{meta:statement.run(...args)};
  }};}};}};
  const steps=[{type:"wait",amount:2,unit:"hours"},{type:"tag",tag:"Rebook · warm"},{type:"tag",tag:""}];
  const draft={...d,steps};
  assert.deepEqual(read(draft).steps,steps);
  assert.deepEqual(read({...d,steps:[{type:"tag",tag:"  Priority  "}, {type:"tag"}]}).steps,
    [{type:"tag",tag:"Priority"},{type:"tag",tag:""}]);
  for(const tag of [null,12,{}, "x".repeat(81),"invalid\ntag","invalid\u0000tag"])
    assert.equal(read({...d,steps:[{type:"tag",tag}]}),null);
  const withSpacing={...draft,steps:[{type:"tag",tag:"  Rebook · warm  "},...steps]};
  assert.equal(await saveSequenceDraft(db,withSpacing,{partial:true}),true);
  assert.deepEqual(await loadSequenceDraft(db,d.id),canonical({...withSpacing,revision:1}));
  assert.deepEqual(buildSequencePreview(draft).timeline.slice(1),[
    {type:"tag",offsetMinutes:120,tag:"Rebook · warm"},
    {type:"tag",offsetMinutes:120,tag:""},
  ]);
  assert.deepEqual(JSON.parse(runInNewContext(`JSON.stringify(${sequencePreviewClientSource}(draft).timeline)`,{draft})),
    buildSequencePreview(draft).timeline);
});

test("booking triggers save appointment type per branch and preserve unfiltered legacy bookings",async()=>{
 const sql=new DatabaseSync(":memory:");
 sql.exec(readFileSync(new URL("../migrations/0019_admin_sequence_drafts.sql",import.meta.url),"utf8"));
 const db={prepare(q){return {bind(...args){return {async run(){
  const s=sql.prepare(q);return s.columns().length?{results:s.all(...args)}:{meta:s.run(...args)};
 }};}};}};
 const {trigger,...base}=d;
 const any={trigger}, thirty={trigger,appointmentType:"30"}, sixty={trigger,appointmentType:"60"};
 for(const invalid of [{...thirty,appointmentType:"45"},{...thirty,appointmentType:30},{...thirty,trigger:"lead_created"}]){
  assert.equal(read({...base,triggers:[invalid]}),null);
 }
 assert.equal(read({...base,triggers:[thirty,thirty]}),null);
 assert.equal(await saveSequenceDraft(db,{...base,triggers:[thirty]}),true);
 assert.equal(sql.prepare("SELECT trigger_key FROM practice_sequence_drafts").get().trigger_key,"booking_confirmed:30");
 assert.deepEqual((await loadSequenceDraft(db,d.id)).triggers,[thirty]);
 const enrollment={firstBookingOnly:true,noReentry:true,exitTriggers:[thirty]};
 assert.equal(await saveSequenceDraft(db,{...base,revision:1,triggers:[thirty,sixty],enrollment},{partial:true}),true);
 const saved=await loadSequenceDraft(db,d.id);
 assert.deepEqual(saved.triggers,[thirty,sixty]);
 assert.deepEqual(saved.enrollment,enrollment);
 assert.equal(await saveSequenceDraft(db,{...base,revision:2,triggers:[any]}),true);
 assert.deepEqual((await listSequenceDrafts(db))[0].triggers,[any]);
});
