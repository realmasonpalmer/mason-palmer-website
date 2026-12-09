import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {parseSequenceDraft,saveSequenceDraft,loadSequenceDraft,listSequenceDrafts} from '../src/admin-sequence-drafts.mjs';
const d={id:'294fffdf-a64e-4b38-8b4a-588dc5c62046',revision:0,name:'Demo draft',trigger:'booking_confirmed',
steps:[{type:'wait',amount:2,unit:'hours'},{type:'email',subject:'Hello',body:'{{first_name}}'},{type:'sms',body:''}]};
const read=d=>parseSequenceDraft(JSON.stringify(d));
test('draft validation bounds trigger, allowed steps, delays, and payload size',()=>{
  assert.deepEqual(read(d),d);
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
  assert.deepEqual(await loadSequenceDraft(db,d.id),{...d,revision:1});
  assert.equal(await saveSequenceDraft(db,{...d,revision:1,name:'Changed'}),true);
  assert.equal(await saveSequenceDraft(db,{...d,revision:1,name:'Old tab'}),false);
  assert.equal((await listSequenceDrafts(db))[0].revision,2);
  assert.equal((await loadSequenceDraft(db,d.id)).name,'Changed');
});
