import test from "node:test";
import assert from "node:assert/strict";
import {coursePage} from "../src/course-page.mjs";
import {programPortal,isProgramPortal} from "../src/client-program-portal.mjs";
import {ITEM,youtubeId} from "../src/course-media.mjs";
import {placeOf} from "../src/course-plan.mjs";
import {accessFor,localDay,scheduleFrom,trialEnd,addDays,isDay} from "../src/portal-rules.mjs";
import {recordsList} from "../src/job-records.mjs";
import {fixtureDb,seed,origin} from "./fixtures/content-board.mjs";
import {fakeStream,said,filed} from "./fixtures/course.mjs";
const admin={"Cf-Access-Jwt-Assertion":"x.y.z",Origin:origin},uuid=()=>crypto.randomUUID();
const at=(day,time="12:00")=>Date.parse(`${day}T${time}:00-08:00`),START="2026-12-28";
function setup(t,{now=at(START),youtube=()=>Response.json({title:"Neck reset"}),env={}}={}){
 const db=fixtureDb(),mail=[],waits=[],x={db,mail,now,fail:false};seed(db);
 t.mock.method(console,"error",()=>{});
 t.mock.method(globalThis,"fetch",async url=>{const u=String(url);
  if(u.startsWith("https://www.youtube.com/oembed"))return youtube();
  if(u.startsWith("https://i.ytimg.com/"))return new Response(new Uint8Array([255,216,255]),{headers:{"Content-Type":"image/jpeg"}});
  if(u.startsWith("https://api.anthropic.com/"))return said(filed);throw Error("Unexpected call "+u);});
 const all={PRACTICE_DB:db,PRACTICE_CONTENT_CURRICULUM:"enabled",ANTHROPIC_API_KEY:"k",STREAM:fakeStream().binding,...env},ctx={waitUntil:p=>waits.push(p)};
 const sendMail=async(_,key,m)=>{if(x.fail)throw Error("down");mail.push({key,...m});return "id";};
 const settle=async()=>{while(waits.length)await waits.shift();};
 const owner=async q=>(await coursePage(new Request(origin+"/admin/course"+q,{headers:admin}),all,ctx,origin,(b,status=200)=>new Response(b,{status}),{sendMail,now:x.now})).text();
 const act=async body=>{const {proof}=JSON.parse(await owner("?proof=1"));const r=await coursePage(new Request(origin+"/admin/course",{method:"POST",headers:admin,body:new URLSearchParams({proof,...body})}),all,ctx,origin,null,{sendMail,now:x.now});return {code:r.status,...await r.json()};};
 const get=async(path="/portal/",cookie="",method="GET")=>{const r=await programPortal(new Request(origin+path,{method,headers:cookie?{Cookie:cookie}:{}}),all,ctx,{origin,sendMail,now:x.now});await settle();return r;};
 const post=async(body,cookie="",headers={})=>{const r=await programPortal(new Request(origin+"/portal/",{method:"POST",headers:{Origin:origin,...(cookie?{Cookie:cookie}:{}),...headers},body:new URLSearchParams(body)}),all,ctx,{origin,sendMail,now:x.now});await settle();return r;};
 const text=async(path,cookie)=>(await get(path,cookie)).text();
 const add=async(more={})=>{const id=more.id||uuid(),s=more.starts_on||START;const r=await act({op:"client-save",id,name:"Alex Doe",email:"alex@example.test",program_id:"neck_shoulders",stage:"trial",starts_on:s,ends_on:trialEnd(s),time_zone:"America/Los_Angeles",dates:JSON.stringify(scheduleFrom(s)),...more});return {...r,id};};
 const keyIn=m=>/\/portal\/enter#([\w-]{43})/.exec(m.text)[1];
 const signIn=async email=>{await post({op:"link",email});const r=await post({op:"enter",key:keyIn(mail.at(-1))});assert.equal(r.status,303);return r.headers.get("Set-Cookie").split(";")[0];};
 const put=(role,program,week,sub,more={})=>{const id=uuid();db.sql.prepare("INSERT INTO practice_job_records(kind,key,data) VALUES(?,?,?)").run(ITEM,id,JSON.stringify({media:"video",media_id:"vidX",state:"placed",title:role+" "+week,role,...placeOf(program,week,sub).place,...more}));return id;};
 return Object.assign(x,{all,act,owner,get,post,text,add,keyIn,signIn,put,marks:()=>db.sql.prepare("SELECT client_id,mark FROM practice_portal_marks").all(),count:n=>db.sql.prepare("SELECT count(*) n FROM practice_portal_"+n).get().n});
}

test("weeks open at the client's own midnight, through clock changes and overrides",()=>{
 const c={stage:"trial",starts_on:"2027-03-08",ends_on:trialEnd("2027-03-08"),dates:scheduleFrom("2027-03-08"),time_zone:"America/Los_Angeles"};
 assert.equal(c.ends_on,"2027-04-04");assert.deepEqual(c.dates.slice(0,3),["2027-03-08","2027-03-15","2027-03-22"]);
 // Clocks change on 14 March, so midnight on the 15th is 07:00 UTC, not 08:00.
 assert.equal(accessFor(c,Date.parse("2027-03-15T06:59:59Z")).current,1);assert.equal(accessFor(c,Date.parse("2027-03-15T07:00:00Z")).current,2);
 assert.equal(accessFor({...c,time_zone:"America/New_York"},Date.parse("2027-03-15T04:00:00Z")).current,2);
 assert.equal(accessFor(c,Date.parse("2027-03-08T07:59:59Z")).state,"soon");
 assert.equal(accessFor(c,Date.parse("2027-04-05T06:59:59Z")).state,"open");assert.equal(accessFor(c,Date.parse("2027-04-05T07:00:00Z")).state,"ended");
 const early={...c,dates:c.dates.map(()=>c.starts_on)},a=accessFor(early,Date.parse("2027-03-09T20:00:00Z"));assert.equal(a.current,1);assert.equal(a.next,0);assert.equal(a.isOpen(4),true);assert.equal(a.isOpen(5),false);
 const on={...c,stage:"continuing",ends_on:""};assert.equal(accessFor(on,Date.parse("2027-04-06T20:00:00Z")).current,5);assert.equal(accessFor({...on,stage:"paused"},Date.parse("2027-04-06T20:00:00Z")).isOpen(1),false);
 assert.equal(localDay(Date.parse("2027-01-01T05:00:00Z"),"Pacific/Honolulu"),"2026-12-31");assert.equal(isDay("2027-02-30"),false);
 assert.equal(scheduleFrom("2027-01-01",new Map([[2,1]]))[1],"2027-01-01");
});
test("a sign-in link works once, expires, and never reveals who is on the list",async t=>{
 const x=setup(t);assert.equal((await x.add()).code,200);assert.equal(x.mail.length,0);
 const known=await x.post({op:"link",email:" Alex@Example.test "}),unknown=await x.post({op:"link",email:"nobody@example.test"});
 const strip=async r=>(await r.text()).replace(/nonce="\w+"/g,"");assert.equal(await strip(known),await strip(unknown));assert.equal(x.mail.length,1);
 const m=x.mail[0],key=x.keyIn(m);assert.equal(m.to,"alex@example.test");assert.doesNotMatch(m.subject+m.text,/neck|shoulder|back|massage|trial/i);
 assert.doesNotMatch(JSON.stringify(x.db.sql.prepare("SELECT * FROM practice_portal_keys").all()),new RegExp(key));assert.ok(!m.key.includes(key));
 // Opening the page, as a mail scanner would, does not use the link up.
 const page=await x.get("/portal/enter");assert.equal(page.status,200);assert.equal(page.headers.get("Referrer-Policy"),"same-origin");
 const [a,b]=await Promise.all([x.post({op:"enter",key}),x.post({op:"enter",key})]);assert.deepEqual([a.status,b.status].sort(),[303,400]);
 const c=(a.status===303?a:b).headers.get("Set-Cookie");for(const part of ["__Host-mp_portal=","HttpOnly","Secure","SameSite=Lax","Path=/"])assert.ok(c.includes(part),part);
 const cookie=c.split(";")[0];assert.match(await x.text("/portal/",cookie),/Neck &amp; Shoulders · Week 1 of 4/);
 await x.post({op:"link",email:"alex@example.test"});x.now+=21*60000;assert.equal((await x.post({op:"enter",key:x.keyIn(x.mail.at(-1))})).status,400);
 await x.post({op:"signout"},cookie);assert.match(await x.text("/portal/",cookie),/Email me a link/);
 // A session key is not a link, and a link is not a session.
 const again=await x.signIn("alex@example.test");assert.equal((await x.post({op:"enter",key:again.split("=")[1]})).status,400);
 x.now+=31*86400000;assert.match(await x.text("/portal/",again),/Email me a link/);
});
test("sign-in requests are limited, and other sites can’t post",async t=>{
 const x=setup(t);await x.add();for(let i=0;i<5;i++)await x.post({op:"link",email:"alex@example.test"},"",{"CF-Connecting-IP":"1.1.1."+i});assert.equal(x.mail.length,3);
 let last;for(let i=0;i<9;i++)last=await x.post({op:"link",email:"z@example.test"},"",{"CF-Connecting-IP":"2.2.2.2"});assert.equal(last.status,429);
 assert.equal((await x.post({op:"link",email:"alex@example.test"},"",{Origin:"https://evil.test"})).status,403);
 assert.equal((await programPortal(new Request("https://other.test/portal/"),x.all,{},{origin,now:x.now})).status,404);
 assert.equal((await programPortal(new Request(origin+"/portal/"),{...x.all,PRACTICE_CONTENT_CURRICULUM:"disabled"},{},{origin,now:x.now})).status,404);
 const plain=await programPortal(new Request(origin.replace("https:","http:")+"/portal/?screen=help"),x.all,{},{origin,now:x.now});assert.equal(plain.status,301);assert.equal(plain.headers.get("Location"),origin+"/portal/?screen=help");
 assert.ok(isProgramPortal("/portal/")&&!isProgramPortal("/portal/x"));
});
test("clients see only published copies, and an edit waits for Publish",async t=>{
 const x=setup(t),l=x.put("lesson","neck_shoulders",1,"body_scan",{title:"First lesson",note:"PRIVATE",transcript:"PRIVATE"}),guess=x.put("practice","neck_shoulders",1,"breathwork",{title:"A guess",unsure:true});await x.add();
 const c=await x.signIn("alex@example.test");
 for(const p of ["/portal/","/portal/?screen=library","/portal/?screen=program","/portal/?item="+l])assert.doesNotMatch(await x.text(p,c),/First lesson|PRIVATE/);
 assert.equal((await x.get("/portal/?play="+l,c)).status,404);
 await x.act({op:"week",id:"N01",overview:"Notice first."});assert.equal((await x.act({op:"publish",id:"N01"})).published,1);
 const h=await x.text("/portal/",c);assert.match(h,/First lesson/);assert.match(h,/Notice first\./);assert.doesNotMatch(h,/PRIVATE|A guess|vidX/);
 const play=await (await x.get("/portal/?play="+l,c)).json();assert.match(play.player,/signed\.vidX\/iframe\?autoplay=true$/);assert.equal((await x.get("/portal/?play="+guess,c)).status,404);
 await x.act({op:"item",id:l,title:"Renamed",role:"lesson",program_id:"neck_shoulders",week_number:"1",sub_pillar:"body_scan"});await x.act({op:"week",id:"N01",overview:"Draft words"});
 assert.doesNotMatch(await x.text("/portal/",c),/Renamed|Draft words/);assert.match(await x.owner(""),/Changes not published/);
 await x.act({op:"publish",id:"N01"});assert.match(await x.text("/portal/",c),/Renamed/);
 await x.act({op:"hide",id:"N01"});assert.doesNotMatch(await x.text("/portal/?screen=library",c),/Renamed/);
 await x.act({op:"publish",id:"N01"});await x.act({op:"remove",id:l});assert.equal((await x.get("/portal/?play="+l,c)).status,404);
 assert.ok(x.db.sql.prepare("SELECT detail FROM practice_portal_log WHERE subject='week:N01'").all().some(r=>r.detail.includes("Notice first.")));
});
test("two clients with different starts each see their own week, and only their own program",async t=>{
 const x=setup(t,{now:at("2027-01-05")});
 const one=x.put("lesson","neck_shoulders",1,"body_scan",{title:"Week one lesson"});x.put("lesson","neck_shoulders",2,"breathwork",{title:"Week two lesson"});
 const late=x.put("practice","neck_shoulders",9,"stability",{title:"Late video"}),guide=x.put("lesson","neck_shoulders",3,"anatomy",{media:"text",title:"Written three",description:"SECRET GUIDE"});const other=x.put("lesson","lower_back",1,"body_scan",{title:"Back lesson",files:JSON.stringify([{id:"f1",name:"back.pdf",type:"application/pdf",size:9}])});x.put("practice","neck_shoulders",1,"breathwork",{title:"Slow breath"});x.put("practice","neck_shoulders",2,"breathwork",{title:"Second breath"});
 for(const w of ["N01","N02","N03","N09","B01"])await x.act({op:"publish",id:w});
 await x.add();await x.add({name:"Bo",email:"bo@example.test",starts_on:"2027-01-05",ends_on:trialEnd("2027-01-05"),dates:JSON.stringify(scheduleFrom("2027-01-05"))});
 const a=await x.signIn("alex@example.test"),b=await x.signIn("bo@example.test");
 assert.match(await x.text("/portal/",a),/Week 2 of 4/);assert.match(await x.text("/portal/",a),/Fell behind\? No rush/);assert.match(await x.text("/portal/",b),/Week 1 of 4/);
 assert.equal((await x.get("/portal/?week=2",b)).status,404);assert.match(await x.text("/portal/?week=2",b),/Lesson 2 opens Tuesday, January 12/);assert.equal((await x.get("/portal/?week=5",a)).status,404);
 for(const c of [a,b]){const lib=await x.text("/portal/?screen=library",c);assert.match(lib,/Week one lesson/);assert.doesNotMatch(lib,/Late video|Back lesson/);for(const q of ["item="+other,"play="+other,"photo="+other,"item="+other+"&file=f1"])assert.equal((await x.get("/portal/?"+q,c)).status,404,q);assert.doesNotMatch(await x.text("/portal/?screen=library&q=back+lesson",c),/<b>Back lesson/);assert.doesNotMatch(lib,/Written three/);assert.equal((await x.get("/portal/?item="+late,c)).status,404);
  const no=await x.get("/portal/?item="+guide,c);assert.equal(no.status,404);assert.doesNotMatch(await no.text(),/SECRET/);assert.doesNotMatch(await x.text("/portal/?screen=library&q=secret",c),/Written three/);}
 assert.match(await x.text("/portal/?screen=program",b),/Opens Tuesday, January 12/);
 // Progress belongs to one person.
 await x.post({op:"done",id:one,on:"1",back:"/portal/?week=1"},a);assert.match(await x.text("/portal/?week=1",a),/Mark as not done/);assert.doesNotMatch(await x.text("/portal/",b),/Mark as not done/);
 await x.post({op:"day",on:"1"},a);assert.match(await x.text("/portal/",a),/Practiced 1 day this week/);assert.match(await x.text("/portal/",b),/Practiced 0 days this week/);
 await x.post({op:"done",id:other,on:"1"},a);assert.ok(!x.marks().some(m=>m.mark==="done:"+other));
 await x.post({op:"done",id:guide,on:"1"},b);assert.ok(!x.marks().some(m=>m.mark==="done:"+guide));
 assert.equal((await x.post({op:"done",id:one,on:"1",back:"https://evil.test/"},a)).headers.get("Location"),"/portal/");
 x.now=at("2027-01-13");assert.match(await x.text("/portal/",a),/Week 3 of 4/);assert.match(await x.text("/portal/?item="+guide,a),/SECRET GUIDE/);
});
test("a trial ends without continuing itself, and only the owner moves someone on",async t=>{
 const x=setup(t),v=x.put("lesson","neck_shoulders",5,"mobility",{title:"Week five"});await x.act({op:"publish",id:"N05"});const {id}=await x.add(),c=await x.signIn("alex@example.test");
 await x.post({op:"done",id:v,on:"1"},c);assert.equal(x.marks().length,0);x.now=at("2027-01-24","23:30");assert.match(await x.text("/portal/",c),/Week 4 of 4/);
 x.now=at("2027-01-25","00:30");assert.match(await x.text("/portal/",c),/Your access has ended/);assert.equal((await x.get("/portal/?play="+v,c)).status,404);assert.match(await x.text("/portal/?screen=library",c),/access has ended/);
 await x.post({op:"day",on:"1"},c);assert.ok(!x.marks().some(m=>m.mark.startsWith("day:")));
 assert.equal((await x.add({id,stage:"continuing",ends_on:""})).code,200);await x.post({op:"done",id:v,on:"1"},c);const h=await x.text("/portal/",c);assert.match(h,/Week 5 of 24 · Lengthen/);assert.match(h,/Mark as not done/);
 await x.add({id,stage:"paused",ends_on:""});assert.match(await x.text("/portal/",c),/access is paused/);
 const hist=(await x.act({op:"client-log",id})).log.map(l=>l.text).join("|");assert.match(hist,/stage from Trial to Continuing/);assert.doesNotMatch(hist,/alex@/);
 await x.add({id,email:"new@example.test"});assert.match(await x.text("/portal/",c),/Email me a link/);
 assert.equal((await x.act({op:"client-remove",id})).code,200);assert.equal(x.count("keys"),0);assert.equal(x.count("clients"),1);assert.equal(x.count("marks"),1);
});
test("adding a client checks the dates and emails no one until asked",async t=>{
 const x=setup(t);const dates=scheduleFrom(START);
 for(const more of [{email:"nope"},{name:""},{stage:"free"},{ends_on:""},{ends_on:"2026-01-01"},{starts_on:"2026-02-30"},{dates:"[]"},{dates:JSON.stringify([dates[1],dates[0],...dates.slice(2)])},{time_zone:"Mars"}])assert.equal((await x.add(more)).code,400,JSON.stringify(more));
 const {id}=await x.add();assert.equal((await x.add({id:uuid()})).code,409);assert.equal(x.mail.length,0);assert.match(await x.owner("?view=clients"),/Alex Doe[\s\S]*No link sent yet/);
 assert.equal((await x.act({op:"client-link",id,email:"other@example.test"})).code,409);
 x.fail=true;assert.equal((await x.act({op:"client-link",id,email:"alex@example.test"})).code,502);assert.equal(x.count("keys"),0);x.fail=false;
 assert.equal((await x.act({op:"client-link",id,email:"alex@example.test"})).sent,true);x.now+=2*86400000;assert.equal((await x.post({op:"enter",key:x.keyIn(x.mail[0])})).status,303);
 // The preview draws a made-up client and leaves every real record alone.
 const before=[x.marks().length,x.count("clients"),x.count("log"),x.mail.length];for(const q of ["","&as=w3","&as=soon","&as=ended","&as=w9","&screen=library"]){const h=await x.owner("?view=client"+q);assert.doesNotMatch(h,/Alex|alex@/);}
 assert.deepEqual([x.marks().length,x.count("clients"),x.count("log"),x.mail.length],before);
 assert.equal((await recordsList(x.db,new URLSearchParams({kind:"practice_portal_clients"}))).status,400);
});
test("YouTube links are checked, filed and played without storage turned on",async t=>{
 for(const u of ["https://youtu.be/aqz-KE-bpKQ?si=x","youtube.com/watch?v=aqz-KE-bpKQ&t=3","https://m.youtube.com/shorts/aqz-KE-bpKQ"])assert.equal(youtubeId(u),"aqz-KE-bpKQ");
 for(const u of ["https://evil.test/watch?v=aqz-KE-bpKQ","https://youtube.com.evil.test/watch?v=aqz-KE-bpKQ","https://youtu.be/<script>","javascript:alert(1)"])assert.equal(youtubeId(u),"");
 const x=setup(t,{env:{STREAM:undefined}}),id=uuid(),r=await x.act({op:"youtube",id,url:"https://youtu.be/aqz-KE-bpKQ",note:"desk people"});assert.equal(r.item.state,"placed",r.message);
 assert.equal((await x.act({op:"youtube",id:uuid(),url:"https://youtu.be/aqz-KE-bpKQ"})).code,409);
 await x.act({op:"publish",id:"N01"});await x.add();const c=await x.signIn("alex@example.test");
 assert.match((await (await x.get("/portal/?play="+id,c)).json()).player,/^https:\/\/www\.youtube-nocookie\.com\/embed\/aqz-KE-bpKQ\?/);
 const page=await x.get("/portal/",c);assert.match(page.headers.get("Content-Security-Policy"),/frame-src https:\/\/www\.youtube-nocookie\.com/);assert.match(await page.text(),/strict-origin-when-cross-origin/);
 for(const [code,words] of [[401,/Allow embedding/],[404,/Unlisted, not Private/],[500,/didn’t answer/]])assert.match((await setup(t,{youtube:()=>new Response("",{status:code})}).act({op:"youtube",id:uuid(),url:"https://youtu.be/bbbbbbbbbbb"})).message,words);
});
test("attachments are private, checked, ordered and published with their item",async t=>{
 const x=setup(t),item=x.put("lesson","neck_shoulders",1,"body_scan"),pdf=Buffer.concat([Buffer.from("%PDF-1.7 "),Buffer.alloc(30,7)]),f=uuid(),g=uuid(),half=pdf.subarray(0,18).toString("base64"),rest=pdf.subarray(18).toString("base64");
 await x.act({op:"file",id:item,file:f,part:"0",parts:"2",name:"Home \"plan\".pdf",data:half});const r=await x.act({op:"file",id:item,file:f,part:"1",parts:"2",name:"Home \"plan\".pdf",data:rest});assert.equal(r.item.files.length,1);
 assert.match((await x.act({op:"file",id:item,file:g,part:"0",parts:"1",name:"x.pdf",data:Buffer.from("<script>alert(1)</script>").toString("base64")})).message,/PDF, JPEG or PNG/);
 await x.act({op:"file",id:item,file:g,part:"0",parts:"1",name:"b.pdf",data:pdf.toString("base64")});assert.deepEqual((await x.act({op:"files",id:item,ids:[g,f].join(",")})).item.files.map(y=>y.id),[g,f]);
 await x.add();const c=await x.signIn("alex@example.test"),path=`/portal/?item=${item}&file=${f}`;assert.equal((await x.get(path,c)).status,404);
 await x.act({op:"publish",id:"N01"});const got=await x.get(path,c);assert.deepEqual(Buffer.from(await got.arrayBuffer()),pdf);assert.match(got.headers.get("Content-Disposition"),/^attachment/);assert.match(got.headers.get("Content-Security-Policy"),/sandbox/);
 assert.equal((await x.get(path)).status,401);assert.equal((await x.get(`/portal/?item=${uuid()}&file=${f}`,c)).status,404);
 await x.act({op:"files",id:item,ids:g});assert.equal((await x.get(path,c)).status,200);await x.act({op:"publish",id:"N01"});assert.equal((await x.get(path,c)).status,404);
});
test("order, guides and opening days are the owner's to set",async t=>{
 const x=setup(t),a=x.put("lesson","neck_shoulders",1,"body_scan",{title:"AAA"}),b=x.put("lesson","neck_shoulders",1,"breathwork",{title:"BBB"});
 assert.equal((await x.act({op:"order",id:"N01",ids:b})).code,409);await x.act({op:"order",id:"N01",ids:[b,a].join(",")});const h=await x.owner("?view=client");assert.ok(h.indexOf("BBB")<h.indexOf("AAA"));
 const g=await x.act({op:"guide",id:uuid(),week:"N02"});assert.equal(g.item.media,"text");
 assert.equal((await x.act({op:"week",id:"N02",opens_day:"0"})).code,400);await x.act({op:"week",id:"N02",opens_day:"4"});assert.match(await x.owner("?view=clients"),/&quot;neck_shoulders&quot;:\[0,3,14/);
 assert.equal(addDays("2026-12-31",1),"2027-01-01");
});
