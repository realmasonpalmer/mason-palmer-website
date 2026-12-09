import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {importB2BLeads} from '../src/b2b-lead-import.mjs';
const key='a'.repeat(64);
const lead={name:'Test Contact',company:'Fixture Practice',email:'test@example.invalid',phone:'',source_url:'https://example.invalid/staff',fit_reason:'Local referral partner'};
const req=(data={leads:[lead]}, opts={})=>new Request('https://masonpalmer.co/api/b2b/leads/import',{
method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},body:JSON.stringify(data),...opts});
test('write only: auth, input validation, transactional insertion and duplicate opacity',async()=>{
 const sql=new DatabaseSync(':memory:');
 for(const file of ['0021_lead_pipelines.sql','0022_b2b_lead_import.sql'])sql.exec(readFileSync(new URL('../migrations/'+file,import.meta.url),'utf8'));
 const db={prepare(query){return {bind(...args){return ()=>sql.prepare(query).run(...args)}}},batch(items){sql.exec('BEGIN');try{const out=items.map(x=>x());sql.exec('COMMIT');return out;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 const env={PRACTICE_B2B_IMPORT_TOKEN:key,PRACTICE_DB:db};
 assert.equal((await importB2BLeads(req(),{})).status,503);
 assert.equal((await importB2BLeads(req(undefined,{method:'GET',body:undefined}),env)).status,405);
 assert.equal((await importB2BLeads(req(undefined,{headers:{Authorization:'Bearer '+'b'.repeat(64)}}),env)).status,401);
 for(const bad of [{...lead,stage:'won'},{...lead,email:''},{...lead,source_url:'javascript:alert(1)'}]){
   assert.equal((await importB2BLeads(req({leads:[lead,bad]}),env)).status,400);
 }
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM practice_business_leads').get().n,0);
 const first=await (await importB2BLeads(req(),env)).json();
 const dup=await (await importB2BLeads(req({leads:[{...lead,email:'TEST@example.invalid'}]}),env)).json();
 assert.deepEqual(first,{ok:true,submitted:1});assert.deepEqual(dup,first);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM practice_business_leads').get().n,1);
 assert.equal(sql.prepare('SELECT source_url FROM practice_business_lead_sources').get().source_url,lead.source_url);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM practice_lead_pipeline_stages').get().n,0);
});
