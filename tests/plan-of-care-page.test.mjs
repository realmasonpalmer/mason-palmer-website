import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {adminIntake} from "../src/admin-intake.mjs";
import {createFullIntakeTable} from "../src/public-full-intake.mjs";
import {deckValues,renderPlanOfCare,DECK_FIELDS} from "../src/plan-of-care.mjs";
import {deckScript} from "../src/plan-of-care-editor.mjs";
import {cleanDeck} from "../src/plan-of-care-page.mjs";
import {portalPreview} from "../src/plan-of-care-portal.mjs";
const origin="https://masonpalmer.co",id="12345678-1234-4abc-abcd-0123456789ab",client="aaaaaaaa-1111-4aaa-8aaa-aaaaaaaaaaaa";
const row={id,version:3,name:"Jordan Sample",answers:JSON.stringify({issues:[{area:"Neck",score:7}],goals:["Since May","Reaching","Paddle again","Family"]})};
function fixture(){
 const sql=new DatabaseSync(":memory:");
 sql.exec("CREATE TABLE clients(id TEXT PRIMARY KEY,name TEXT,email TEXT);"+createFullIntakeTable);
 sql.prepare("INSERT INTO clients VALUES(?,?,?)").run(client,"Jordan Sample","fixture@example.test");
 sql.prepare("INSERT INTO practice_full_intakes(id,version,name,email,phone,appointment_date,answers,signature) VALUES(?,?,?,?,?,?,?,?)").run(id,3,row.name,"fixture@example.test","+15035550100","",row.answers,"{}");
 const db={prepare(q){const s=sql.prepare(q),bind=(...p)=>({first:async()=>s.get(...p)??null,all:async()=>({results:s.all(...p)}),run:async()=>({results:[],meta:{changes:s.run(...p).changes}})});return {...bind(),bind};}};
 const send=init=>adminIntake(new Request(origin+"/admin/intake-form?plan="+id,init),{PRACTICE_DB:db},{render:(b,status)=>new Response(b,{status}),when:String});
 const save=(change={},revision=0,from=origin)=>send({method:"POST",headers:{Origin:from},body:new URLSearchParams({...deckValues(row),...change,revision})});
 return {sql,send,save};
}
const part=(html,slide)=>html.match(new RegExp('<section class="[^"]*" id="'+slide+'"[^]*?</section>'))[0];

test("slides follow the six-month sequence and the introductory one starts hidden",()=>{
 const html=renderPlanOfCare(row);
 assert.deepEqual([...html.matchAll(/<section class="[^"]*" id="(\w+)"/g)].map(m=>m[1]),["cover","goal","discovered","changed","threshold","roadmap","together","portal","measure","program","intro"]);
 assert.match(html,/id="intro" hidden>/);assert.match(part(html,"intro"),/\$750<small> for four weeks[^]*counts toward the six-month payment option/);
 assert.match(part(html,"threshold"),/Most people stop here/);
 assert.match(part(html,"together"),/12 private 90-minute[^]*24 weeks/);
});
test("results are never invented: no slide until they are entered, and nothing is graded for the owner",()=>{
 assert.match(renderPlanOfCare(row),/id="changed" data-gap/);
 const blank=deckValues(row);
 for(const k of DECK_FIELDS)if(/^(finding|note|measure|before|after|result|felt|promise)/.test(k))assert.equal(blank[k],"",k);
 const slide=part(renderPlanOfCare(row,{edits:{measure1:"Turn <b>",before1:"45°",after1:"40°",result1:""}}),"changed");
 assert.match(slide,/Turn &lt;b&gt;/);assert.match(slide,/Here’s what we saw/);assert.doesNotMatch(slide,/Improved|class="mark"/);
 // A cleared answer stays cleared instead of returning from the intake.
 assert.equal(deckValues(row,{goal:""}).goal,"");
});
test("edits save beside the intake, reopen in the deck, and refuse a stale tab",async()=>{
 const {sql,send,save}=fixture();
 assert.deepEqual(await (await save({finding1:"Shoulder lifts first",goal:"Paddle with my son"})).json(),{ok:true});
 const html=await (await send()).text();
 assert.match(html,/Shoulder lifts first/);assert.match(html,/“Paddle with my son”/);assert.match(html,/data-revision="1"/);
 assert.equal((await save({goal:"Old tab"},0)).status,409);
 assert.equal((await save({goal:"Second save"},1)).status,200);
 assert.match(await (await send()).text(),/“Second save”/);
 assert.equal(sql.prepare("SELECT answers FROM practice_full_intakes").get().answers,row.answers);
});
test("other sites, bad fields and orphaned results are refused",async()=>{
 const {sql,save}=fixture();
 assert.equal((await save({},0,"https://other.example")).status,403);
 for(const bad of [{goal:"x".repeat(261)},{program:"constructor"},{score1:"11"},{result1:"cured"},{extra:"x"}])assert.equal((await save(bad)).status,400);
 assert.match((await (await save({after1:"60°"})).json()).error,/Name measurement 1/);
 assert.equal(cleanDeck({}),null);
 assert.equal(sql.prepare("SELECT count(*) n FROM sqlite_schema WHERE name='practice_deck_edits'").get().n,0);
});
test("a matched intake refuses a save from the old page",async()=>{
 const {sql,save}=fixture();
 sql.prepare("UPDATE practice_full_intakes SET client_id=?").run(client);
 assert.equal((await save()).status,409);
});
test("the portal slide is the real portal, and an unpublished week never shows as empty",()=>{
 const item={key:"k",program_id:"neck_shoulders",week_number:1,lesson_id:"N01",slot_id:"N01-body_scan",sub_pillar:"body_scan",pillar:"listen",role:"lesson",media:"video",state:"placed",title:"Heavy <shoulders>"};
 const ready=portalPreview({first:"Jordan",program:"neck_shoulders",items:[item],texts:new Map([["N01",{}]])});
 assert.match(ready,/Heavy &lt;shoulders&gt;/);assert.match(ready,/Welcome, Jordan/);assert.doesNotMatch(ready,/<script/);
 const empty=portalPreview({program:"lower_back"});
 assert.match(empty,/Lower Back/);assert.doesNotMatch(empty,/isn’t ready yet/);
});
test("the browser script parses",()=>{assert.doesNotThrow(()=>new Function(deckScript));});
