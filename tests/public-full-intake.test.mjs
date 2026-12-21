import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import worker from "../worker.js";
import {readFullIntakes,renderFullIntakes} from "../src/public-full-intake.mjs";
const origin="https://masonpalmer.co";
const name="Jamie Example",email="jamie@example.com", client="1".repeat(32);
function fixture(){
 const sqlite=new DatabaseSync(":memory:");
 sqlite.exec(`CREATE TABLE clients(id TEXT PRIMARY KEY,email TEXT,name TEXT);
  CREATE TABLE practice_bookings(id TEXT,client_id TEXT);
  CREATE TABLE practice_booking_sms_consent(booking_id TEXT,phone_e164 TEXT,consented_at TEXT);
  CREATE TABLE purchases(client_id TEXT,stripe_session_id TEXT);
  CREATE TABLE practice_checkout_leads(phone TEXT,stripe_session_id TEXT,created_at TEXT);
  CREATE TABLE practice_manual_visits(client_id TEXT, starts_at TEXT, phone_e164 TEXT);
  INSERT INTO clients VALUES('${client}','${email}','${name}');
  INSERT INTO practice_manual_visits VALUES('${client}','2026-12-20','+15035550100');`);
 function prepare(sql){
  const statement=sqlite.prepare(sql);
  const bound=(...a)=>({first:async()=>statement.get(...a),all:async()=>({results:statement.all(...a)}),run:async()=>statement.run(...a)});
  return {...bound(),bind:bound};
 }
 const db={prepare};
 const env={PRACTICE_DB:db,FULL_INTAKE_RATE:{limit:async()=>({success:true})}};
 const input={id:crypto.randomUUID(),version:1,agreed:true,name,email,phone:"(503) 555-0100",date:"",goals:["<script>secret</script>","","","",""],signature:{mode:"type",value:name}};
 const submit=(x=input,headers={})=>worker.fetch(new Request(origin+"/api/intake",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json",...headers},body:JSON.stringify(x)}),env);
 return {env,sqlite,db,input,submit};
}
test("public form shares existing copy, requires contact details and has no admin navigation",async()=>{
 const r=await worker.fetch(new Request(origin+"/intake"),{});
 assert.equal(r.status,200);
 assert.match(r.headers.get("Cache-Control"),/no-store/);
 const h=await r.text();
 for(const id of ["client-name","client-email","client-phone"])assert.match(h,new RegExp('<input id="'+id+'"[^>]+required'));
 assert.doesNotMatch(h,/Appointment date|visit-date/);
 assert.match(h,/Consent to massage/);assert.match(h,/Cancellation, rescheduling/);assert.match(h,/Submit intake form/);
 assert.doesNotMatch(h,/href="\/admin/);
 assert.doesNotThrow(()=>new Function(h.match(/<script>([\s\S]+)<\/script>/)[1]));
 assert.equal((await worker.fetch(new Request(origin+"/api/intake"),{})).status,404);
 assert.equal((await worker.fetch(new Request(origin+"/admin/intake-form"),{})).status,403);
});
test("one public submission attaches to one matching client, retries never overwrite it",async()=>{
 const {db,input,submit}=fixture();
 assert.deepEqual(await (await submit()).json(),{ok:true});
 assert.deepEqual(await (await submit({...input,goals:["replacement","","","",""]})).json(),{ok:true});
 const records=await readFullIntakes(db,client);
 assert.equal(records.length,1);
 assert.equal(records[0].phone,"+15035550100");
 assert.match(records[0].answers,/secret/);
 assert.doesNotMatch(records[0].answers,/replacement/);
 assert.equal((await readFullIntakes(db)).length,0);
 const html=renderFullIntakes(records,{when:()=>"",esc:s=>String(s).replaceAll("<","&lt;")});
 assert.match(html,/&lt;script>/);assert.doesNotMatch(html,/<script>/);
});
test("v2 form captures top priority and why, v1 copies still render",async()=>{
 const {db,input,submit}=fixture();
 const v2={...input,id:crypto.randomUUID(),version:2,goals:["Low back","","","","Hike again","Keep up with my kids"]};
 assert.deepEqual(await (await submit(v2)).json(),{ok:true});
 assert.equal((await submit({...v2,id:crypto.randomUUID(),goals:["a","b","c","d","e"]})).status,400);
 assert.equal((await submit({...v2,id:crypto.randomUUID(),version:"constructor"})).status,400);
 assert.deepEqual(await (await submit()).json(),{ok:true});
 const html=renderFullIntakes(await readFullIntakes(db,client),{when:()=>"",esc:s=>String(s)});
 assert.match(html,/top priority[\s\S]*Low back/);assert.match(html,/matter to you right now\?<\/dt><dd>Keep up with my kids/);
 assert.match(html,/form v1/);
 const page=await (await worker.fetch(new Request(origin+"/intake"),{})).text();
 assert.doesNotMatch(page,/How your care works|The threshold|Why does that matter to you now/);
 assert.ok(page.includes("5. Everyone needs a \"why\", what keeps you going when things are tough, and what keeps you going?"));
 assert.equal((page.match(/<textarea id="goal/g)||[]).length,4);
 assert.equal((page.match(/type="radio" name="score1"/g)||[]).length,10);
});
test("mismatch or ambiguous email is privately queued, not attached",async()=>{
 const {db,sqlite,input,submit}=fixture();
 const fresh={...input,id:crypto.randomUUID(),phone:"503-555-0101",signature:{mode:"draw",value:[[[1,2],[50,80]]]}};
 assert.deepEqual(await (await submit(fresh)).json(),{ok:true});
 sqlite.prepare("INSERT INTO clients VALUES(?,?,?)").run("2".repeat(32),email.toUpperCase(),name);
 assert.deepEqual(await (await submit()).json(),{ok:true});
 assert.equal((await readFullIntakes(db,client)).length,0);
 assert.equal((await readFullIntakes(db)).length,2);
});
test("non-origin, rate-limited, oversize and unsigned submissions never write",async()=>{
 const {db,env,input,submit}=fixture();
 assert.equal((await submit(input,{Origin:"https://example.com"})).status,404);
 assert.equal((await submit({...input,agreed:false})).status,400);
 assert.equal((await submit({...input,extra:"X".repeat(66000)})).status,413);
 env.FULL_INTAKE_RATE.limit=async()=>({success:false});
 assert.equal((await submit()).status,429);
 assert.deepEqual(await readFullIntakes(db),[]);
});

test("a forged or expired thank-you marker cannot unlock the dedicated page",async()=>{
 const {paidBookingIntakeCookie}=await import("../src/paid-booking-intake.mjs");
 const secret="whsec_fixture_not_a_provider_secret",env={STRIPE_WEBHOOK_SECRET:secret};
 const current=(await paidBookingIntakeCookie(secret)).split(";")[0];
 const forged=current.slice(0,-1)+(current.endsWith("a")?"b":"a");
 const old=(await paidBookingIntakeCookie(secret,Date.now()-1_000_000)).split(";")[0];
 for(const cookie of [forged,old]){
  const res=await worker.fetch(new Request(origin+"/book/thank-you",{headers:{Cookie:cookie}}),env);
  assert.equal(res.status,303);
  assert.equal(res.headers.get("Location"),"/book/");
  const ordinary=await worker.fetch(new Request(origin+"/intake"),env);
  assert.match(await ordinary.text(),/Submit intake form/);
 }
});

test("plan of care deck is prefilled from intake answers and escapes them",async()=>{
 const {renderPlanOfCare,planOfCareFields}=await import("../src/plan-of-care.mjs");
 const row={version:2,name:"Jamie <b>Example",answers:JSON.stringify(["Low back <script>","","Can’t sit at work","","Hike Dog Mountain","Keep up with my kids"])};
 const html=renderPlanOfCare(row,{back:"/admin/clients/abc?tab=plan"});
 assert.match(html,/Jamie’s<br><em>Plan of Care/);assert.match(html,/Low back &lt;script&gt;/);assert.doesNotMatch(html,/<script>alert|Low back <script>/);
 assert.match(html,/Can’t sit at work/);assert.match(html,/Hike Dog Mountain/);assert.match(html,/Keep up with my kids/);
 assert.match(html,/Strengthen &amp; maintain/);assert.match(html,/Threshold/);
 assert.match(html,/\$250/);assert.match(html,/\$1,350/);assert.match(html,/\$2,400/);assert.match(html,/60-minute option/);assert.match(html,/\$175/);assert.match(html,/\$950/);
 assert.equal(planOfCareFields({version:1,name:"A",answers:JSON.stringify(["Neck","x","","Run","Family"])}).priority,"Neck");
 assert.equal(renderPlanOfCare({version:9,name:"A",answers:"[]"}),null);
 assert.equal((await worker.fetch(new Request(origin+"/admin/clients/abc/plan-of-care/def"),{})).status,403);
});

test("v3 scores discomfort only and carries every answer to the record and the deck",async()=>{
 const {renderPlanOfCare}=await import("../src/plan-of-care.mjs");
 const {questionsV3,motivationQuestion}=await import("../src/intake-questions.mjs");
 const {db,env,input,submit}=fixture();
 const v3={...input,id:crypto.randomUUID(),version:3,issues:[{area:"Low back <b>",score:8},{area:"Left hip",score:null},{area:"",score:null}],goals:["Since May, worse sitting","Can’t lift my son","Hike Dog Mountain","He turns five in June"]};
 for(const bad of [{issues:undefined},{issues:[{area:"x",score:11}]},{issues:[{area:"x",score:"8"}]},{issues:[{area:"x",score:0}]},{goals:["a"]}])
  assert.equal((await submit({...v3,...bad,id:crypto.randomUUID()})).status,400);
 assert.deepEqual(await (await submit(v3)).json(),{ok:true});
 const rows=await readFullIntakes(db,client),esc=s=>String(s).replaceAll("<","&lt;");
 const record=renderFullIntakes(rows,{when:()=>"",esc,planHref:r=>"/deck/"+r.id});
 assert.match(record,/Low back &lt;b> · <strong>8\/10<\/strong><br>Left hip<\/dd>/);
 for(const q of questionsV3)assert.ok(record.includes(q));
 assert.ok(record.indexOf("Open slide deck")>record.indexOf("</details>"));
 const deck=renderPlanOfCare(rows[0]);
 for(const text of ["Low back &lt;b&gt;","<b>8</b>/10","Left hip","Since May, worse sitting","Can’t lift my son","Hike Dog Mountain","He turns five in June","How we’ll know it’s working"])assert.ok(deck.includes(text),text);
 // No score, no measurement slide; a damaged record has no deck.
 assert.doesNotMatch(renderPlanOfCare({version:3,name:"A",answers:JSON.stringify({issues:[],goals:["","","",""]})}),/How we’ll know/);
 assert.equal(renderPlanOfCare({version:3,name:"A",answers:"[]"}),null);
 const page=await (await worker.fetch(new Request(origin+"/intake"),env)).text();
 for(const q of [...questionsV3.slice(0,-1),motivationQuestion])assert.ok(page.includes(q),q);
});
test("the best self slide shows the client’s goal without a photo and shrinks long goals",async()=>{
 const {renderPlanOfCare}=await import("../src/plan-of-care.mjs");
 const slide=goal=>renderPlanOfCare({version:3,name:"Ana",answers:JSON.stringify({issues:[],goals:["","",goal,""]})}).match(/<section class="slide dark center best[^]*?<\/section>/)[0];
 assert.match(slide("Run a 10K"),/center best">[^]*“Run a 10K”/);assert.doesNotMatch(slide("Run a 10K"),/url\(/);
 assert.match(slide("a".repeat(66)),/best medium"/);assert.match(slide("word ".repeat(40)),/best long"/);
 assert.match(slide(""),/best version of yourself/);
});

test("the deck tidies name capitalization and makes the same refund promise on both plan slides",async()=>{
 const {renderPlanOfCare,planOfCareFields}=await import("../src/plan-of-care.mjs");
 const row=name=>({version:3,name,answers:JSON.stringify({issues:[],goals:["","","",""]})});
 for(const [typed,shown] of [["JOHN SMITH","John"],["john","John"],["MARY-ANN","Mary-Ann"],["JOSÉ","José"],["McKenna","McKenna"],["TJ","TJ"],["","Your"]])assert.equal(planOfCareFields(row(typed)).first,shown);
 const slides=renderPlanOfCare(row("JOHN")).split("<section").filter(x=>x.includes("No questions asked"));
 assert.equal(slides.length,2);assert.match(slides[0],/Choose your plan[^]*I’ll refund the total/);assert.match(slides[1],/Prefer a shorter visit/);
 // The discount is only for paying upfront, so each plan states its monthly total.
 assert.match(slides[0],/\$225 a visit[^]*Save \$150 when you pay upfront[^]*3 monthly payments of \$500<br>\(\$1,500 total\)/);
});

test("an intake waiting for review opens its own deck",async()=>{
 const {adminIntake}=await import("../src/admin-intake.mjs");
 const {env,input,submit}=fixture(),id=crypto.randomUUID();
 await submit({...input,id,email:"else@example.com"});
 const render=(b,status=200)=>new Response(b,{status}),when=String;
 const list=await (await adminIntake(new Request(origin+"/admin/intake-form"),env,{render,when})).text();
 assert.ok(list.includes('/admin/intake-form?plan='+id));
 assert.match(await (await adminIntake(new Request(origin+"/admin/intake-form?plan="+id),env,{render,when})).text(),/Plan of Care/);
 assert.equal((await adminIntake(new Request(origin+"/admin/intake-form?plan=nope"),env,{render,when})).status,404);
});

test("an invited guest with no discomfort still gets a sensible form and deck",async()=>{
 const {renderPlanOfCare}=await import("../src/plan-of-care.mjs");
 const page=await (await worker.fetch(new Request(origin+"/intake"),{})).text();
 assert.doesNotMatch(page,/brought you in/);
 const deck=renderPlanOfCare({version:3,name:"Ana",answers:JSON.stringify({issues:[],goals:["","","Run a 10K",""]})});
 assert.match(deck,/find it together/);assert.match(deck,/Run a 10K/);assert.match(deck,/Does that sound useful to you\?/);assert.doesNotMatch(deck,/feel easier in 90 days/);
});

test("updated question five is recorded without relabeling earlier form answers",async()=>{
 const {db,input,submit}=fixture();
 const old={...input,id:crypto.randomUUID(),version:3,issues:[],goals:["","","","Earlier response"]};
 const updated={...old,id:crypto.randomUUID(),question5:"motivation",goals:["","","","New response"]};
 for(const x of [old,updated])assert.equal((await submit(x)).status,200);
 const html=renderFullIntakes(await readFullIntakes(db,client),{when:()=>"",esc:String});
 assert.ok(html.includes("Why does that matter to you now?</dt><dd>Earlier response"));
 assert.ok(html.includes("Everyone needs a \"why\", what keeps you going when things are tough, and what keeps you going?</dt><dd>New response"));
});
