import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import {DatabaseSync} from "node:sqlite";
import {leadPriorityPath,leadPriorityApi,leadPriorityScript,rankLeadPriorities,readLeadPrioritySignals} from "../src/admin-lead-priority.mjs";
const now=Date.UTC(2026,11,17,23),day=86400000;
const fixture=()=>{const db=new DatabaseSync(":memory:");
 const wrap=(q,args=[])=>({bind:(...args)=>wrap(q,args),all:async()=>({results:db.prepare(q).all(...args)}),run:async()=>db.prepare(q).run(...args)});
 return {db,d1:{prepare:wrap,batch:async statements=>Promise.all(statements.map(x=>x.all()))}};
};
test("GET returns bounded incoming previews, excludes outbound body, STOP, unmatched calls and unrelated records",async()=>{
 const {db,d1}=fixture();
 db.exec("CREATE TABLE practice_communications(id,kind,contact_id,channel,destination,body,status,provider_id,created_at,subject);CREATE TABLE practice_inbound_calls(kind,contact_id,status,created_at);CREATE TABLE practice_lead_touches(kind,lead_id,channel,at);CREATE TABLE practice_lead_social_receipts(kind,lead_id,task,at);CREATE TABLE practice_contact_sms_consent(phone,revoked_at);CREATE TABLE practice_checkout_leads(id,phone)");
 const put=(id,kind,key,channel,body,status,when=now-10000)=>db.prepare("INSERT INTO practice_communications VALUES(?,?,?,?,?,?,?,'provider',?,NULL)").run(id,kind,key,channel,"PRIVATE_DESTINATION",body,status,when);
 put("gmail-123","b2c","alias","email","Secret message","received",now-20000);
 put("inbound-SM1","b2b","blocked","sms","STOP","received");
 put("inbound-SM2","b2c","alias","sms","Secret message","received");
 put("feedback-001","b2c","alias","email","PRIVATE_OUTBOUND_BODY","accepted");
 put("01234567-89ab-4cde-8123-0123456789ab","b2b","followed","email","Secret","accepted");
 put("gmail-456","client","unmatched","email","Secret","received");
 db.exec("INSERT INTO practice_checkout_leads VALUES('revoked','(971) 555-1234');INSERT INTO practice_contact_sms_consent VALUES('+19715551234',8)");
 db.prepare("INSERT INTO practice_inbound_calls VALUES('b2c','alias','missed',?),('b2c',NULL,'missed',?),('b2c','old','missed',?)").run(now-5000,now-5000,now-31*day);
 db.prepare("INSERT INTO practice_lead_social_receipts VALUES('instagram','social','reply',?)").run(new Date(now-5000).toISOString());
 const data=await readLeadPrioritySignals(d1,now), map=Object.fromEntries(data.signals.map(s=>[s.kind+":"+s.id,s]));
 assert.deepEqual(map["b2c:alias"],{kind:"b2c",id:"alias",emailAt:now-20000,smsAt:now-10000,callAt:now-5000,emailPreview:{at:now-20000,subject:"",body:"Secret message"},smsPreview:{at:now-10000,subject:"",body:"Secret message"}});
 assert.deepEqual(map["b2c:revoked"],{kind:"b2c",id:"revoked",blocked:true});
 assert.equal(map["b2b:followed"].outboundAt,now-10000);assert.equal(map["instagram:social"].outboundAt,now-5000);
 assert.equal(map["b2b:blocked"],undefined);assert.equal(map["client:unmatched"],undefined);assert.equal(map["b2c:old"],undefined);
 assert.doesNotMatch(JSON.stringify(data),/PRIVATE_DESTINATION|PRIVATE_OUTBOUND_BODY|9715551234|STOP/i);
 const res=await leadPriorityApi(new Request("https://example.org"+leadPriorityPath),d1);
 assert.equal(res.status,200);assert.equal(res.headers.get("Cache-Control"),"private, no-store");
 assert.equal((await leadPriorityApi(new Request("https://example.org"+leadPriorityPath,{method:"POST"}),d1)).status,403);
});
test("ranks distinct real work, exact aliases only, recent checkout/cooldown and uncontactable exclusions",()=>{
 const make=(id,stage,attrs={})=>({id,kind:"b2c",stage,name:id,email:"fixture@example.org",priorityAddedAt:now-10*day,...attrs});
 const cards=[make("follow","contacted",{priorityStageAt:now-4*day}),make("warm","social"),make("checkout","checkout",{priorityCheckoutAt:now-day}),make("reply","contacted",{priorityIds:["alias"]}),make("reply","contacted",{priorityIds:["alias"]}),make("no-alias","new"),make("recent","checkout",{priorityCheckoutAt:now-1000}),make("cooldown","checkout"),make("answered","new"),make("closed","closed"),make("cold","new"),make("past","past"),make("self-test","checkout",{priorityExcluded:true}),make("blocked","contacted",{priorityIds:["blocked-alt"]}),make("noncontact","contacted",{email:""}),make("done","paid"),make("social-replied","replied",{kind:"instagram",priorityStageAt:"2026-12-17 20:00:00",priorityTouchAt:"2026-12-17 20:00:00"}),make("social-answered","replied",{kind:"instagram",priorityStageAt:"2026-12-17 20:00:00"}),make("due7","followed_up",{priorityStageAt:now-5*day}),make("b2c-replied","engaged",{priorityStageAt:now-1000})];
 const signals=[{kind:"b2c",id:"alias",smsAt:now-9000},{kind:"b2c",id:"cooldown",outboundAt:now-10000},{kind:"b2c",id:"answered",callAt:now-3000,outboundAt:now-2000},{kind:"b2c",id:"closed",emailAt:now-1000},{kind:"b2b",id:"no-alias",emailAt:now-1000},{kind:"b2c",id:"blocked-alt",blocked:true},{kind:"instagram",id:"social-answered",outboundAt:now-5000}];
 assert.deepEqual(rankLeadPriorities(cards,signals,now).map(x=>x.key),["b2c:b2c-replied","b2c:reply","instagram:social-replied","b2c:checkout","b2c:follow","b2c:warm"]);
});
test("rendered script opens the existing drawer without a POST and clears only after new signal data",async()=>{
 class El{
  constructor(){this.events=new Map();this.children=[];this.nodes=new Map();this.attributes=new Map();this.open=false;}
  querySelector(s){return this.nodes.get(s);} setAttribute(k,v){this.attributes.set(k,v);}
  addEventListener(k,fn){this.events.set(k,fn);} append(...els){this.children.push(...els);} replaceChildren(){this.children=[];}
  showModal(){this.open=true;} close(){this.open=false;} remove(){this.removed=true;}
 }
 const bell=new El(),badge=new El(),mobile=new El(),mobileBadge=new El(),dialog=new El(),list=new El(),status=new El(),more=new El(),close=new El(),node=new El(),toggle=new El();
 bell.nodes.set("[data-lead-priority-count]",badge); mobile.nodes.set("[data-lead-priority-count]",mobileBadge);mobile.classList={contains:x=>x==="lead-priority-mobile-button"};
 for(const [key,el] of Object.entries({items:list,status,more,close}))dialog.nodes.set("[data-lead-priority-"+key+"]",el);
 node.nodes.set("[data-kanban-toggle]",toggle);
 node.dataset={task:JSON.stringify({kind:"b2c",id:"a",stage:"new",name:"Fixture",email:"a@example.org",tools:"/admin/contact?kind=b2c&id=a&tab=email"})};
 let opened=0,openedHref="";toggle.click=()=>opened++;
 const globalEvents=new Map(),fetches=[];
 let signals=[{kind:"b2c",id:"a",smsAt:now-10000}];
 const doc={querySelectorAll:s=>s==="[data-lead-priority-open]"?[bell,mobile]:[],querySelector:s=>s===".all-board[data-crm-lead-board]"?{querySelectorAll:()=>[node]}:bell,getElementById:()=>dialog,createElement:tag=>{const e=new El();if(tag==="a")e.click=()=>{opened++;openedHref=e.href;};return e;},addEventListener:(k,v)=>globalEvents.set(k,v)};
 const bundled=leadPriorityScript.replace("const timestamp=v=>{","const timestamp=__name(v=>{").replace("};\n const archivedThrough=","}, \"timestamp\");\n const archivedThrough=");
 assert.match(bundled,/const timestamp=__name/);
 vm.runInNewContext(bundled,{document:doc,fetch:async(url,init)=>{fetches.push([url,init]);return {ok:true,json:async()=>({asOf:now,signals})};}});
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 await flush();assert.equal(badge.textContent,"1");assert.equal(badge.hidden,false);assert.equal(mobileBadge.textContent,"1");assert.equal(mobileBadge.hidden,false);
 mobile.events.get("click")();await flush();assert.equal(dialog.open,true);assert.equal(list.children.length,1);
 list.children[0].children[1].children[0].events.get("click")();assert.equal(opened,1);assert.equal(openedHref,"/admin/contact?kind=b2c&id=a&tab=text");assert.equal(dialog.open,false);assert.equal(badge.textContent,"1");
 signals=[{kind:"b2c",id:"a",smsAt:now-10000,outboundAt:now-5000}];
 globalEvents.get("close")({target:{matches:()=>true}});await flush();
 assert.equal(badge.hidden,true);assert.equal(mobileBadge.hidden,false);assert.equal(mobileBadge.textContent,"0");
 assert.ok(fetches.every(([url,init])=>url===leadPriorityPath&&!init.method));
});

test("mobile column controls traverse every visible stage including empty lanes",async()=>{
 const names=["To Contact","Contacted","Engaged","Free 30-Minute Massage","Paid Bookings & Clients","Packages"];
 let left=0, pageScrolled=0, fetches=0;
 const events=new Map(), made=()=>({nodes:new Map(),events:new Map(),querySelector(s){return this.nodes.get(s)},addEventListener(k,fn){this.events.set(k,fn)},setAttribute(){},replaceChildren(){},showModal(){},close(){}});
 const prev=made(),next=made(),label=made(),nav=made(),mobile=made(),badge=made(),modal=made(),status=made(),list=made(),more=made(),close=made(),stage=made();
 nav.nodes.set("[data-lead-stage-prev]",prev);nav.nodes.set("[data-lead-stage-next]",next);nav.nodes.set("[data-lead-stage-label]",label);mobile.nodes.set("[data-lead-priority-count]",badge);
 for(const [k,v] of Object.entries({status,items:list,more,close}))modal.nodes.set("[data-lead-priority-"+k+"]",v);
 const lanes=names.map((name,i)=>({dataset:{boardGroup:"stage"+i},getAttribute:()=>name,getBoundingClientRect:()=>({left:12+i*280-left})}));
 const board={querySelectorAll:s=>s===".pipe-lane:not([hidden])"?lanes:[],getBoundingClientRect:()=>({left:12,top:900}),get scrollLeft(){return left},scrollTo({left:v}){left=v;events.get("scroll")?.();},scrollIntoView(){pageScrolled++},addEventListener:(k,v)=>events.set(k,v)};
 const doc={querySelectorAll:()=>[mobile],getElementById:()=>modal,querySelector:s=>s===".all-board[data-crm-lead-board]"?board:s==="[data-lead-mobile-controls]"?nav:s==="[data-lead-stage]"?stage:null,addEventListener(){}};
 const window={innerHeight:800,addEventListener(){},setInterval(){},matchMedia:()=>({matches:true})};
 vm.runInNewContext(leadPriorityScript,{document:doc,window,fetch:async()=>({ok:true,json:async()=>({signals:[],asOf:now})})});
 assert.match(label.textContent,/To Contact.*1\/6/);assert.equal(prev.disabled,true);
 for(let i=1;i<6;i++){next.events.get("click")();assert.match(label.textContent,new RegExp(names[i].replace("&","&").replace("-","-")));}assert.equal(next.disabled,true);assert.equal(pageScrolled,5);
 prev.events.get("click")();assert.match(label.textContent,/Paid Bookings/);
 stage.events.get("change")({target:{value:"stage1"}});assert.match(label.textContent,/Contacted.*2\/6/);
});


test("archives persist without touching leads, stale retries do not overwrite newer activity, and cross-site requests are rejected",async()=>{
 const {db,d1}=fixture();
 db.exec("CREATE TABLE practice_checkout_leads(id,phone);INSERT INTO practice_checkout_leads VALUES('a','fixture')");
 const record={kind:"b2c",id:"a",reason:"Follow-up due",at:now-4*day};
 const url="https://example.org"+leadPriorityPath;
 const post=(record,origin="https://example.org",site="same-origin")=>leadPriorityApi(new Request(url,{method:"POST",headers:{"Origin":origin,"Sec-Fetch-Site":site,"Content-Type":"application/json"},body:JSON.stringify(record)}),d1);
 assert.equal((await post(record,"https://evil.example")).status,403);
 assert.equal((await post(record,undefined,"cross-site")).status,403);
 assert.equal((await post({...record,reason:"anything"})).status,400);
 assert.equal((await post({...record,id:"../"})).status,400);
 assert.equal((await post(record)).status,200);
 assert.equal((await post({...record,at:record.at-1000})).status,200);
 const {archives}=await readLeadPrioritySignals(d1,now);
 assert.deepEqual(archives.map(x=>({...x})),[record]);
 assert.equal(db.prepare("SELECT count(*) AS n FROM practice_checkout_leads").get().n,1);
 const make=(id,at=record.at)=>({kind:"b2c",id,name:id,email:"fixture@example.org",stage:"contacted",priorityStageAt:at});
 assert.deepEqual(rankLeadPriorities([make("a"),make("b")],[],now,archives).map(x=>x.key),["b2c:b"]);
 assert.deepEqual(rankLeadPriorities([make("a",now-3*day)],[],now,archives).map(x=>x.key),["b2c:a"]);
 assert.equal(rankLeadPriorities([make("a")],[{kind:"b2c",id:"a",smsAt:now-10000}],now,archives)[0].reason,"Text reply");
 const reply={kind:"b2c",id:"a",reason:"Text reply",at:now-10000};
 await post(reply);
 const saved=(await readLeadPrioritySignals(d1,now)).archives;
 assert.equal(rankLeadPriorities([make("a")],[{kind:"b2c",id:"a",smsAt:reply.at}],now,saved).length,0);
 assert.equal(rankLeadPriorities([make("a")],[{kind:"b2c",id:"a",smsAt:reply.at+1}],now,saved).length,1);
});
test("archive button saves the exact notification and updates both badges; failed save keeps the item",async()=>{
 class El{
  constructor(){this.events=new Map();this.children=[];this.nodes=new Map();this.attributes=new Map();this.open=false;}
  querySelector(s){return this.nodes.get(s)} setAttribute(k,v){this.attributes.set(k,v)}
  addEventListener(k,fn){this.events.set(k,fn)} append(...els){this.children.push(...els)} replaceChildren(){this.children=[]}
  showModal(){this.open=true} close(){this.open=false}
 }
 const bell=new El(),badge=new El(),mobile=new El(),mobileBadge=new El(),dialog=new El(),list=new El(),status=new El(),more=new El(),close=new El(),node=new El();
 bell.nodes.set("[data-lead-priority-count]",badge);mobile.nodes.set("[data-lead-priority-count]",mobileBadge);mobile.classList={contains:x=>x==="lead-priority-mobile-button"};
 for(const [key,el] of Object.entries({items:list,status,more,close}))dialog.nodes.set("[data-lead-priority-"+key+"]",el);
 node.dataset={task:JSON.stringify({kind:"b2c",id:"a",stage:"contacted",name:"Fixture",email:"a@example.org",priorityStageAt:now-4*day})};
 const doc={querySelectorAll:s=>s==="[data-lead-priority-open]"?[bell,mobile]:[],querySelector:s=>s===".all-board[data-crm-lead-board]"?{querySelectorAll:()=>[node]}:null,getElementById:()=>dialog,createElement:()=>new El(),addEventListener(){}};
 let fail=true,archives=[],posted=[];
 vm.runInNewContext(leadPriorityScript,{document:doc,fetch:async(url,init)=>{if(init.method==="POST"){const record=JSON.parse(init.body);posted.push(record);if(fail)return {ok:false};archives.push(record);return {ok:true,json:async()=>({archived:true})}}return {ok:true,json:async()=>({asOf:now,signals:[],archives})}}});
 const flush=()=>new Promise(resolve=>setImmediate(resolve));await flush();mobile.events.get("click")();await flush();
 const archive=()=>list.children[0].children[1].children[1];
 assert.equal(archive().textContent,"Archive notification");await archive().events.get("click")();
 assert.equal(badge.hidden,true,"follow-ups are not new activity");assert.equal(mobileBadge.textContent,"1");assert.equal(list.children[0].children[0].children[2].textContent,"Couldn’t archive. Try again.");
 fail=false;await archive().events.get("click")();assert.equal(mobileBadge.textContent,"0");assert.equal(badge.hidden,true);assert.equal(list.children.length,0);
 assert.deepEqual(posted.at(-1),{kind:"b2c",id:"a",reason:"Follow-up due",at:now-4*day});
 bell.events.get("click")();await flush();assert.equal(list.children.length,0);
});

test("new incoming text and email preview separately, link to exact contact, client without lead appears, archives are channel scoped",async()=>{
 const {db,d1}=fixture();
 db.exec("CREATE TABLE clients(id,name);INSERT INTO clients VALUES('c1','Existing Client'),('c2','No Lead Client');CREATE TABLE practice_communications(id,kind,contact_id,channel,destination,body,status,provider_id,created_at,subject)");
 const put=(id,kind,contact,channel,body,at,subject="")=>db.prepare("INSERT INTO practice_communications VALUES(?,?,?,?,?,?,'received','fixture',?,?)").run(id,kind,contact,channel,"private-destination",body,at,subject);
 put("gmail-one","client","c1","email","Email body",now-2000,"Booking question");
 put("inbound-old","client","c1","sms","Old text",now-5000);
 put("inbound-new","client","c1","sms","Hello <script> "+ "x".repeat(500),now-1000);
 put("gmail-two","client","c2","email","Another reply",now-3000,"Hi");
 const data=await readLeadPrioritySignals(d1,now),lead={kind:"b2c",id:"lead",clientId:"c1",stage:"booked",name:"Booked Client"};
 const items=rankLeadPriorities([lead],data.signals,now);
 assert.deepEqual(items.map(x=>[x.name,x.reason,x.contactKind,x.contactId]),[["Booked Client","Text reply","client","c1"],["Booked Client","Email reply","client","c1"],["No Lead Client","Email reply","client","c2"]]);
 assert.equal(items[0].preview.body.length,240);assert.match(items[0].preview.body,/Hello <script>/);
 assert.deepEqual(items[1].preview,{at:now-2000,subject:"Booking question",body:"Email body"});
 assert.doesNotMatch(JSON.stringify(data),/private-destination|Old text/);
 const archived=rankLeadPriorities([lead],data.signals,now,[{kind:"b2c",id:"lead",reason:"Text reply",at:now-1000}]);
 assert.deepEqual(archived.map(x=>x.reason),["Email reply","Email reply"]);
});
