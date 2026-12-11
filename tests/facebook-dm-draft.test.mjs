import test from 'node:test';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {leadsApi} from '../src/leads-api.mjs';
import {renderPipelines,pipelineRows,dmDraftCard,draftCopyScript} from '../src/admin-lead-pipelines.mjs';
import {checkoutLeads} from '../src/checkout-leads.mjs';
const O='https://masonpalmer.co',key='c'.repeat(64);
function d1(){
 const sql=new DatabaseSync(':memory:');
 for(const f of ['0013_checkout_leads','0018_public_booking_lead_gate','0021_lead_pipelines','0033_checkout_lead_social_urls','0036_facebook_lead_dm_draft'])
  sql.exec(readFileSync(new URL('../migrations/'+f+'.sql',import.meta.url),'utf8'));
 sql.exec('CREATE TABLE purchases(id,stripe_session_id);CREATE TABLE practice_bookings(id,purchase_id);CREATE TABLE practice_payments(booking_id)');
 const stmt=(q,args=[])=>({bind:(...a)=>stmt(q,a),all:async()=>({results:sql.prepare(q).all(...args)}),first:async()=>sql.prepare(q).get(...args),run:async()=>({meta:{changes:Number(sql.prepare(q).run(...args).changes)}})});
 return {sql,prepare:q=>stmt(q),batch:async items=>{const out=[];for(const x of items)out.push(await x.run());return out;}};
}
function setup(){
 const db=d1(),env={PRACTICE_DB:db,PRACTICE_LEADS_TOKEN:key};
 const call=async(path,body)=>{
  const r=await leadsApi(new Request(O+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:body&&JSON.stringify(body)}),env,O,x=>x);
  return {status:r.status,...await r.json()};
 };
 return {db,call};
}
test('import accepts an optional dm_draft and GET returns it',async()=>{
 const {call}=setup();
 const r=await call('/api/leads',{segment:'facebook',action:'import',leads:[
  {first:'Fay',last:'Book',dm_draft:'Hi Fay!',facebook_url:'https://www.facebook.com/fay.book'},{first:'Ned',last:'Plain'}]});
 assert.equal(r.status,200);assert.equal(r.inserted.length,2);
 const leads=(await call('/api/leads?segment=facebook')).leads;
 const fay=leads.find(x=>x.name==='Fay Book'),ned=leads.find(x=>x.name==='Ned Plain');
 assert.equal(fay.dm_draft,'Hi Fay!');assert.equal(fay.facebook_url,'https://www.facebook.com/fay.book');
 assert.equal(ned.dm_draft,'');
 assert.equal((await call('/api/leads',{segment:'facebook',action:'import',leads:[{first:'Too',last:'Long',dm_draft:'x'.repeat(601)}]})).status,400);
 assert.equal((await call('/api/leads',{segment:'facebook',action:'import',leads:[{first:'Not',last:'Text',dm_draft:5}]})).status,400);
});
test('update sets dm_draft and notes by id or name, Facebook leads only',async()=>{
 const {db,call}=setup();
 const fb=(await call('/api/leads',{segment:'facebook',action:'import',leads:[{first:'Fay',last:'Book'},{first:'Sam',last:'Twin'}]})).inserted;
 await call('/api/leads',{segment:'facebook',action:'import',leads:[{first:'Sam',last:'Twin',source:'admin-facebook-engaged'}]});
 db.sql.exec("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone,entry_cta) VALUES('web1','browse','','Web Person','w@x.invalid','5035550100','admin-manual')");
 const r=await call('/api/leads',{segment:'facebook',action:'update',updates:[
  {id:fb[0].id,dm_draft:'Hey Fay',notes:'Met at the 5k'},{name:'web person',dm_draft:'no'},{name:'Ghost',notes:'x'}]});
 assert.deepEqual(r,{status:200,ok:true,updated:[fb[0].id],missing:['web person','Ghost'],ambiguous:[]});
 const byName=await call('/api/leads',{segment:'facebook',action:'update',updates:[{name:'fay book',dm_draft:'Second draft'}]});
 assert.deepEqual(byName.updated,[fb[0].id]);
 const fay=(await call('/api/leads?segment=facebook')).leads.find(x=>x.id===fb[0].id);
 assert.equal(fay.dm_draft,'Second draft');assert.equal(fay.notes,'Met at the 5k');
 assert.equal(db.sql.prepare("SELECT dm_draft FROM practice_checkout_leads WHERE id='web1'").get().dm_draft,'');
 // Import skips duplicate names, so make a second Sam Twin directly to test ambiguity.
 db.sql.exec("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone,entry_cta) VALUES('sam2','browse','','Sam Twin','','','admin-facebook')");
 assert.deepEqual((await call('/api/leads',{segment:'facebook',action:'update',updates:[{name:'Sam Twin',notes:'?'}]})).ambiguous,['Sam Twin']);
});
test('update rejects unknown fields, bad keys and oversize batches',async()=>{
 const {call}=setup();
 const bad=async updates=>(await call('/api/leads',{segment:'facebook',action:'update',updates})).status;
 assert.equal(await bad([{id:'a',stage:'contacted'}]),400);
 assert.equal(await bad([{id:'a',name:'b',notes:'x'}]),400);
 assert.equal(await bad([{notes:'x'}]),400);
 assert.equal(await bad([{id:'a'}]),400);
 assert.equal(await bad([{id:'a',dm_draft:'x'.repeat(601)}]),400);
 assert.equal(await bad([{id:'a',notes:'x'.repeat(1001)}]),400);
 assert.equal(await bad(Array.from({length:51},(_,i)=>({id:'i'+i,notes:'x'}))),400);
 assert.equal(await bad(Array.from({length:50},(_,i)=>({id:'i'+i,notes:'x'}))),200);
 assert.equal((await call('/api/leads',{segment:'b2c',action:'update',updates:[{id:'a',notes:'x'}]})).status,400);
});
test('/facebook list keeps its shortcut; Kanban retains the exact profile for its drawer',async()=>{
 const {db,call}=setup();
 await call('/api/leads',{segment:'facebook',action:'import',leads:[{first:'Fay',last:'Book',dm_draft:'Hi <Fay>',facebook_url:'https://www.facebook.com/profile.php?id=12345'}]});
 const rows=await pipelineRows(db,'b2c',await checkoutLeads(db,true,true));
 assert.equal(rows[0].dm_draft,'Hi <Fay>');
 const pretty={product:()=>'',source:()=>'',time:()=>'',activity:()=>''};
 for(const view of ['kanban','list']){
  const html=renderPipelines({segment:'b2c',view,rows,auth:new Map(),pretty,channel:'facebook'});
  assert.match(html,/Hi &lt;Fay&gt;/);if(view==="list"){assert.match(html,/DM draft/);assert.match(html,/data-copy-draft data-draft-url="https:\/\/www\.facebook\.com\/profile\.php\?id=12345">Copy &amp; open profile</);}else{assert.match(html,/<article[^>]+data-kanban-inline/);assert.match(html,/profile\.php\?id=12345/);assert.match(html,/<template data-kanban-content>/);}
 }
 assert.equal(dmDraftCard(''),'');
});

test('missing profile offers a labeled name search and never opens an invalid address',()=>{
 const card=dmDraftCard('Hey!',{name:"Fay & Book",facebook_url:'https://evil.example/profile'});
 assert.match(card,/data-draft-url="https:\/\/www\.facebook\.com\/search\/people\/\?q=Fay%20%26%20Book"/);
 assert.match(card,/Copy &amp; search Facebook/);
 assert.doesNotMatch(card,/evil\.example/);
 assert.match(dmDraftCard('Hi'),/data-copy-draft>Copy</);
 const grouped=dmDraftCard('Hi',{name:'Fay',facebook_url:'https://facebook.com/old',activity:[{dm_draft:'Hi',facebook_url:'https://facebook.com/current'}]});
 assert.match(grouped,/data-draft-url="https:\/\/facebook\.com\/current"/);
});
test('one button click begins clipboard write and opens the profile before the copy resolves',async()=>{
 const trace=[];let click,resolve;
 const url='https://www.facebook.com/fay.book';
 const t={value:'Hey Fay!',focus(){},select(){},};
 const b={parentElement:{querySelector:()=>t},dataset:{draftUrl:url},textContent:'Copy & open profile'};
 vm.runInNewContext(draftCopyScript,{
  document:{addEventListener:(event,handler)=>{assert.equal(event,'click');click=handler;}},
  navigator:{clipboard:{writeText:value=>{trace.push(['copy',value]);return new Promise(r=>resolve=r);}}},
  window:{open:(...args)=>trace.push(['open',...args])},clearTimeout(){},setTimeout(){},
 });
 click({target:{closest:()=>b}});
 assert.deepEqual(trace,[['copy','Hey Fay!'],['open',url,'_blank','noopener,noreferrer']]);
 resolve();await Promise.resolve();
 assert.equal(b.textContent,'Copied');
});
