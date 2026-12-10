import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {instagramApi,instagramPage,buildQueue,cleanHandle,parseLead} from '../src/instagram-leads.mjs';
const O='https://masonpalmer.co';
function d1(){
 const sql=new DatabaseSync(':memory:');
 const stmt=(q,args=[])=>({bind:(...a)=>stmt(q,a),all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>{const r=sql.prepare(q).run(...args);return {meta:{changes:Number(r.changes)}};}});
 return {sql,prepare:q=>stmt(q),batch:async items=>{sql.exec('BEGIN');try{const out=[];for(const x of items)out.push(await x.run());sql.exec('COMMIT');return out;}catch(e){sql.exec('ROLLBACK');throw e;}}};
}
const post=body=>new Request(O+'/admin/api/instagram/leads',{method:'POST',headers:{'Content-Type':'application/json',Origin:O,'Sec-Fetch-Site':'same-origin'},body:JSON.stringify(body)});
test('handles and fields are validated',()=>{
 assert.equal(cleanHandle('@Run.PDX_'),'run.pdx_');
 assert.equal(cleanHandle('https://www.instagram.com/climb.pdx/'),'climb.pdx');
 assert.equal(cleanHandle('bad handle'),null);
 assert.equal(parseLead({handle:'a',stage:'dmed'},true),null);
 assert.equal(parseLead({handle:'a',comment_1_post:'https://evil.example/p/1'},false),null);
 assert.equal(parseLead({handle:'a',extra:1},false),null);
 assert.deepEqual(parseLead({handle:'a',score:4},false),{handle:'a',fields:{score:4}});
});
test('import, update, queue and owner Done flow',async()=>{
 const db=d1(),env={PRACTICE_DB:db};
 let r=await (await instagramApi(post({action:'import',leads:[{handle:'@climber1',niche:'climber',source:'#pdxclimbing'},{handle:'climber1'}]}),env,O)).json();
 assert.deepEqual(r,{ok:true,inserted:1,skipped:0});
 r=await (await instagramApi(post({action:'import',leads:[{handle:'climber1'}]}),env,O)).json();
 assert.equal(r.skipped,1);
 const cross=new Request(O+'/admin/api/instagram/leads',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://evil.example'},body:'{}'});
 assert.equal((await instagramApi(cross,env,O)).status,403);
 r=await (await instagramApi(post({action:'update',updates:[{handle:'climber1',score:5,angle:'Forearm pump',comment_1:'Nice send!',comment_1_post:'https://www.instagram.com/p/abc/',dm_draft:'Hey!'},{handle:'ghost',score:1}]}),env,O)).json();
 assert.deepEqual(r,{ok:true,updated:1,missing:['ghost']});
 const list=await (await instagramApi(new Request(O+'/admin/api/instagram/leads?stage=new'),env,O)).json();
 assert.equal(list.leads[0].angle,'Forearm pump');
 const q=await (await instagramApi(new Request(O+'/admin/api/instagram/queue'),env,O)).json();
 assert.equal(q.counts.like,1);
 // move to liked via API, then it should not be in today's comment queue (age 0)
 await instagramApi(post({action:'update',updates:[{handle:'climber1',stage:'liked'}]}),env,O);
 db.sql.exec("UPDATE practice_instagram_leads SET last_touch_at='"+new Date().toISOString()+"'");
 const rows=db.sql.prepare('SELECT * FROM practice_instagram_leads').all();
 assert.equal(buildQueue(rows,[]).comment.length,0);
 const later=new Date(Date.now()+36*3600000);
 assert.equal(buildQueue(rows,[],later).comment.length,1);
 const stats=await (await instagramApi(new Request(O+'/admin/api/instagram/stats?days=7'),env,O)).json();
 assert.equal(stats.events.length,1);
});
test('queue respects daily caps',()=>{
 const now=new Date();
 const rows=Array.from({length:40},(_,i)=>({handle:'h'+i,stage:'new',score:4,dm_draft:'x',comment_1:'y',created_at:''}));
 const events=Array.from({length:20},()=>({stage:'liked',at:now.toISOString()}));
 assert.equal(buildQueue(rows,events,now).like.length,5);
});
test('owner page renders and rejects forged posts',async()=>{
 const db=d1(),env={PRACTICE_DB:db};
 const render=(b,s=200)=>new Response(b,{status:s});
 const res=await instagramPage(new Request(O+'/admin/leads/instagram'),env,O,render);
 assert.equal(res.status,200);assert.match(await res.text(),/Instagram leads/);
 const forged=new Request(O+'/admin/leads/instagram',{method:'POST',headers:{Origin:O,'Content-Type':'application/x-www-form-urlencoded'},body:'proof=x'});
 assert.equal((await instagramPage(forged,env,O,render)).status,403);
});
test('warm leads skip like and comment and lead the DM list',async()=>{
 const db=d1(),env={PRACTICE_DB:db};
 await instagramApi(post({action:'import',leads:[{handle:'fan1',warm:true,source:'liked your post'},{handle:'cold1'}]}),env,O);
 await instagramApi(post({action:'update',updates:[{handle:'fan1',score:2,dm_draft:'Thanks for the like!'},{handle:'cold1',score:5,dm_draft:'Hi',comment_1:'c'}]}),env,O);
 db.sql.exec("UPDATE practice_instagram_leads SET stage='commented', last_touch_at='2020-01-01T00:00:00Z' WHERE handle='cold1'");
 const rows=db.sql.prepare('SELECT * FROM practice_instagram_leads').all();
 const q=buildQueue(rows,[]);
 assert.deepEqual(q.dm.map(r=>r.handle),['fan1','cold1']);
 assert.equal(q.dm[0].score,2);
 assert.equal(q.like.length,0);
 assert.equal(parseLead({handle:'a',warm:'yes'},true),null);
});
test('job API needs the bearer token and only reaches handles and leads',async()=>{
 const {instagramJobApi}=await import('../src/instagram-leads.mjs');
 const T='a'.repeat(64),db=d1(),env={PRACTICE_DB:db,PRACTICE_INSTAGRAM_JOB_TOKEN:T};
 const call=(path,opts={},tok=T)=>instagramJobApi(new Request(O+path,{...opts,headers:{...(tok?{Authorization:'Bearer '+tok}:{}),...(opts.headers||{})}}),env,O);
 assert.equal((await instagramJobApi(new Request(O+'/api/instagram/handles'),{PRACTICE_DB:db},O)).status,503);
 assert.equal((await call('/api/instagram/handles',{},null)).status,401);
 assert.equal((await call('/api/instagram/handles',{},'b'.repeat(64))).status,401);
 assert.equal((await call('/api/instagram/queue')).status,404);
 assert.equal((await call('/api/instagram/leads',{method:'POST',body:'{}'})).status,415);
 const body=JSON.stringify({action:'import',leads:[{handle:'@pdx.runner',warm:true,source:'liked your post on Dec 9'}]});
 let r=await (await call('/api/instagram/leads',{method:'POST',headers:{'Content-Type':'application/json'},body})).json();
 assert.equal(r.inserted,1);
 r=await (await call('/api/instagram/leads',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'update',updates:[{handle:'pdx.runner',score:4,dm_draft:'Hey'}]})})).json();
 assert.equal(r.updated,1);
 assert.deepEqual((await (await call('/api/instagram/handles')).json()).handles,['pdx.runner']);
 assert.equal((await (await call('/api/instagram/leads?stage=new')).json()).leads.length,1);
});
