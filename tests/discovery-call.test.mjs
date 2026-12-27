import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {bookCall,callAvailability,callSlotOk,discoveryCallEvents} from "../src/discovery-call.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const now=Date.parse("2027-03-05T18:00:00Z"); // Friday 10 am Pacific
const at=s=>Date.parse(s),monday=at("2027-03-08T18:00:00Z"); // 10 am Pacific
function fixture(){
 const sql=new DatabaseSync(":memory:"),events=new Map(),mail=[];
 for(const f of ["0013_checkout_leads","0018_public_booking_lead_gate"])sql.exec(read("migrations/"+f+".sql"));
 sql.exec("ALTER TABLE practice_checkout_leads ADD COLUMN facebook_url TEXT;ALTER TABLE practice_checkout_leads ADD COLUMN instagram_url TEXT");
 const db={prepare(s){const q=sql.prepare(s),bind=(...p)=>({first:async()=>q.get(...p)??null,all:async()=>({results:q.all(...p)}),run:async()=>({meta:{changes:q.run(...p).changes}})});return {...bind(),bind};}};
 const env={PRACTICE_DISCOVERY_CALLS:"enabled",PRACTICE_CHECKOUT_LEADS:"enabled",PRACTICE_DB:db,BOOKING_LOCK:{},GOOGLE_SERVICE_ACCOUNT_JSON:"x",RESEND_API_KEY:"x"};
 const deps={now,sender:"hello@example.test",reply:(body,status=200)=>({body,status}),parsePhone:p=>/^\d{10}$/.test(p)?"+1"+p:null,
  occupied:async()=>[...events.values()].map(e=>[at(e.start.dateTime),at(e.end.dateTime)]),
  gcal:async(_e,path,method="GET",body)=>{if(method==="POST"){events.set(body.id,body);if(deps.dropReply)throw Error("lost");return body;}return events.get(path.slice(1))||null;},
  sendMail:async(_e,key,m)=>{if(deps.mailDown)throw Error("down");mail.push({key,...m});return "receipt";}};
 const book=(patch={})=>bookCall(env,{id:"11111111-1111-4111-8111-111111111111",first:"Sam",last:"Sample",email:"sam@example.test",phone:"5035550123",start:new Date(monday).toISOString(),...patch},deps);
 return {sql,env,deps,events,mail,book,db};
}
test("calls follow practice hours, 24-hour notice and the reset around bookings",()=>{
 const ok=(t,busy=[])=>callSlotOk(t,busy,now),m=60000;
 assert.equal(ok(monday),true);
 assert.equal(ok(monday-30*m),false);assert.equal(ok(monday+15*m),false);
 assert.equal(ok(monday+450*m),true);assert.equal(ok(monday+480*m),false);
 assert.equal(ok(monday+3*86400000),false);
 assert.equal(callSlotOk(monday,[],monday-23*3600000),false);
 const massage=[[monday,monday+90*m]];
 assert.equal(ok(monday+90*m,massage),false);assert.equal(ok(monday+120*m,massage),true);
});
test("a booked call takes the time, saves the lead and emails once, even when retried",async()=>{
 const f=fixture(),first=await f.book();
 assert.equal(first.status,200);assert.equal(first.body.emailed,true);
 assert.equal((await f.book()).status,200);
 assert.equal(f.events.size,1);assert.equal(f.mail.length,1);
 const [event]=f.events.values();assert.equal(at(event.end.dateTime)-at(event.start.dateTime),900000);
 // The client cap and appointment automations look for these markers.
 assert.deepEqual(Object.keys(event.extendedProperties.private),["discoveryCall"]);
 assert.match(f.mail[0].text,/Mason will call you at \+15035550123/);assert.equal(f.mail[0].ccOwner,true);
 const lead=f.sql.prepare("SELECT * FROM practice_checkout_leads").get();
 assert.equal(lead.entry_cta,"discovery-call");assert.equal(lead.starts_at,new Date(monday).toISOString());
 const open=await callAvailability(f.env,f.deps);
 assert.ok(!open.body.slots.includes(new Date(monday).toISOString()));assert.ok(open.body.slots.length);
 const other=await f.book({id:"22222222-2222-4222-8222-222222222222",email:"other@example.test"});
 assert.equal(other.status,409);assert.equal(f.events.size,1);
});
test("one upcoming call per email, until Mason removes it from the calendar",async()=>{
 const f=fixture(),again={id:"33333333-3333-4333-8333-333333333333",start:new Date(monday+7200000).toISOString()};
 await f.book();assert.equal((await f.book(again)).status,409);
 f.events.clear();assert.equal((await f.book(again)).status,200);
});
test("a lost calendar reply and a failed email never book twice or hide the booking",async()=>{
 const f=fixture();f.deps.dropReply=true;f.deps.mailDown=true;
 const r=await f.book();assert.equal(r.status,200);assert.equal(r.body.emailed,false);
 f.deps.mailDown=false;assert.equal((await f.book()).body.emailed,true);assert.equal(f.events.size,1);
});
test("bad details and a switched-off feature book nothing",async()=>{
 const f=fixture();
 for(const bad of [{phone:"12"},{last:""},{email:"no"},{start:"tomorrow"},{id:"x"}])assert.equal((await f.book(bad)).status,400);
 f.env.PRACTICE_DISCOVERY_CALLS="";assert.equal((await f.book()).status,404);
 assert.equal((await callAvailability(f.env,f.deps)).body.enabled,false);assert.equal(f.events.size,0);
});
test("the owner calendar names calls only while they still hold time",async()=>{
 const f=fixture();await f.book();
 const busy=[[monday,monday+900000]];
 assert.equal((await discoveryCallEvents(f.db,now,monday+86400000,busy))[0].name,"Discovery call · Sam Sample");
 assert.deepEqual(await discoveryCallEvents(f.db,now,monday+86400000,[]),[]);
});
test("the booking page offers a call without changing the paid options",()=>{
 const page=read("public/book/index.html");
 assert.match(page,/<div id="call-option" hidden>[^]*?href="\/book\/call\/"/);
 assert.equal([...page.matchAll(/class="go" data-option=/g)].length,3);
});
test("the worker sends call bookings through the booking lock and refuses other sites",async()=>{
 const {default:worker,BookingLock}=await import("../worker.js"),origin="https://masonpalmer.co",url=origin+"/api/booking/call";
 const env={};let locked=0;env.BOOKING_LOCK={idFromName:x=>x,get:()=>({fetch:r=>{locked++;return new BookingLock(null,env).fetch(r);}})};
 const post=headers=>worker.fetch(new Request(url,{method:"POST",headers:{"Content-Type":"application/json",...headers},body:"{}"}),env);
 assert.equal((await post({Origin:"https://other.example"})).status,403);
 assert.equal((await post({Origin:origin})).status,404);assert.equal(locked,2);
 assert.deepEqual(await (await worker.fetch(new Request(url),env)).json(),{enabled:false,slots:[]});assert.equal(locked,2);
});
