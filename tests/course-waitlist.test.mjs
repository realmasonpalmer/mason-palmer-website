import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import worker from "../worker.js";
import {waitlistUnsubscriber} from "../src/course-waitlist.mjs";
import {checkoutLeads} from "../src/checkout-leads.mjs";
const origin="https://masonpalmer.co",read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
function fixture(t){
 const sql=new DatabaseSync(":memory:"),mail=[],state={down:false};
 for(const f of ["0013_checkout_leads","0018_public_booking_lead_gate","0033_checkout_lead_social_urls","0036_facebook_lead_dm_draft"])sql.exec(read("migrations/"+f+".sql"));
 sql.exec("CREATE TABLE purchases(id TEXT,stripe_session_id TEXT);CREATE TABLE practice_bookings(id TEXT,purchase_id TEXT);CREATE TABLE practice_payments(booking_id TEXT)");
 const db={prepare(s){const q=sql.prepare(s),bind=(...p)=>({first:async()=>q.get(...p)??null,all:async()=>({results:q.all(...p)}),run:async()=>({meta:{changes:Number(q.run(...p).changes)}})});return {...bind(),bind};}};
 const env={PRACTICE_DB:db,RESEND_API_KEY:"re_"+"a".repeat(24)};
 const real=globalThis.fetch;t.after(()=>{globalThis.fetch=real;});
 globalThis.fetch=async(url,o)=>{assert.equal(String(url),"https://api.resend.com/emails");if(state.down)return new Response("",{status:500});mail.push({key:o.headers["Idempotency-Key"],...JSON.parse(o.body)});return Response.json({id:"m"+mail.length});};
 const join=(body,headers={})=>worker.fetch(new Request(origin+"/api/waitlist",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json",...headers},body:JSON.stringify(body)}),env,{});
 return {sql,db,env,mail,state,join,call:(path,o)=>worker.fetch(new Request(origin+path,o),env,{})};
}
const sam={first:"Sam",email:"Sam@Example.test"};
test("joining saves one person, one board card and one confirmation email",async t=>{
 const f=fixture(t);
 for(let i=0;i<3;i++){const r=await f.join(sam);assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,emailed:true});}
 assert.equal(f.sql.prepare("SELECT count(*) n FROM practice_course_waitlist").get().n,1);
 assert.equal(f.mail.length,1);assert.deepEqual(f.mail[0].to,["sam@example.test"]);
 assert.match(f.mail[0].text,/January 31/);assert.match(f.mail[0].text,/1311 SE Miller St/);
 const leads=await checkoutLeads(f.db,true,true,-1);
 assert.equal(leads.length,1);assert.equal(leads[0].name,"Sam");assert.equal(leads[0].status,"Joined waitlist");
 // Still on the board after the usual 30 days.
 f.sql.exec("UPDATE practice_checkout_leads SET created_at=datetime('now','-60 days')");
 assert.equal((await checkoutLeads(f.db,true,true,-1)).length,1);
});
test("a failed email keeps the sign-up and is sent on the next try",async t=>{
 const f=fixture(t);f.state.down=true;
 assert.deepEqual(await (await f.join(sam)).json(),{ok:true,emailed:false});
 assert.equal(f.sql.prepare("SELECT count(*) n FROM practice_checkout_leads").get().n,1);
 f.state.down=false;assert.equal((await (await f.join(sam)).json()).emailed,true);assert.equal(f.mail.length,1);
});
test("the emailed unsubscribe link works and stops later emails",async t=>{
 const f=fixture(t);await f.join(sam);
 const link=/<(.+)>/.exec(f.mail[0].headers["List-Unsubscribe"])[1].slice(origin.length);
 assert.match(await (await f.call(link)).text(),/Unsubscribe\?/);
 assert.equal(f.sql.prepare("SELECT count(*) n FROM practice_email_optouts").get().n,0);
 assert.match(await (await f.call(link,{method:"POST"})).text(),/You’re unsubscribed/);
 f.sql.exec("UPDATE practice_course_waitlist SET mailed_ms=1");
 assert.deepEqual(await (await f.join(sam)).json(),{ok:true,emailed:false});assert.equal(f.mail.length,1);
 assert.equal((await f.call("/unsubscribe?t="+"0".repeat(32),{method:"POST"})).status,404);
});
test("bad details, bots, other sites and too many tries save nothing",async t=>{
 const f=fixture(t);
 for(const bad of [{first:"",email:"a@b.co"},{first:"Sam",email:"no"},{first:"<b>",email:"a@b.co"},{}])assert.equal((await f.join(bad)).status,400);
 assert.equal((await f.join({...sam,company:"x"})).status,200);
 assert.equal((await f.join(sam,{Origin:"https://evil.example"})).status,403);
 f.env.FULL_INTAKE_RATE={limit:async()=>({success:false})};
 assert.equal((await f.join(sam,{"CF-Connecting-IP":"1.2.3.4"})).status,429);
 assert.equal(await waitlistUnsubscriber(f.db,"0".repeat(32)),null);
 assert.equal(f.sql.prepare("SELECT count(*) n FROM practice_checkout_leads").get().n,0);assert.equal(f.mail.length,0);
});
test("every file the page points to exists, and nothing offers a guide",()=>{
 const html=read("public/low-back-hips/index.html");
 for(const [,p] of html.matchAll(/(?:src|href)="(\/[^"#]*\.[a-z0-9]+)"/g))assert.ok(existsSync(new URL("../public"+p,import.meta.url)),p);
 for(const p of ["public/low-back-hips/index.html","public/low-back-hips/page.js","src/course-waitlist.mjs"])assert.doesNotMatch(read(p),/free guide|the guide|\.pdf/i);
 assert.match(read("public/privacy-policy/index.html"),/course waitlist/);
});
