import test from "node:test";
import assert from "node:assert/strict";
import {deckTags} from "../src/plan-of-care.mjs";
import {fillRequests,fitSize,slidesClient,TEMPLATE_ID} from "../src/plan-of-care-slides.mjs";
import {planOfCarePage} from "../src/plan-of-care-page.mjs";
const origin="https://masonpalmer.co",path="/admin/clients/abc/plan-of-care/3f2b8c1e-0000-4000-8000-000000000001";
const row=(over={})=>({id:"3f2b8c1e-0000-4000-8000-000000000001",version:3,name:"Jamie Example",submitted_at:"2026-12-29 18:00:00",answers:JSON.stringify({issues:[{area:"Low back <b>",score:8},{area:"Left hip",score:null},{area:"Neck",score:3}],goals:["Since May","Can’t lift my son","Hike Dog Mountain","He turns five in June"]}),...over});
const blank=row({answers:JSON.stringify({issues:[],goals:["","","",""]})});
const box=(objectId,runs,w=8,h=1.7)=>{let i=0;return {objectId,size:{width:{magnitude:3000000},height:{magnitude:3000000}},transform:{scaleX:w*914400/3000000,scaleY:h*914400/3000000},shape:{text:{textElements:[{endIndex:1,paragraphMarker:{}},...runs.map(([content,size])=>{const startIndex=i;i+=content.length;return {...(startIndex?{startIndex}:{}),endIndex:i,textRun:{content,style:size?{fontSize:{magnitude:size,unit:"PT"}}:{}}};})]}}};};
const template=()=>({slides:[
 {objectId:"cover",pageElements:[box("name",[["{{first_name}},\nyour\npath forward.\n",54]],6,2.6)]},
 {objectId:"goalSlide",pageElements:[box("eyebrow",[["WHAT YOU WANT\n",10]]),box("goal",[["“{{goal}}”\n",38]]),box("why",[["YOUR WHY   ",10],["{{why}}\n",15]],7.6,.9)]},
 {objectId:"told",pageElements:[box("area",[["{{main_area}}\n",32]],4.6,1.35),{objectId:"grp",transform:{scaleX:1,scaleY:1},elementGroup:{children:[box("score",[["{{score}}",36],["  out of 10 for discomfort\n",15]],4.6,.65)]}},box("pattern",[["“{{ Pattern }}”\n",19]],4.6,1.2)]},
 {objectId:"measure",pageElements:[box("start",[["{{starting_point}}\n",19]],2.7,1.9),box("short",[["{{goal_short}}\n",19]],2.7,1.9),box("typo",[["{{gaol}}\n",19]])]},
]});
const ids=(requests,kind)=>requests.filter(r=>r[kind]).map(r=>r[kind].objectId);
const fills=requests=>Object.fromEntries(requests.filter(r=>r.replaceAllText).map(r=>[r.replaceAllText.containsText.text,r.replaceAllText.replaceText]));

test("tags carry only what the client wrote",()=>{
 assert.deepEqual(deckTags(row()),{first_name:"Jamie",program_title:"Your Program",goal:"Hike Dog Mountain",why:"He turns five in June",main_area:"Low back <b>",score:"8",pattern:"Since May",starting_point:"8/10 Low back <b>\n3/10 Neck",goal_short:"Hike Dog Mountain"});
 assert.equal(deckTags(row({version:1,answers:JSON.stringify(["Stiff neck","","","Run","Family"])})).program_title,"Your Neck & Shoulders Program");
 for(const [typed,shown] of [["JOHN SMITH","John"],["MARY-ANN","Mary-Ann"],["McKenna","McKenna"],["TJ","TJ"],["","Hello"]])assert.equal(deckTags(row({name:typed})).first_name,shown);
 assert.equal(deckTags(row({version:9})),null);assert.equal(deckTags(row({answers:"[]"})),null);
});
test("every tag is filled and an unknown one is left for the owner to see",()=>{
 const requests=fillRequests(template(),deckTags(row()));
 assert.deepEqual(ids(requests,"deleteObject"),[]);assert.deepEqual(ids(requests,"updateTextStyle"),[]);
 assert.deepEqual(fills(requests),{"{{first_name}}":"Jamie","{{goal}}":"Hike Dog Mountain","{{why}}":"He turns five in June","{{main_area}}":"Low back <b>","{{score}}":"8","{{ Pattern }}":"Since May","{{starting_point}}":"8/10 Low back <b>\n3/10 Neck","{{goal_short}}":"Hike Dog Mountain"});
 const sneaky=row({answers:JSON.stringify({issues:[],goals:["","","See {{why}}","Kids"]})});
 assert.equal(fills(fillRequests(template(),deckTags(sneaky)))["{{goal}}"],"See why");
});
test("blank answers take their box or slide away and never put words in the client’s mouth",()=>{
 assert.deepEqual(ids(fillRequests(template(),deckTags(blank)),"deleteObject"),["goalSlide","told"]);
 const partial=row({answers:JSON.stringify({issues:[{area:"Hip",score:null}],goals:["","","Run a 10K",""]})});
 const requests=fillRequests(template(),deckTags(partial));
 assert.deepEqual(ids(requests,"deleteObject"),["why","score","pattern"]);
 assert.equal(fills(requests)["{{starting_point}}"],"We’ll find your start point.");
});
test("long answers get smaller text that fits; short ones keep the template’s size",()=>{
 const long="walk my dog up the big hill every single morning ".repeat(4).trim(),resized=fillRequests(template(),deckTags(row({answers:JSON.stringify({issues:[],goals:["","",long,"Fun"]})}))).filter(r=>r.updateTextStyle).map(r=>r.updateTextStyle);
 assert.deepEqual(resized.map(r=>r.objectId),["goal","short"]);
 assert.deepEqual(resized[0].textRange,{type:"FIXED_RANGE",startIndex:0,endIndex:11});
 for(const r of resized)assert.ok(r.style.fontSize.magnitude>=12&&r.style.fontSize.magnitude<38);
 assert.equal(fitSize("{{x}}","Short",20,{w:200,h:50}),20);assert.equal(fitSize("{{x}}","word ".repeat(400),20,{w:200,h:50}),12);assert.equal(fitSize("{{x}}","long ".repeat(50),20,{w:0,h:0}),20);
});

function google(t,{template:meta={driveId:"D"},fail={},files=[]}={}){
 const calls=[];
 t.mock.method(globalThis,"fetch",async(url,init={})=>{
  const u=new URL(url),method=init.method||"GET",key=method+" "+(u.pathname.endsWith("/copy")?"copy":u.pathname.endsWith(":batchUpdate")?"fill":u.hostname.startsWith("slides")?"read":u.pathname.endsWith("/files")?"list":u.pathname.endsWith(TEMPLATE_ID)?"template":"deck");
  calls.push({key,url:u,body:init.body&&JSON.parse(init.body)});assert.equal(init.headers.Authorization,"Bearer tok");
  if(fail[key])return new Response(fail[key][1]||"{}",{status:fail[key][0]});
  return Response.json({"GET template":meta,"GET list":{files},"POST copy":{id:"newdeck1234567"},"GET read":template()}[key]||{});
 });
 return {calls,slides:slidesClient(async()=>"tok")};
}
const render=(body,status=200)=>new Response(body,{status}),opts=slides=>({origin,back:"/admin/clients/abc?tab=plan",slides,account:"site@example.invalid",render,when:String});
const get=()=>new Request(origin+path),post=(headers={})=>new Request(origin+path,{method:"POST",body:"",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded","Sec-Fetch-Site":"same-origin",...headers}});

test("making a deck copies the current template, fills the copy, and never writes to the template",async t=>{
 const {calls,slides}=google(t),r=await planOfCarePage(post(),row(),opts(slides));
 assert.equal(r.status,303);assert.equal(r.headers.get("Location"),path);
 assert.deepEqual(calls.map(c=>c.key),["POST copy","GET read","POST fill"]);
 assert.match(calls[0].body.name,/^Plan of Care · Jamie Example · /);assert.deepEqual(calls[0].body.appProperties,{intake:row().id});
 for(const c of calls.slice(1))assert.ok(c.url.pathname.includes("newdeck1234567"));
});
test("a deck that can’t be filled is removed and the owner is told",async t=>{
 const {calls,slides}=google(t,{fail:{"POST fill":[500]}}),r=await planOfCarePage(post(),row(),opts(slides));
 assert.equal(r.status,503);assert.match(await r.text(),/No deck was made/);
 const last=calls.at(-1);assert.equal(last.key,"PATCH deck");assert.deepEqual(last.body,{trashed:true});assert.ok(last.url.pathname.endsWith("newdeck1234567"));
});
test("requests from another site make nothing",async t=>{
 const {calls,slides}=google(t);
 for(const headers of [{Origin:"https://evil.example"},{"Sec-Fetch-Site":"cross-site"}])assert.equal((await planOfCarePage(post(headers),row(),opts(slides))).status,403);
 assert.equal(calls.length,0);
});
test("the page lists this intake’s decks and links to the template",async t=>{
 const {calls,slides}=google(t,{files:[{id:"deck1234567890",name:"Plan <b>",createdTime:"2026-12-30T10:00:00Z"},{id:"bad id",name:"x"}]}),page=await (await planOfCarePage(get(),row(),opts(slides))).text();
 assert.ok(page.includes("https://docs.google.com/presentation/d/deck1234567890/edit"));assert.ok(page.includes(TEMPLATE_ID));
 assert.match(page,/Plan &lt;b&gt;/);assert.doesNotMatch(page,/bad id/);assert.match(page,/Make another deck/);
 assert.ok(calls.find(c=>c.key==="GET list").url.searchParams.get("q").includes("value='"+row().id+"'"));
 assert.equal(await planOfCarePage(get(),row({version:9}),opts(slides)),null);
});
test("setup problems say exactly what to do",async t=>{
 for(const [setup,text] of [[{template:{}},/shared drive/],[{fail:{"GET template":[404]}},/Content manager[^]*site@example\.invalid/],[{fail:{"GET template":[403,'{"reason":"SERVICE_DISABLED"}']}},/Google Slides API/],[{fail:{"GET template":[500]}},/Try again in a minute/]]){
  t.mock.restoreAll();const r=await planOfCarePage(get(),row(),opts(google(t,setup).slides));
  assert.equal(r.status,503);const page=await r.text();assert.match(page,text);assert.doesNotMatch(page,/<form/);
 }
});
