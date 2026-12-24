// The accountability loop: daily check-offs, the Sunday check-in, Mason's review, and follow-up emails.
import test from "node:test";
import assert from "node:assert/strict";
import {coursePage} from "../src/course-page.mjs";
import {programPortal} from "../src/client-program-portal.mjs";
import {portalTick} from "../src/portal-nudge.mjs";
import {suggest,checkinDue} from "../src/portal-coach.mjs";
import {ITEM} from "../src/course-media.mjs";
import {placeOf} from "../src/course-plan.mjs";
import {scheduleFrom,trialEnd,accessFor,RELEASE,addDays} from "../src/portal-rules.mjs";
import {recordsList} from "../src/job-records.mjs";
import {fixtureDb,seed,origin} from "./fixtures/content-board.mjs";
const admin={"Cf-Access-Jwt-Assertion":"x.y.z",Origin:origin},uuid=()=>crypto.randomUUID(),START="2026-12-28"; // A Monday
const at=(day,time="12:00")=>Date.parse(`${day}T${time}:00-08:00`),ANSWERS={feel:"right",week:"better",block:"none",talk:"no"};
async function setup(t,now=at(START)){
 const db=fixtureDb(),mail=[],waits=[],x={db,mail,now,fail:false};seed(db);t.mock.method(console,"error",()=>{});
 const env={PRACTICE_DB:db,PRACTICE_CONTENT_CURRICULUM:"enabled"},ctx={waitUntil:p=>waits.push(p)},sendMail=async(_,key,m)=>{if(x.fail)throw Error("down");mail.push({key,...m});return "id";};
 x.owner=async q=>(await coursePage(new Request(origin+"/admin/course"+q,{headers:admin}),env,ctx,origin,(b,status=200)=>new Response(b,{status}),{sendMail,now:x.now})).text();
 x.act=async body=>{const {proof}=JSON.parse(await x.owner("?proof=1")),r=await coursePage(new Request(origin+"/admin/course",{method:"POST",headers:admin,body:new URLSearchParams({proof,...body})}),env,ctx,origin,null,{sendMail,now:x.now});return {code:r.status,...await r.json()};};
 x.go=async(path,cookie,body)=>{const r=await programPortal(new Request(origin+path,{...(body?{method:"POST",body:new URLSearchParams(body)}:{}),headers:{Origin:origin,...(cookie?{Cookie:cookie}:{})}}),env,ctx,{origin,sendMail,now:x.now});while(waits.length)await waits.shift();return r;};
 x.text=async(p,c)=>(await x.go(p,c)).text();
 x.put=(week,title,more={})=>{const id=uuid();db.sql.prepare("INSERT INTO practice_job_records(kind,key,data) VALUES(?,?,?)").run(ITEM,id,JSON.stringify({media:"video",youtube:"aqz-KE-bpKQ",state:"placed",title,role:"practice",...placeOf(more.program||"neck_shoulders",week,more.sub||"breathwork").place}));return id;};
 x.add=async(email="alex@example.test",more={})=>{const id=uuid(),r=await x.act({op:"client-save",id,name:"Alex Doe",email,program_id:"neck_shoulders",stage:"trial",starts_on:START,ends_on:trialEnd(START),time_zone:"America/Los_Angeles",dates:JSON.stringify(scheduleFrom(START)),...more});assert.equal(r.code,200,r.message);return id;};
 x.signIn=async email=>{await x.go("/portal/","",{op:"link",email});const key=/#([\w-]{43})/.exec(mail.at(-1).text)[1];return (await x.go("/portal/","",{op:"enter",key})).headers.get("Set-Cookie").split(";")[0];};
 x.marks=()=>db.sql.prepare("SELECT client_id,mark FROM practice_portal_marks WHERE mark LIKE 'did:%' ORDER BY mark").all();
 x.coach=async id=>JSON.parse(/data-clients="([^"]*)"/.exec(await x.owner("?view=clients"))[1].replaceAll("&quot;",'"').replaceAll("&amp;","&").replaceAll("&#39;","'")).coach[id];
 x.tick=()=>portalTick(env,{sendMail,origin,now:x.now});x.plan=(id,items,more={})=>x.act({op:"client-plan",id,plan:JSON.stringify({items,note:""}),handled:"",mail:"1",...more});
 x.a=x.put(1,"Slow breath");x.b=x.put(1,"Shoulder drops");x.late=x.put(2,"Week two move");x.other=x.put(1,"Back move",{program:"lower_back"});for(const w of ["N01","N02","B01"])await x.act({op:"publish",id:w});
 return x;
}
test("a client checks off today's practice, one movement at a time",async t=>{
 const x=await setup(t),id=await x.add(),c=await x.signIn("alex@example.test");let h=await x.text("/portal/",c);
 assert.match(h,/Your practice is ready/);assert.match(h,/0 of 2 done/);assert.doesNotMatch(h,/3 to 5 times/);
 const r=await x.go("/portal/",c,{op:"did",id:x.a,slot:"1",on:"1",back:"/portal/"});assert.equal(r.headers.get("Location"),"/portal/#i-"+x.a);
 h=await x.text("/portal/",c);assert.match(h,/1 of 2 done/);assert.match(h,/Practiced 1 day this week/);
 // Not open yet, another program, a second time that isn't in the plan, or nonsense: nothing is saved.
 for(const f of [{id:x.late,slot:"1"},{id:x.other,slot:"1"},{id:x.a,slot:"2"},{id:x.a,slot:"9"},{id:"x",slot:"1"}])await x.go("/portal/",c,{op:"did",on:"1",...f});assert.equal(x.marks().length,1);
 await x.go("/portal/",c,{op:"did",id:x.b,slot:"1",on:"1"});assert.match(await x.text("/portal/",c),/all set for today/);
 await x.go("/portal/",c,{op:"did",id:x.b,slot:"1",on:""});assert.equal(x.marks().length,1);
 x.now=at("2026-12-29");assert.match(await x.text("/portal/",c),/0 of 2 done/);assert.equal((await x.coach(id)).week.filter(d=>d.done).length,1);
});
test("Mason sets one client's plan, and only that client gets it",async t=>{
 const x=await setup(t),id=await x.add();await x.add("bo@example.test",{name:"Bo"});const c=await x.signIn("alex@example.test"),b=await x.signIn("bo@example.test");
 for(const items of [[{id:x.late,amount:"",times:1}],[{id:x.other,amount:"",times:1}],[{id:x.a,amount:"",times:3}],[{id:x.a,amount:"",times:1},{id:x.a,amount:"",times:1}],[{id:x.a,amount:"y".repeat(61),times:1}]])assert.equal((await x.plan(id,items)).code,400);
 assert.equal((await x.act({op:"client-plan",id,plan:"{",handled:"",mail:"1"})).code,400);
 assert.equal((await x.act({op:"client-plan",id,plan:JSON.stringify({items:[{id:x.a,amount:"5 <slow> breaths",times:2}],note:"Go easy <b>today</b>"}),handled:"",mail:"1"})).code,200);
 const h=await x.text("/portal/",c);assert.match(h,/5 &lt;slow&gt; breaths/);assert.match(h,/Go easy &lt;b&gt;today/);assert.match(h,/Morning/);assert.match(h,/0 of 2 done/);assert.match(h,/More from this lesson[\s\S]*Shoulder drops/);
 await x.go("/portal/",c,{op:"did",id:x.a,slot:"2",on:"1"});assert.match(await x.text("/portal/",c),/✓ Evening/);
 const other=await x.text("/portal/",b);assert.doesNotMatch(other,/Go easy|Morning/);
 assert.match((await x.act({op:"client-log",id})).log[0].text,/Daily plan changed/);
 // Hiding the week's video falls back to the program instead of leaving a dead row.
 await x.act({op:"remove",id:x.a});assert.doesNotMatch(await x.text("/portal/",c),/Slow breath/);assert.match(await x.text("/portal/",c),/Shoulder drops/);
 await x.act({op:"client-pause",id});assert.equal((await x.plan(id,[])).code,409);
});
test("the check-in opens Sunday, takes one full answer, and reaches Mason's list",async t=>{
 const x=await setup(t),id=await x.add(),c=await x.signIn("alex@example.test"),send=(more={})=>x.go("/portal/",c,{op:"checkin",sunday:"2027-01-03",...ANSWERS,...more});
 assert.doesNotMatch(await x.text("/portal/",c),/weekly check-in/i);await send();assert.equal(x.db.sql.prepare("SELECT count(*) n FROM practice_portal_checkins").get().n,0);
 x.now=at("2027-01-03","00:30");assert.match(await x.text("/portal/",c),/Your weekly check-in/);
 await send({feel:"bad"});await send({sunday:"2026-12-27"});assert.equal(x.db.sql.prepare("SELECT count(*) n FROM practice_portal_checkins").get().n,0);
 await send({block:"sore",talk:"yes"});await send();const rows=x.db.sql.prepare("SELECT * FROM practice_portal_checkins").all();assert.equal(rows.length,1);assert.equal(JSON.parse(rows[0].answers).block,"sore");
 assert.match(await x.text("/portal/",c),/Thanks for checking in[\s\S]*before you try it again/);
 x.now=at("2027-01-04");const p=await x.coach(id);assert.equal(p.reasons[0].urgent,true);assert.match(p.reasons[0].text,/didn’t feel good, wants to hear/);assert.match(p.suggestion,/Get in touch first/);assert.match(await x.owner("?view=clients"),/Needs you \(1\)[\s\S]*Look first/);
 assert.equal((await x.plan(id,[],{handled:"drop table"})).code,400);await x.plan(id,[],{handled:p.reasons.map(r=>r.key).join(",")});assert.equal((await x.coach(id)).reasons.length,0);assert.match(await x.owner("?view=clients"),/Everyone is on track/);
 // Next week is a new question.
 x.now=at("2027-01-11");assert.ok((await x.coach(id)).reasons.some(r=>r.key==="ask:2027-01-10"));
 assert.equal(checkinDue({starts_on:"2027-01-02"},"2027-01-04"),"","someone who started Saturday waits a week");
});
test("missed practice, reassessments and the trial's end each show once",async t=>{
 const x=await setup(t),id=await x.add(),keys=async()=>(await x.coach(id)).reasons.map(r=>r.key.split(":")[0]);
 x.now=at("2026-12-29");assert.ok(!(await keys()).includes("missed"));x.now=at("2026-12-30");assert.ok((await keys()).includes("missed"));
 x.now=at("2027-01-19");assert.deepEqual((await keys()).filter(k=>["reassess","trial"].includes(k)),["reassess","trial"]);
 const text=(await x.coach(id)).reasons.map(r=>r.text).join("|");assert.match(text,/Week 4 reassessment due/);assert.match(text,/Trial ends Sunday, January 24/);
 const y=await setup(t),long=await y.add("long@example.test",{stage:"continuing",ends_on:""});y.now=at("2027-06-08");assert.ok((await y.coach(long)).reasons.some(r=>/Final reassessment/.test(r.text)));
 assert.match(suggest({...ANSWERS,feel:"hard"},5),/Ease off/);assert.match(suggest({...ANSWERS,feel:"easy"},5),/Ready for more/);assert.match(suggest({...ANSWERS,feel:"easy"},1),/until practice is steady/);assert.equal(suggest(null,0),"");
});
test("follow-up emails are off until turned on, never doubled, and say nothing private",async t=>{
 const x=await setup(t),id=await x.add();await x.add("never@example.test",{name:"Never Invited"});const c=await x.signIn("alex@example.test");await x.go("/portal/?item="+x.a,c);x.mail.length=0;
 x.now=at("2026-12-30","10:00");assert.equal(await x.tick(),null);assert.equal(x.mail.length,0);
 await x.act({op:"client-settings",reminders:"on",digest:"on"});
 x.now=at("2026-12-30","07:30");await x.tick();assert.equal(x.mail.length,0,"too early for anyone");
 x.now=at("2026-12-30","13:00");await Promise.all([x.tick(),x.tick()]);await x.tick();assert.deepEqual(x.mail.map(m=>m.to),["alex@example.test"]);
 x.now=at("2026-12-31","10:00");await x.tick();assert.deepEqual(x.mail.map(m=>m.to),["alex@example.test","hello@masonpalmer.co"],"one hello a week, one summary a day");
 for(const m of x.mail)assert.doesNotMatch(m.subject+m.text,/neck|shoulder|massage|trial|pain|Slow breath|\bDoe\b|Never/i);
 x.now=at("2027-01-03","10:00");await x.tick();await x.tick();assert.equal(x.mail.length,3);assert.match(x.mail[2].text,/check-in is ready/);
 await x.go("/portal/",c,{op:"checkin",sunday:"2027-01-03",...ANSWERS});await x.act({op:"client-settings",reminders:"on"});
 x.now=at("2027-01-05","10:00");await x.tick();assert.ok(!x.mail.slice(3).some(m=>/still open/.test(m.text)),"answered, so no reminder");
 x.now=at("2027-01-12","10:00");await x.tick();assert.match(x.mail.at(-1).text,/still open/);const n=x.mail.length;
 // Opting one person out, or pausing them, stops everything.
 await x.plan(id,[],{mail:""});x.now=at("2027-01-19","10:00");await x.tick();assert.equal(x.mail.length,n);
 await x.plan(id,[]);await x.act({op:"client-pause",id});await x.tick();assert.equal(x.mail.length,n);
});
test("scheduled jobs and the preview can't reach plans or answers",async t=>{
 const x=await setup(t);await x.add();for(const kind of ["practice_portal_plans","practice_portal_checkins","practice_portal_handled"])assert.equal((await recordsList(x.db,new URLSearchParams({kind}))).status,400);
 const h=await x.owner("?view=client&as=w2");assert.match(h,/Your weekly check-in|Today’s practice/);
 const press=/href="(\/admin\/course\?[^"]*did=did[^"]*)"/.exec(h)[1].replaceAll("&amp;","&").split("#")[0];assert.match(await x.owner(press.slice("/admin/course".length)),/✓ Done today/);
 assert.equal(x.marks().length,0);assert.equal(x.db.sql.prepare("SELECT count(*) n FROM practice_portal_checkins").get().n,0);
});

test("twelve lessons open across 24 weeks, and the same movements follow for everyone",async t=>{
 assert.deepEqual(RELEASE,[1,2,3,4,5,7,9,11,13,15,17,21]);
 const client={stage:"continuing",starts_on:START,ends_on:"",dates:scheduleFrom(START),time_zone:"America/Los_Angeles"},on=week=>accessFor(client,at(addDays(START,(week-1)*7)));
 assert.deepEqual([1,4,5,6,7,8,12,16,20,21,24,30].map(w=>[on(w).current,on(w).programWeek]),[[1,1],[4,4],[5,5],[5,6],[6,7],[6,8],[8,12],[10,16],[11,20],[12,21],[12,24],[12,24]]);
 assert.deepEqual([1,5,9,13,17,21].map(w=>on(w).focus),["Listen","Lengthen","Lengthen","Strengthen","Build capacity","Independence and maintenance"]);assert.equal(on(25).over,true);
 const x=await setup(t),six=x.put(6,"Sixth move",{sub:"mobility"}),five=x.put(5,"Fifth move",{sub:"mobility"});for(const w of ["N05","N06"])await x.act({op:"publish",id:w});
 await x.add("alex@example.test",{stage:"continuing",ends_on:""});await x.add("bo@example.test",{name:"Bo",stage:"continuing",ends_on:""});
 for(const email of ["alex@example.test","bo@example.test"]){
  x.now=at("2027-02-01");const c=await x.signIn(email),practice=async()=>(await x.text("/portal/",c)).split('id="movements"')[1];
  assert.match(await practice(),/Fifth move/);assert.doesNotMatch(await practice(),/Sixth move/);
  x.now=at("2027-02-02");assert.equal((await x.go("/portal/?item="+six,c)).status,404);
  x.now=at("2027-02-08");let h=await x.text("/portal/",c);assert.match(h,/Week 7 of 24/);
  x.now=at("2027-02-07");h=await x.text("/portal/",c);assert.match(h,/Week 6 of 24/);assert.match(h,/Your current lesson/);assert.match(h,/Fifth move/);assert.match(h,/Lesson 6[\s\S]*Opens Monday, February 8/);
  x.now=at("2027-02-08");assert.match(await practice(),/Sixth move/);
 }
 assert.ok(five);
});
test("days given back after a pause don't move someone's program week, until their start date changes",async t=>{
 const x=await setup(t),id=await x.add("alex@example.test",{stage:"continuing",ends_on:""}),c=await x.signIn("alex@example.test");
 x.now=at("2027-01-05");await x.act({op:"client-pause",id});x.now=at("2027-01-19");assert.equal((await x.act({op:"client-resume",id,shift:"1"})).days,14);
 assert.match(await x.text("/portal/",c),/Week 2 of 24/);
 await x.add("alex@example.test",{id,stage:"continuing",ends_on:"",starts_on:"2027-01-11",dates:JSON.stringify(scheduleFrom("2027-01-11"))});assert.match(await x.text("/portal/",c),/Week 2 of 24/);
 assert.equal(x.db.sql.prepare("SELECT count(*) n FROM practice_portal_away").get().n,0);
});

test("feeling worse waits for Mason, and holds back the cheerful reminder",async t=>{
 const x=await setup(t),id=await x.add(),c=await x.signIn("alex@example.test"),send=(sunday,more)=>x.go("/portal/",c,{op:"checkin",sunday,...ANSWERS,...more});x.mail.length=0;await x.act({op:"client-settings",reminders:"on"});
 x.put(3,"Third move");await x.act({op:"publish",id:"N03"});await x.go("/portal/?item="+x.a,c);
 x.now=at("2027-01-03");await send("2027-01-03",{week:"harder"});assert.match(await x.text("/portal/",c),/Leave out anything that doesn’t feel good/);
 x.now=at("2027-01-04");let p=await x.coach(id);assert.equal(p.reasons[0].urgent,true);assert.match(p.reasons[0].text,/feels worse than last week/);assert.match(p.suggestion,/ask what feels worse/);assert.equal(p.concern,true);
 x.now=at("2027-01-07","10:00");await x.tick();assert.equal(x.mail.filter(m=>/couple of days/.test(m.text)).length,0);assert.ok((await x.coach(id)).reasons.some(r=>/No practice for/.test(r.text)),"Mason still sees it");
 // A good week afterwards doesn't bury the one nobody answered.
 x.now=at("2027-01-10");await send("2027-01-10",{});p=await x.coach(id);assert.match(p.reasons[0].text,/Still open from Jan 3: feels worse/);
 await x.plan(id,[],{handled:"review:2027-01-03"});assert.ok(!(await x.coach(id)).reasons.some(r=>/Jan 3/.test(r.text)));
 x.now=at("2027-01-13","10:00");await x.tick();assert.equal(x.mail.filter(m=>/couple of days/.test(m.text)).length,1,"handled, so reminders resume");
});
test("a paused movement leaves one client's practice until Mason brings it back",async t=>{
 const x=await setup(t),id=await x.add();await x.add("bo@example.test",{name:"Bo"});const c=await x.signIn("alex@example.test"),b=await x.signIn("bo@example.test"),set=(items,paused)=>x.act({op:"client-plan",id,plan:JSON.stringify({items,note:"",paused}),handled:"",mail:"1"}),today=async who=>(await x.text("/portal/",who)).split('id="movements"')[1];
 assert.equal((await set([],[x.a])).code,200);let h=await today(c);assert.match(h,/0 of 1 done/);assert.match(h,/Paused for now: Slow breath/);assert.doesNotMatch(h.split("Paused for now")[0],/Slow breath/);assert.match(await today(b),/0 of 2 done/);
 await x.go("/portal/",c,{op:"did",id:x.a,slot:"1",on:"1"});assert.equal(x.marks().length,0);assert.match(await x.text("/portal/?item="+x.a,c),/Mason paused this one for you/);
 assert.deepEqual((await x.coach(id)).paused,[x.a]);assert.equal((await x.coach(id)).own,false);
 // His own plan for someone respects it too, even when it was the only movement in it.
 await set([{id:x.a,amount:"",times:1}],[x.a]);h=await today(c);assert.doesNotMatch(h,/0 of/);assert.match(h,/Paused for now: Slow breath/);
 for(const bad of [[x.other],"x",[null]])assert.equal((await set([],bad)).code,400);
 // Hidden and published again, it is still paused.
 await x.act({op:"hide",id:"N01"});assert.equal((await set([],[])).code,200);await x.act({op:"publish",id:"N01"});assert.match(await today(c),/Paused for now: Slow breath/);
 assert.equal((await set([],[])).code,200);assert.match(await today(c),/0 of 2 done/);
 // Nothing is borrowed from an earlier lesson.
 x.now=at("2027-01-04");h=await today(c);assert.match(h,/Week two move/);assert.doesNotMatch(h,/Slow breath|Shoulder drops/);
});
