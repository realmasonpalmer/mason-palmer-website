import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {readRevenueActions} from '../src/admin-revenue-actions.mjs';
import {leadsApi} from '../src/leads-api.mjs';
const O='https://masonpalmer.co',key='a'.repeat(64);
function d1(){
 const sql=new DatabaseSync(':memory:');
 for(const f of ['0013_checkout_leads','0018_public_booking_lead_gate','0021_lead_pipelines','0022_b2b_lead_import','0033_checkout_lead_social_urls','0036_facebook_lead_dm_draft','0034_business_lead_social_urls'])
  sql.exec(readFileSync(new URL('../migrations/'+f+'.sql',import.meta.url),'utf8'));
 sql.exec('CREATE TABLE purchases(id,stripe_session_id);CREATE TABLE practice_bookings(id,purchase_id);CREATE TABLE practice_payments(booking_id)');
 const stmt=(q,args=[])=>({bind:(...a)=>stmt(q,a),all:async()=>({results:sql.prepare(q).all(...args)}),first:async()=>sql.prepare(q).get(...args),run:async()=>({meta:{changes:Number(sql.prepare(q).run(...args).changes)}})});
 return {prepare:q=>stmt(q),batch:async items=>{const out=[];for(const x of items)out.push(await x.run());return out;}};
}
const env={PRACTICE_DB:d1(),PRACTICE_LEADS_TOKEN:key};
const call=async(path,body,token=key)=>{
 const r=await leadsApi(new Request(O+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body&&JSON.stringify(body)}),env,O,x=>x);
 return {status:r.status,...await r.json()};
};
test('one key reads and writes every lead type',async()=>{
 assert.equal((await call('/api/leads?segment=b2c',null,'b'.repeat(64))).status,401);
 const person={first:'Ana',last:'Lee',source:'admin-facebook'};
 const added=await call('/api/leads',{segment:'b2c',action:'import',leads:[person]});
 assert.equal(added.inserted.length,1);
 assert.equal((await call('/api/leads',{segment:'b2c',action:'import',leads:[person]})).skipped.length,1);
 const id=added.inserted[0].id;
 assert.deepEqual((await call('/api/leads',{segment:'b2c',action:'move',updates:[{id,stage:'contacted',from:'new'}]})).moved,[id]);
 assert.equal((await call('/api/leads?segment=b2c&name=ana%20lee')).leads[0].stage,'contacted');
 const biz={name:'Bo',company:'Co',email:'bo@x.invalid',source_url:'https://x.example',fit_reason:'Nearby'};
 assert.equal((await call('/api/leads',{segment:'b2b',action:'import',leads:[biz]})).status,200);
 assert.equal((await call('/api/leads?segment=b2b&stage=new')).total,1);
 assert.equal((await call('/api/leads',{segment:'instagram',action:'import',leads:[{handle:'runner1'}]})).inserted,1);
 assert.deepEqual((await call('/api/leads?segment=instagram&view=handles')).handles,['runner1']);
});

test('segment=facebook reads, adds and moves only Facebook leads',async()=>{
 const web=await call('/api/leads',{segment:'b2c',action:'import',leads:[{first:'Ina',last:'Web',source:'admin-manual',email:'ina@x.invalid',phone:'5035550100'}]});
 const added=await call('/api/leads',{segment:'facebook',action:'import',leads:[{first:'Fay',last:'Book'}]});
 const id=added.inserted[0].id,other=web.inserted[0].id;
 const names=(await call('/api/leads?segment=facebook&limit=500')).leads.map(x=>x.name);
 assert.ok(names.includes('Fay Book'));assert.ok(!names.includes('Ina Web'));
 const moved=await call('/api/leads',{segment:'facebook',action:'move',updates:[{id,stage:'contacted'},{id:other,stage:'contacted'}]});
 assert.deepEqual(moved.moved,[id]);assert.deepEqual(moved.skipped,[other]);
 assert.equal((await call('/api/leads',{segment:'facebook',action:'import',leads:[{first:'No',last:'Pe',source:'admin-instagram'}]})).status,400);
});

test('Instagram-source leads go to the Instagram funnel, never B2C',async()=>{
 const r=await call('/api/leads',{segment:'b2c',action:'import',leads:[{first:'Ina',last:'Gram',source:'admin-instagram',instagram_url:'https://www.instagram.com/ina.gram/'}]});
 assert.equal(r.funnel,'instagram');assert.equal(r.inserted,1);
 assert.ok((await call('/api/leads?segment=instagram&view=handles')).handles.includes('ina.gram'));
 assert.ok(!(await call('/api/leads?segment=b2c&limit=500')).leads.some(x=>x.name==='Ina Gram'));
 assert.equal((await call('/api/leads',{segment:'b2c',action:'import',leads:[{first:'No',last:'Url',source:'admin-instagram'}]})).status,400);
});
test('facebook update saves a real profile link and rejects other hosts',async()=>{
 await call('/api/leads',{segment:'facebook',action:'import',leads:[{first:'Link',last:'Tester'}]});
 const ok=await call('/api/leads',{segment:'facebook',action:'update',updates:[{name:'Link Tester',facebook_url:'https://www.facebook.com/link.tester.1'}]});
 assert.equal(ok.status,200);assert.equal(ok.updated.length,1);
 const row=env.PRACTICE_DB.prepare('SELECT facebook_url FROM practice_checkout_leads WHERE lower(name)=?').bind('link tester');
 assert.equal((await row.all()).results[0].facebook_url,'https://www.facebook.com/link.tester.1');
 const bad=await call('/api/leads',{segment:'facebook',action:'update',updates:[{name:'Link Tester',facebook_url:'https://evil.example/x'}]});
 assert.equal(bad.status,400);
});

test('API credits sent outreach imports and real contact transitions once, never ordinary imports or unrelated moves',async()=>{
 const get=()=>readRevenueActions(env.PRACTICE_DB);
 const baseline=(await get()).total;
 const imported={segment:'facebook',action:'import',leads:[{first:'Contacted',last:'Fixture',stage:'contacted'}]};
 const a=await call('/api/leads',imported);
 assert.equal(a.inserted.length,1);
 assert.equal((await call('/api/leads',imported)).skipped.length,1);
 assert.equal((await call('/api/leads?segment=facebook&name=contacted%20fixture')).leads[0].stage,'contacted');
 assert.equal((await get()).total,baseline+1);
 const fresh=await call('/api/leads',{segment:'facebook',action:'import',leads:[{first:'Fresh',last:'Fixture'}]});
 const id=fresh.inserted[0].id;
 const move=(stage)=>call('/api/leads',{segment:'facebook',action:'move',updates:[{id,stage}]});
 assert.equal((await get()).total,baseline+1);
 assert.deepEqual((await move('contacted')).moved,[id]);
 await move('contacted');
 await move('closed');
 assert.equal((await get()).total,baseline+2);
 const b2b={segment:'b2b',action:'import',leads:[{name:'Paid Outreach',company:'Fixture',email:'fixture@x.invalid',source_url:'https://x.example',fit_reason:'Nearby',stage:'contacted'}]};
 assert.equal((await call('/api/leads',b2b)).status,200);
 assert.equal((await call('/api/leads',b2b)).status,200);
 assert.equal((await get()).total,baseline+3);
 await call('/api/leads',{segment:'instagram',action:'import',leads:[{handle:'sales.fixture'}]});
 const ig=(stage)=>call('/api/leads',{segment:'instagram',action:'update',updates:[{handle:'sales.fixture',stage}]});
 await ig('liked');await ig('dmed');await ig('dmed');await ig('followed_up');
 assert.equal((await get()).total,baseline+5);
});
