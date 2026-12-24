// Pausing, removing, versions, settings, appointments, test-mode mail and payment notes.
import test from "node:test";
import assert from "node:assert/strict";
import {coursePage} from "../src/course-page.mjs";
import {programPortal} from "../src/client-program-portal.mjs";
import {ITEM} from "../src/course-media.mjs";
import {placeOf} from "../src/course-plan.mjs";
import {scheduleFrom,trialEnd,addDays} from "../src/portal-rules.mjs";
import {plannedMail,runMail} from "../src/portal-mail.mjs";
import {recordPayment,payments,readClient} from "../src/portal-store.mjs";
import {liveItems,loadLive} from "../src/course-publish.mjs";
import {fixtureDb,seed,origin} from "./fixtures/content-board.mjs";
const admin={"Cf-Access-Jwt-Assertion":"x.y.z",Origin:origin},uuid=()=>crypto.randomUUID(),at=(day,time="12:00")=>Date.parse(`${day}T${time}:00-08:00`),START="2026-12-28";
function setup(t,{now=at(START),claude=()=>{throw Error("offline");}}={}){
 const db=fixtureDb(),mail=[],waits=[],x={db,mail,now};seed(db);t.mock.method(console,"error",()=>{});
 t.mock.method(globalThis,"fetch",async(url,init)=>{const u=String(url);if(u.startsWith("https://www.youtube.com/oembed"))return Response.json({title:"From YouTube"});if(u.startsWith("https://api.anthropic.com/"))return claude(JSON.parse(init.body));if(u.startsWith("https://i.ytimg.com/"))return new Response("",{status:404});throw Error("Unexpected call "+u);});
 const env={PRACTICE_DB:db,PRACTICE_CONTENT_CURRICULUM:"enabled",ANTHROPIC_API_KEY:"k"},ctx={waitUntil:p=>waits.push(p)},sendMail=async(_,k,m)=>{mail.push(m);return "id";};
 const raw=q=>coursePage(new Request(origin+"/admin/course"+q,{headers:admin}),env,ctx,origin,(b,status=200)=>new Response(b,{status}),{sendMail,now:x.now}),owner=async q=>(await raw(q)).text();
 const act=async body=>{const {proof}=JSON.parse(await owner("?proof=1")),r=await coursePage(new Request(origin+"/admin/course",{method:"POST",headers:admin,body:new URLSearchParams({proof,...body})}),env,ctx,origin,null,{sendMail,now:x.now});return {code:r.status,...await r.json()};};
 const go=async(path,cookie,body)=>{const r=await programPortal(new Request(origin+path,body?{method:"POST",headers:{Origin:origin,...(cookie?{Cookie:cookie}:{})},body:new URLSearchParams(body)}:{headers:cookie?{Cookie:cookie}:{}}),env,ctx,{origin,sendMail,now:x.now});while(waits.length)await waits.shift();return r;};
 const text=async(path,cookie)=>(await go(path,cookie)).text();
 const add=async(more={})=>{const id=uuid(),s=more.starts_on||START,r=await act({op:"client-save",id,name:"Alex Doe",email:"alex@example.test",program_id:"neck_shoulders",stage:"trial",starts_on:s,ends_on:trialEnd(s),time_zone:"America/Los_Angeles",dates:JSON.stringify(scheduleFrom(s)),...more});assert.equal(r.code,200,r.message);return id;};
 const signIn=async email=>{await go("/portal/","",{op:"link",email});const key=/#([\w-]{43})/.exec(mail.at(-1).text)[1];return (await go("/portal/","",{op:"enter",key})).headers.get("Set-Cookie").split(";")[0];};
 const put=(role,program,week,sub,more={})=>{const id=uuid();db.sql.prepare("INSERT INTO practice_job_records(kind,key,data) VALUES(?,?,?)").run(ITEM,id,JSON.stringify({media:"video",youtube:"aqz-KE-bpKQ",state:"placed",title:role+" "+week,role,...placeOf(program,week,sub).place,...more}));return id;};
 return Object.assign(x,{env,raw,owner,act,go,text,add,signIn,put,marks:()=>db.sql.prepare("SELECT mark FROM practice_portal_marks ORDER BY mark").all().map(m=>m.mark),row:id=>db.sql.prepare("SELECT * FROM practice_portal_clients WHERE id=?").get(id)});
}

test("removing revokes access at once, keeps progress, and restoring brings it back",async t=>{
 const x=setup(t),v=x.put("lesson","neck_shoulders",1,"body_scan",{title:"One"});await x.act({op:"publish",id:"N01"});
 const id=await x.add(),c=await x.signIn("alex@example.test");await x.go("/portal/",c,{op:"done",id:v,on:"1"});const kept=x.marks();assert.ok(kept.includes("done:"+v));
 await x.go("/portal/","",{op:"link",email:"alex@example.test"});const unused=/#([\w-]{43})/.exec(x.mail.at(-1).text)[1],sent=x.mail.length;
 assert.equal((await x.act({op:"client-remove",id})).code,200);
 assert.match(await x.text("/portal/",c),/Email me a link/);assert.equal((await x.go("/portal/?play="+v,c)).status,401);assert.equal((await x.go("/portal/","",{op:"enter",key:unused})).status,400);
 await x.go("/portal/","",{op:"link",email:"alex@example.test"});assert.equal(x.mail.length,sent);assert.deepEqual(x.marks(),kept);
 for(const op of ["client-link","client-pause","client-resume"])assert.equal((await x.act({op,id,email:"alex@example.test"})).code,409,op);
 assert.match(await x.owner("?view=clients"),/Removed clients \(1\)[\s\S]*Alex Doe/);assert.match((await x.act({op:"client-save",id:uuid(),name:"A",email:"alex@example.test",program_id:"neck_shoulders",stage:"trial",starts_on:START,ends_on:trialEnd(START),dates:JSON.stringify(scheduleFrom(START))})).message,/Restore them/);
 assert.equal((await x.act({op:"client-restore",id})).code,200);assert.equal(x.row(id).stage,"trial");
 assert.match(await x.text("/portal/",c),/Email me a link/,"an old session never comes back");
 assert.match(await x.text("/portal/",await x.signIn("alex@example.test")),/Mark as not done/);
 // Removed while paused comes back paused, not active.
 await x.act({op:"client-pause",id});await x.act({op:"client-remove",id});await x.act({op:"client-restore",id});assert.equal(x.row(id).stage,"paused");
 assert.match((await x.act({op:"client-log",id})).log.map(l=>l.text).join("|"),/from Paused to Removed/);
});
test("a pause is reversible, and time away is only given back when Mason says so",async t=>{
 const x=setup(t,{now:at("2027-01-05")}),v=x.put("lesson","neck_shoulders",1,"body_scan");await x.act({op:"publish",id:"N01"});const id=await x.add(),c=await x.signIn("alex@example.test");await x.go("/portal/",c,{op:"done",id:v,on:"1"});
 await x.act({op:"client-pause",id});assert.match(await x.text("/portal/",c),/access is paused/);assert.equal((await x.go("/portal/?play="+v,c)).status,404);assert.equal((await x.act({op:"client-pause",id})).code,409);
 x.now=at("2027-01-15");const before=x.row(id);assert.match(await x.owner("?view=clients"),/&quot;paused_on&quot;:&quot;2027-01-05/);
 const r=await x.act({op:"client-resume",id,shift:"1"});assert.equal(r.days,10);
 const now=x.row(id),was=JSON.parse(before.dates),is=JSON.parse(now.dates);assert.deepEqual(is.slice(0,2),was.slice(0,2));assert.equal(is[2],addDays(was[2],10));assert.equal(now.ends_on,addDays(before.ends_on,10));assert.equal(now.stage,"trial");
 assert.match(await x.text("/portal/?week=1",c),/Mark as not done/);
 await x.act({op:"client-pause",id});x.now=at("2027-01-20");await x.act({op:"client-resume",id});assert.equal(x.row(id).dates,now.dates);assert.equal(x.row(id).ends_on,now.ends_on);
});
test("changing the assigned program swaps what a client sees and keeps old progress",async t=>{
 const x=setup(t),n=x.put("lesson","neck_shoulders",1,"body_scan",{title:"Neck one"}),b=x.put("lesson","lower_back",1,"body_scan",{title:"Back one"});for(const w of ["N01","B01"])await x.act({op:"publish",id:w});
 const id=await x.add(),c=await x.signIn("alex@example.test");await x.go("/portal/",c,{op:"done",id:n,on:"1"});
 const all=async()=>(await Promise.all(["","?screen=program","?screen=library","?screen=library&q=one"].map(q=>x.text("/portal/"+q,c)))).join("");
 assert.doesNotMatch(await all(),/Back one/);const r=x.row(id);await x.act({op:"client-save",id,name:r.name,email:r.email,program_id:"lower_back",stage:r.stage,starts_on:r.starts_on,ends_on:r.ends_on,dates:r.dates,time_zone:r.time_zone});
 const h=await all();assert.match(h,/Back one/);assert.doesNotMatch(h,/Neck one/);assert.equal((await x.go("/portal/?play="+n,c)).status,404);assert.equal((await x.go("/portal/?play="+b,c)).status,200);assert.ok(x.marks().includes("done:"+n));
});
test("each week's videos open when that week does, and every route follows it",async t=>{
 const x=setup(t),two=x.put("lesson","neck_shoulders",2,"body_scan",{title:"Second"}),nine=x.put("practice","neck_shoulders",9,"stability",{title:"Ninth"});for(const w of ["N02","N09"])await x.act({op:"publish",id:w});await x.add();const c=await x.signIn("alex@example.test");
 const open=async()=>Promise.all([two,nine].map(async v=>(await x.go("/portal/?play="+v,c)).status===200));
 assert.deepEqual(await open(),[false,false]);
 const r=await x.go("/portal/?item="+two,c);assert.equal(r.status,404);assert.match(await r.text(),/opens with week 2, on Monday, January 4/);assert.doesNotMatch(await x.text("/portal/?screen=library",c),/<b>Second/);
 x.now=at("2027-01-04");assert.deepEqual(await open(),[true,false]);
});
test("Mason picks the week each one opens, in order, and day one can hold more than one",async t=>{
 const x=setup(t),one=x.put("lesson","neck_shoulders",1,"body_scan",{title:"First"}),two=x.put("lesson","neck_shoulders",2,"body_scan",{title:"Second"});for(const w of ["N01","N02"])await x.act({op:"publish",id:w});
 assert.match(await x.owner(""),/<select name="opens_day"><option value="1">Day one<\/option><option value="8" selected>Week 2/);
 assert.match((await x.act({op:"week",id:"N03",opens_day:"1"})).message,/Week 2 opens after that/);assert.match((await x.act({op:"week",id:"N02",opens_day:"22"})).message,/Week 3 opens before that/);
 assert.equal((await x.act({op:"week",id:"N02",opens_day:"1"})).code,200);
 await x.add({dates:JSON.stringify(scheduleFrom(START,new Map([[2,1]])))});const c=await x.signIn("alex@example.test");
 for(const v of [one,two])assert.equal((await x.go("/portal/?play="+v,c)).status,200);
 const h=await x.text("/portal/",c);assert.match(h,/Week 1 of 4/);assert.doesNotMatch(h,/Fell behind/);assert.match(h,/Want more\?[\s\S]*Start week 2/);assert.match(h,/Week 3: [\s\S]*Opens Monday, January 11/);
 assert.match(await x.text("/portal/?week=2",c),/Week 2 is open too/);
});
test("an unfinished week never says “all set”, live or in the preview",async t=>{
 const x=setup(t);await x.act({op:"week",id:"N01",overview:"Only words."});await x.act({op:"publish",id:"N01"});await x.add();const c=await x.signIn("alex@example.test");
 for(const h of [await x.text("/portal/",c),await x.owner("?view=client"),await x.owner("?view=client&as=w3")]){assert.doesNotMatch(h,/all set/i);assert.match(h,/isn’t ready yet/);}
 assert.match(await x.text("/portal/",c),/Only words\./);
 const l=x.put("lesson","neck_shoulders",1,"body_scan",{title:"One"});await x.act({op:"publish",id:"N01"});assert.match(await x.text("/portal/",c),/Open lesson/);
 await x.go("/portal/?item="+l,c);assert.match(await x.text("/portal/",c),/Resume lesson/);
 await x.go("/portal/",c,{op:"done",id:l,on:"1"});assert.match(await x.text("/portal/",c),/all set for today/);
});
test("the preview is a full page, pretends without saving, and goes back to the same place",async t=>{
 const x=setup(t),one=x.put("lesson","neck_shoulders",1,"body_scan",{title:"One"}),two=x.put("lesson","neck_shoulders",2,"breathwork",{title:"Two"});await x.add();
 const r=await x.raw("?view=client&as=w2"),h=await r.text();assert.match(h,/^<!doctype html>/);assert.match(h,/ADMIN PREVIEW/);assert.match(h,/1 of 2<\/b> open lessons done/);assert.match(r.headers.get("Content-Security-Policy"),/frame-src https:\/\/www\.youtube-nocookie\.com/);
 const before=JSON.stringify([x.marks(),x.db.sql.prepare("SELECT data FROM practice_job_records ORDER BY key").all()]);
 const press=decodeURI(/href="(\/admin\/course\?[^"]*did=[^"]*)"[^>]*>Mark as done/.exec(h)[1].replaceAll("&amp;","&").split("#")[0]);assert.match(await x.owner(press.slice("/admin/course".length)),/2 of 2<\/b> open lessons done/);
 assert.equal(JSON.stringify([x.marks(),x.db.sql.prepare("SELECT data FROM practice_job_records ORDER BY key").all()]),before);
 assert.match(await x.owner("?view=client&as=w2&item="+two),new RegExp(`class="ap-back" href="/admin/course\\?program=neck_shoulders&amp;edit=${two}#N02"`));assert.match(await x.owner("?view=client&as=w2&week=1"),/class="ap-back" href="[^"]*#N01"/);
 // The email follows the client being shown, not the week that was open.
 for(const [q,w] of [["&as=w2&week=1",2],["&as=w1",1]])assert.match(await x.owner("?view=client&screen=email"+q),new RegExp("Weekly email for week "+w));
 assert.doesNotMatch(/<a href="([^"]*screen=email[^"]*)"/.exec(await x.owner("?view=client&as=w2&week=1"))[1],/week=/);assert.match(await x.owner("?view=client&screen=email&as=ended"),/No weekly email/);
});
test("an earlier published week can be put back without touching drafts",async t=>{
 const x=setup(t),a=x.put("lesson","neck_shoulders",1,"body_scan",{title:"First cut"}),b=x.put("practice","neck_shoulders",1,"breathwork",{title:"Breath"});await x.add();const c=await x.signIn("alex@example.test"),rename=(id,title,week="1",sub="body_scan")=>x.act({op:"item",id,title,role:"lesson",program_id:"neck_shoulders",week_number:week,sub_pillar:sub});
 await x.act({op:"week",id:"N01",overview:"Old words"});await x.act({op:"publish",id:"N01"});await rename(a,"Second cut");await x.act({op:"week",id:"N01",overview:"New words"});await x.act({op:"publish",id:"N01"});
 const list=(await x.act({op:"versions",id:"N01"})).versions;assert.equal(list.length,2);assert.deepEqual(list.map(v=>v.now),[true,false]);assert.ok(list[1].items.includes("First cut"));
 await x.act({op:"restore",id:"N01",version:String(list[1].id)});const h=await x.text("/portal/",c);assert.match(h,/First cut/);assert.match(h,/Old words/);assert.doesNotMatch(h,/Second cut|New words/);
 assert.match(await x.owner(""),/Second cut/);assert.match(await x.owner(""),/New words/);
 // Something since removed stays removed.
 await x.act({op:"remove",id:b});assert.equal((await x.act({op:"restore",id:"N01",version:String(list[0].id)})).skipped,1);assert.doesNotMatch(await x.text("/portal/",c),/Breath/);
 // Hiding keeps the last version, and moving a video takes it out of the week it left.
 await x.act({op:"hide",id:"N01"});const hid=(await x.act({op:"versions",id:"N01"})).versions;assert.equal(hid[0].now,false);await x.act({op:"restore",id:"N01",version:String(hid[0].id)});assert.match(await x.text("/portal/",c),/Second cut/);
 await rename(a,"Moved","2","breathwork");await x.act({op:"publish",id:"N01"});assert.equal(liveItems((await loadLive(x.db)).items).length,0);assert.equal((await x.act({op:"restore",id:"N01",version:"999"})).code,404);
});
test("a pasted link lands where Mason put it, even when Claude is down",async t=>{
 const x=setup(t),r=await x.act({op:"youtube",id:uuid(),url:"https://youtu.be/aqz-KE-bpKQ",program:"lower_back",week:"6",sub:"mobility",role:"practice"});
 assert.equal(r.item.state,"placed",r.item.problem);assert.deepEqual([r.item.program_id,r.item.week_number,r.item.sub_pillar,r.item.role,r.item.title,r.item.unsure],["lower_back",6,"mobility","practice","From YouTube",false]);
 const s=await x.act({op:"youtube",id:uuid(),url:"https://youtu.be/bbbbbbbbbbb",card:"S-2"});assert.match(s.item.where,/Lower Back · Week 2 · Body scan/);assert.equal(s.item.title,"Morning back scan");assert.match(x.db.sql.prepare("SELECT data FROM practice_job_records WHERE kind='script' AND key='S-2'").get().data,/FILMED/);
 const g=await x.act({op:"youtube",id:uuid(),url:"https://youtu.be/ccccccccccc",program:"lower_back",week:"6",role:"lesson"});assert.equal(g.item.week_number,6);assert.equal(g.item.unsure,true);
 // Claude can choose the method, but not move it out of the week.
 const y=setup(t,{claude:()=>Response.json({stop_reason:"end_turn",content:[{type:"text",text:JSON.stringify({program_id:"neck_shoulders",sub_pillar:"yoga",week_number:7,role:"extra",title:"T",description:"D",script_id:"",sure:true,reason:"R"})}]})}),m=await y.act({op:"youtube",id:uuid(),url:"https://youtu.be/aqz-KE-bpKQ",program:"lower_back",week:"6",role:"lesson"});
 assert.deepEqual([m.item.program_id,m.item.week_number,m.item.sub_pillar,m.item.role,m.item.unsure],["lower_back",6,"yoga","lesson",false]);
});
test("source credit is for Mason only",async t=>{
 const x=setup(t);x.db.sql.prepare("UPDATE practice_job_records SET data=json_set(data,'$.source_hook_id','H-1') WHERE kind='script' AND key='S-2'").run();
 x.put("lesson","neck_shoulders",1,"body_scan",{script_id:"S-2",title:"Mine"});await x.act({op:"publish",id:"N01"});await x.add();const c=await x.signIn("alex@example.test");
 assert.match(await x.owner(""),/@movewell/);for(const h of [await x.text("/portal/",c),await x.text("/portal/?screen=library",c),await x.owner("?view=client")]){assert.match(h,/Mine/);assert.doesNotMatch(h,/movewell|S-2/);}
});
test("appointment times show only when turned on, confirmed, and theirs",async t=>{
 const x=setup(t);x.db.sql.exec(`CREATE TABLE clients(id TEXT,email TEXT,name TEXT);CREATE TABLE practice_manual_visits(id TEXT,client_id TEXT,starts_at TEXT,state TEXT,cancelled_at TEXT);CREATE TABLE practice_manual_schedule_actions(visit_id TEXT,state TEXT);
 INSERT INTO clients VALUES('a','Alex@example.test','A'),('b','bo@example.test','B');
 INSERT INTO practice_manual_visits VALUES('1','a','2026-12-30T18:00:00.000Z','confirmed','2026-12-20'),('2','a','2026-12-31T18:00:00.000Z','pending',NULL),('3','b','2026-12-29T18:00:00.000Z','confirmed',NULL),('4','a','2027-01-02T18:00:00.000Z','confirmed',NULL),('5','a','2027-01-01T18:00:00.000Z','confirmed',NULL),('6','a','2026-12-01T18:00:00.000Z','confirmed',NULL);
 INSERT INTO practice_manual_schedule_actions VALUES('5','pending');`);
 x.put("lesson","neck_shoulders",1,"body_scan");await x.act({op:"publish",id:"N01"});await x.add();const c=await x.signIn("alex@example.test");
 assert.doesNotMatch(await x.text("/portal/",c),/next appointment/i);const before=JSON.stringify(x.db.sql.prepare("SELECT * FROM practice_manual_visits").all());
 await x.act({op:"client-settings",appointments:"on"});const h=await x.text("/portal/",c);assert.match(h,/Your next appointment<\/dt><dd>Saturday, January 2 at 10:00 AM PST/);assert.doesNotMatch(h,/December (29|30|31)|January 1 at/);
 assert.equal(JSON.stringify(x.db.sql.prepare("SELECT * FROM practice_manual_visits").all()),before);
 x.db.sql.exec("DROP TABLE practice_manual_visits;CREATE TABLE practice_manual_visits(id TEXT)");assert.equal((await x.go("/portal/",c)).status,200,"a calendar problem never locks anyone out");
});
test("weekly mail is planned per client, practiced once, and reaches nobody",async t=>{
 const x=setup(t);x.put("lesson","neck_shoulders",1,"body_scan");await x.act({op:"week",id:"N01",checkin:"How is it going?"});await x.act({op:"publish",id:"N01"});const id=await x.add();await x.add({email:"p@example.test",name:"Paused",stage:"paused"});
 const clients=[await readClient(x.db,id)],live=await loadLive(x.db),plan=plannedMail({clients,live,now:x.now,days:8});
 assert.deepEqual(plan.map(m=>[m.kind,m.week,m.on,m.missing]),[["weekly",1,START,""],["checkin",1,"2026-12-31",""],["weekly",2,"2027-01-04","Week isn’t published"]]);
 assert.equal(plannedMail({clients,live,now:at("2027-02-01")}).length,0,"nothing after access ends");
 const page=await x.owner("?view=clients");assert.match(page,/test mode/);assert.doesNotMatch(page.split("data-mail>")[1].split("</details>")[0],/Paused/);
 assert.deepEqual([(await x.act({op:"client-mail-test"})).done,(await x.act({op:"client-mail-test"})).done],[1,0]);assert.equal(x.mail.length,0);
 let tries=0;const flaky={messages:plan.slice(0,1),deliver:async()=>{tries++;throw Error("lost");},mode:"live",now:x.now};assert.equal((await runMail(x.db,flaky)).failed,1);assert.equal((await runMail(x.db,flaky)).again,1);assert.equal(tries,1);
 const both=await Promise.all([1,2].map(()=>runMail(x.db,{messages:plan.slice(1,2),deliver:async()=>{},mode:"live",now:x.now})));assert.equal(both[0].done+both[1].done,1);
});
test("a payment is a note: counted once, one client only, and never access",async t=>{
 const x=setup(t),a=await x.add(),b=await x.add({email:"bo@example.test",name:"Bo"}),before=[x.row(a),x.row(b)],event={id:"evt_test_1",client_id:a,status:"paid",source:"test"};
 assert.deepEqual([await recordPayment(x.db,event,x.now),await recordPayment(x.db,event,x.now)],[{fresh:true},{fresh:false}]);const p=await payments(x.db);assert.equal(p.get(a).status,"paid");assert.equal(p.get(a).amount_cents,100000);assert.equal(p.has(b),false);
 for(const bad of [{...event,id:"2",source:"live"},{...event,id:"3",status:"free"},{...event,id:"4",amount_cents:-1}])assert.ok((await recordPayment(x.db,bad,x.now)).error);
 await recordPayment(x.db,{...event,id:"evt_test_2",status:"refunded"},x.now+1);assert.equal((await payments(x.db)).get(a).status,"refunded");
 assert.equal((await x.act({op:"client-paid",id:b,note:uuid(),paid:"1"})).code,200);assert.match(await x.owner("?view=clients"),/Bo[\s\S]*Trial paid/);assert.deepEqual([x.row(a),x.row(b)],before);
});
