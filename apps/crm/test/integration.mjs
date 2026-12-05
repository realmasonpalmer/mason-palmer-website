import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createWorker} from '../src/worker.mjs';
const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('../migrations/0001_init.sql',import.meta.url),'utf8'));
const statement=(sql,args=[])=>({
 bind:(...args)=>statement(sql,args),
 first:async()=>sqlite.prepare(sql).get(...args)||null,
 all:async()=>({results:sqlite.prepare(sql).all(...args)}),
 run:async()=>({meta:sqlite.prepare(sql).run(...args)})
});
const DB={prepare:statement,async batch(stmts){sqlite.exec('BEGIN');try{for(const x of stmts)await x.run();sqlite.exec('COMMIT');}catch(e){sqlite.exec('ROLLBACK');throw e}}};
const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const jwk={...await crypto.subtle.exportKey('jwk',keys.publicKey),kid:'test-key'};
const owner='owner@example.test', team='mason-test.cloudflareaccess.com', aud='test-audience';
const encode=s=>Buffer.from(JSON.stringify(s)).toString('base64url');
async function sign(claims={}){
 const token=encode({alg:'RS256',kid:jwk.kid})+'.'+encode({iss:'https://'+team,aud:[aud],email:owner,exp:Math.floor(Date.now()/1000)+1800,...claims});
 return token+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,Buffer.from(token))).toString('base64url');
}
const signed=await sign();
const cfg={DB,CRM_HOST:'crm.example.test',INGRESS_HOST:'forms.example.test',ACCESS_TEAM_DOMAIN:team,ACCESS_AUD:aud,OWNER_EMAIL:owner,APPLICATIONS_OPEN:'1',PUBLIC_SITE_ORIGIN:'https://website.example.test',TURNSTILE_SECRET:'fixture',GOOGLE_CLIENT_ID:'fixture',GOOGLE_CLIENT_SECRET:'fixture',GOOGLE_REFRESH_TOKEN:'fixture',GOOGLE_CALENDAR_ID:'fixture',GOOGLE_APPOINTMENT_TITLE:'Discovery call',ASSETS:{fetch:async()=>new Response('home')}};
let version=0;
const expectedAddress='learner@example.test';
function feed(v){
 const item={id:'event-1',summary:'Discovery call',status:'confirmed',updated:'2026-12-0'+(v+5)+'T15:00:00Z',start:{dateTime:'2026-12-1'+v+'T15:00:00Z'},end:{dateTime:'2026-12-1'+v+'T15:30:00Z'},attendees:[{email:owner,organizer:true},{email:expectedAddress,displayName:'Test Learner'}]};
 return {items:v===2?[{id:item.id,status:'cancelled',updated:item.updated}]:[item,{...item,id:'unrelated',summary:'Private appointment'}],nextSyncToken:'cursor'+v};
}
const fixture=async(url,opts={})=>{
 const u=new URL(url);
 if(u.hostname===team)return Response.json({keys:[jwk]});
 if(u.hostname==='challenges.cloudflare.com')return Response.json({success:opts.body.get('response')==='stub-ok',hostname:'website.example.test',action:'crm_application'});
 if(u.hostname==='oauth2.googleapis.com')return Response.json({access_token:'fixture'});
 if(u.hostname==='www.googleapis.com'){if(version>0)assert(u.searchParams.has('syncToken'));return Response.json(feed(version));}
 throw new Error('Unexpected fixture host');
};
const app=createWorker(fixture);
const ownerReq=(p,opts={},authorization=signed)=>new Request('https://'+cfg.CRM_HOST+'/admin'+p,{...opts,headers:{'Cf-Access-Jwt-Assertion':authorization,...opts.headers}});
const post=(id,program,origin=cfg.PUBLIC_SITE_ORIGIN,challenge='stub-ok')=>new Request('https://'+cfg.INGRESS_HOST+'/api/applications',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({name:'Test Learner',email:'Learner@example.test',program,goal:'Practice using my own material',requestId:id,challenge})});
const request=async(r,env=cfg)=>app.fetch(r,env);
assert.equal((await request(new Request('https://'+cfg.CRM_HOST+'/admin/api/people'))).status,401);
assert.equal((await request(new Request('https://'+cfg.CRM_HOST+'/'))).status,404);
assert.equal((await request(ownerReq('/'))).status,200);
assert.equal((await request(ownerReq('/api/people',{},await sign({email:'someone@example.test'})))).status,401);
assert.equal((await request(ownerReq('/api/people',{},await sign({aud:['another-app']})))).status,401);
assert.equal((await request(ownerReq('/api/people',{},signed.slice(0,-12)+'AAAAAAAAAAAA'))).status,401);
assert.equal((await request(ownerReq('/api/people',{},'random'))).status,401);
assert.equal((await request(new Request('https://'+cfg.INGRESS_HOST+'/api/people'))).status,404);
const a=crypto.randomUUID(),b=crypto.randomUUID();
assert.equal((await request(post(a,'restore'),{...cfg,APPLICATIONS_OPEN:'0'})).status,503);
assert.equal((await request(post(a,'restore','https://other.test'))).status,403);
assert.equal((await request(post(a,'restore',cfg.PUBLIC_SITE_ORIGIN,'bad'))).status,400);
assert.equal((await request(post(a,'restore'))).status,201);
assert.equal((await request(post(a,'restore'))).status,201);
assert.equal((await request(post(b,'music'))).status,201);
const people=(await (await request(ownerReq('/api/people?q=lea&program=music'))).json()).people;
assert.equal(people.length,1);assert.equal(people[0].applications,2);
const id=people[0].id, person=async()=> (await request(ownerReq('/api/people/'+id))).json();
const review={method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({status:'reviewed'})};
assert.equal((await request(ownerReq('/api/applications/'+a,review))).status,403);
assert.equal((await request(ownerReq('/api/applications/'+a,{...review,headers:{...review.headers,origin:'https://'+cfg.CRM_HOST}}))).status,200);
assert.equal((await person()).applications.find(x=>x.id===a).status,'reviewed');
const sync=()=>request(ownerReq('/api/calendar/sync',{method:'POST',headers:{origin:'https://'+cfg.CRM_HOST}}));
for(version=0;version<3;version++){
 assert.equal((await sync()).status,200);
 const bookings=(await person()).bookings;
 assert.equal(bookings.length,1);
 assert.equal(bookings[0].status,version===2?'canceled':'booked');
 if(version===1)assert.match(bookings[0].starts_at,/2026-12-11/);
}
console.log('Passed private auth, disabled intake, two programs per person, idempotent application, search, status, booking, reschedule, cancellation.');
