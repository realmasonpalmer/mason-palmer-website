import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {adminIntake} from "../src/admin-intake.mjs";
import {createFullIntakeTable} from "../src/public-full-intake.mjs";
import {deckValues,renderPlanOfCare} from "../src/plan-of-care.mjs";
import {deckScript} from "../src/plan-of-care-editor.mjs";
import {cleanDeck} from "../src/plan-of-care-page.mjs";
import {grade,syllables} from "./support/reading-level.mjs";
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

const ids=html=>[...html.matchAll(/<section class="[^"]*" id="(\w+)"/g)].map(m=>m[1]),opening=["cover","goal","told","threshold","roadmap","together","portal","measure","trial","weeks"];
test("everyone starts with the trial, then sees both programs with the trial counted",()=>{
 const html=renderPlanOfCare(row);
 assert.deepEqual(ids(html),[...opening,"next","months3","months6"]);assert.doesNotMatch(html,/<section[^>]* hidden/);
 assert.match(part(html,"trial"),/30-Day Movement \+ Massage Trial[^]*4-week[^]*\$750[^]*Two 90-minute/);
 assert.match(part(html,"next"),/3 months[^]*6 visits[^]*6 months[^]*12 visits/);
 assert.match(part(html,"months3"),/\$1,275<small> left[^]*Save \$225[^]*\$2,025 total[^]*\$1,500<small> left[^]*No discount[^]*2 payments of \$750<br>\$2,250 total[^]*counts as month 1/);
 assert.match(part(html,"months6"),/\$3,200<small> left[^]*Save \$550[^]*\$3,950 total[^]*\$3,750<small> left[^]*No discount[^]*5 payments of \$750<br>\$4,500 total/);
 assert.match(part(html,"threshold"),/Most people stop here/);assert.doesNotMatch(part(html,"roadmap"),/Months/);
});
test("the owner can show one program, and a promise gets its own slide",()=>{
 assert.deepEqual(ids(renderPlanOfCare(row,{edits:{length:"3"}})),[...opening,"months3"]);
 const six=renderPlanOfCare(row,{edits:{length:"6",promise:"I’ll be honest with you."}});
 assert.deepEqual(ids(six),[...opening,"months6","promise"]);assert.match(part(six,"roadmap"),/Months 5–6/);
 // Decks saved earlier drop the old automatic title and keep a custom one.
 assert.equal(deckValues(row,{title:"Your Six-Month Neck & Shoulders Program"}).title,"Your Neck & Shoulders Program");
 assert.equal(deckValues(row,{title:"Paddle season"}).title,"Paddle season");
});
test("the deck shows only what they wrote on the intake form",()=>{
 const html=renderPlanOfCare(row);
 assert.match(part(html,"told"),/What you told me[^]*Neck[^]*<b>7<\/b> out of 10[^]*“Since May”/);
 assert.match(part(html,"measure"),/<b>7<small>\/10<\/small><\/b> <span>Neck</);
 assert.doesNotMatch(html,/What changed today|id="changed"/);
 // A cleared answer stays cleared instead of returning from the intake.
 assert.equal(deckValues(row,{goal:""}).goal,"");assert.equal(deckValues(row).promise,"");
});
test("edits save beside the intake, reopen in the deck, and refuse a stale tab",async()=>{
 const {sql,send,save}=fixture();
 assert.deepEqual(await (await save({area1:"Neck and jaw",goal:"Paddle with my son"})).json(),{ok:true});
 const html=await (await send()).text();
 assert.match(html,/<h2>Neck and jaw/);assert.match(html,/“Paddle with my son”/);assert.match(html,/data-revision="1"/);
 assert.equal((await save({goal:"Old tab"},0)).status,409);
 assert.equal((await save({goal:"Second save"},1)).status,200);
 assert.match(await (await send()).text(),/“Second save”/);
 assert.equal(sql.prepare("SELECT answers FROM practice_full_intakes").get().answers,row.answers);
});
test("other sites, and bad fields are refused",async()=>{
 const {sql,save}=fixture();
 assert.equal((await save({},0,"https://other.example")).status,403);
 for(const bad of [{goal:"x".repeat(261)},{program:"constructor"},{score1:"11"},{length:"4"},{extra:"x"}])assert.equal((await save(bad)).status,400);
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
test("every slide reads at a 5th grade level or below",()=>{
 for(const [w,n] of [["strengthen",2],["program",2],["together",3],["weeks",1],["payments",2],["listen",2],["ease",1]])assert.equal(syllables(w),n,w);
 assert.ok(grade(["The practitioner evaluates musculoskeletal limitations before recommending individualized interventions."])>12);
 // The client's own words are theirs, so a blank intake leaves only the deck's wording.
 const html=renderPlanOfCare({id,version:3,name:"Ana",answers:JSON.stringify({issues:[{area:"Neck",score:5}],goals:["","","",""]})}).replace(/<iframe[^]*?<\/iframe>/g,""),all=[];
 for(const [,slide,body] of html.matchAll(/<section class="[^"]*" id="(\w+)"[^>]*>([^]*?)<\/section>/g)){
  const blocks=body.replace(/<button[^]*?<\/button>/g,"").split(/<\/(?:p|h\d|li|div|blockquote)>|<br>(?=\$|\d)/).map(x=>x.replace(/<[^>]*>/g," ").replace(/&amp;/g,"and").trim()).filter(x=>/[a-z]/i.test(x));
  all.push(...blocks);if(process.env.SHOW_GRADES)console.log(slide,grade(blocks).toFixed(1));
  // The cover carries the practice and program names.
  if(slide!=="cover")assert.ok(grade(blocks)<6,slide+" "+grade(blocks));
 }
 if(process.env.SHOW_GRADES)console.log("whole deck",grade(all).toFixed(1));
 assert.ok(grade(all)<6);
});
