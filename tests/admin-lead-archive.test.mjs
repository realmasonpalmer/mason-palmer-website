import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {generateKeyPairSync,sign} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import worker from "../worker.js";
import {leadArchiveBoard,leadArchiveScript} from "../src/admin-lead-archive.mjs";

const origin="https://masonpalmer.co", archive="/admin/leads/archived";
const migrations=["0001_practice","0004_single_booking_admin","0013_checkout_leads","0018_public_booking_lead_gate","0021_lead_pipelines","0022_b2b_lead_import","0031_instagram_leads","0032_instagram_warm_leads","0033_checkout_lead_social_urls","0034_business_lead_social_urls","0036_facebook_lead_dm_draft","0044_lead_archive"];
const d1=(sql)=>{
 const stmt=(q,args=[])=>({bind:(...a)=>stmt(q,a),first:async()=>sql.prepare(q).get(...args),all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>({meta:{changes:Number(sql.prepare(q).run(...args).changes)}})});
 return {prepare:q=>stmt(q),batch:async items=>{const out=[];for(const item of items)out.push(await item.run());return out;}};
};
const fixture=(t)=>{
 const sql=new DatabaseSync(":memory:");
 for(const m of migrations)sql.exec(readFileSync(new URL("../migrations/"+m+".sql",import.meta.url),"utf8"));
 const db=d1(sql),issuer="https://archive-test.cloudflareaccess.com",aud="archive-fixture";
 const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
 const pack=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const claim=email=>{const token=pack({alg:"RS256",kid:"archive"})+"."+pack({iss:issuer,aud:[aud],email,exp:Date.now()/1000+100});return token+"."+sign("RSA-SHA256",Buffer.from(token),privateKey).toString("base64url");};
 t.mock.method(globalThis,"fetch",async url=>{
  assert.equal(url,issuer+"/cdn-cgi/access/certs");
  return Response.json({keys:[{...publicKey.export({format:"jwk"}),kid:"archive"}]});
 });
 const jwt=claim("hello@masonpalmer.co"),env={PRACTICE_DB:db,PRACTICE_CHECKOUT_LEADS:"enabled",PRACTICE_BOOKING_LEAD_GATE:"enabled",PRACTICE_LEAD_PIPELINES:"enabled",ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:aud};
 function get(path,auth=jwt){return worker.fetch(new Request(origin+path,{headers:auth?{"Cf-Access-Jwt-Assertion":auth}:{}}),env);}
 function submit(mode,proof,from=origin,auth=jwt){return worker.fetch(new Request(origin+archive,{method:"POST",headers:{"Cf-Access-Jwt-Assertion":auth,Origin:from},body:new URLSearchParams({mode,proof})}),env);}
 function stage(path,proof,stage,auth=jwt){return worker.fetch(new Request(origin+path,{method:"POST",headers:{"Cf-Access-Jwt-Assertion":auth,Origin:origin},body:new URLSearchParams({proof,stage})}),env);}
 function checkout(id,name,email,phone,cta,date="now"){sql.prepare("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone,entry_cta,created_at) VALUES(?,'browse','',?,?,?,?,datetime(?))").run(id,name,email,phone,cta,date);}
 function business(id,name){sql.prepare("INSERT INTO practice_business_leads (id,name,company) VALUES(?,?,'Fixture Studio')").run(id,name);}
 return {sql,db,get,submit,stage,checkout,business,claim};
};
const proofFrom=html=>html.match(/<form[^>]*class="pipe-move lead-archive-form"[^>]*><input type="hidden" name="proof" value="([^"]+)"/)?.[1];
const html=async response=>{const r=await response;assert.equal(r.status,200);return r.text();};

test("a real signed archive hides leads in all five List/Kanban views and restore preserves stage and records",async t=>{
 const {sql,get,submit,checkout,business,claim}=fixture(t);
 business("business-fixture","Studio Test Lead");
 business("already-closed","Historical Closed Lead");
 checkout("consumer-fixture","Checkout Test Lead","customer@example.test","+15035550123","book");
 checkout("facebook-fixture","Facebook Test Lead","fb@example.test","503-555-0124","admin-facebook");
 sql.exec("INSERT INTO practice_lead_pipeline_stages(segment,lead_id,stage,revision) VALUES ('b2b','already-closed','closed',1),('b2b','business-fixture','conversation',1),('b2c','consumer-fixture','checkout',1)");
 sql.exec("INSERT INTO practice_instagram_leads(handle,display_name,stage) VALUES ('archive.test','Instagram Test Lead','dmed')");
 assert.equal((await get(archive,"")).status,403);
 assert.equal((await get(archive,claim("other@example.test"))).status,403);
 assert.match(await html(get(archive)),/No archived leads/);
 const entries=[
  ["/admin/leads?segment=b2b","Studio Test Lead","In conversation"],
  ["/admin/leads?segment=b2c","Checkout Test Lead","Checkout started"],
  ["/admin/leads/facebook","Facebook Test Lead","New"],
  ["/admin/leads/instagram","Instagram Test Lead","Contacted"],
 ];
 for(const [path,name] of entries){
  const board=await html(get(path+"?view=kanban".replace("?",path.includes("?")?"&":"?")));
  assert.ok(board.includes(name));assert.match(board,/data-crm-lead-board/);
  let proof;
  for(const match of board.matchAll(/<article[\s\S]*?<\/article>/g)){
   if(match[0].includes(name)){proof=proofFrom(match[0]);break;}
  }
  assert.ok(proof,"expected exact row's signed Archive form on "+path);
  assert.equal((await submit("archive",proof,"https://other.example.test")).status,403);
  assert.equal((await submit("restore",proof)).status,403);
  const result=await submit("archive",proof);
  assert.equal(result.status,303);assert.match(result.headers.get("Location"),/archived=1$/);
  assert.equal((await submit("archive",proof)).status,303);
 }
 assert.equal(sql.prepare("SELECT count(*) AS n FROM practice_lead_archive").get().n,4);
 // Incoming duplicate changes the board's representative but must not resurrect it.
 checkout("consumer-next","Checkout Duplicate Name","CUSTOMER@example.test","(503) 555-0123","book");
 assert.match(await html(get("/admin/leads")),/Historical Closed Lead/);
 for(const path of ["/admin/leads",...entries.map(([path])=>path)])for(const view of ["list","kanban"]){
  const table=await html(get(path+(path.includes("?")?"&":"?")+"view="+view));
  for(const [,name] of entries)assert.ok(!table.includes(name),name+" leaked into "+path);
  assert.doesNotMatch(table,/Checkout Duplicate Name/);
 }
 const saved=await html(get(archive));
 for(const [,name,label] of entries){assert.ok(saved.includes(name));assert.ok(saved.includes(label));}
 assert.doesNotMatch(saved,/Historical Closed Lead/);
 const proof=proofFrom(saved.match(/<tr><th scope="row">Checkout Test Lead[\s\S]*?<\/tr>/)[0]);
 assert.equal((await submit("restore",proof)).status,303);
 assert.match(await html(get("/admin/leads?segment=b2c&view=kanban")),/Checkout (Test Lead|Duplicate Name)/);
 assert.doesNotMatch(await html(get(archive)),/Checkout Test Lead/);
 assert.equal(sql.prepare("SELECT stage FROM practice_lead_pipeline_stages WHERE lead_id='consumer-fixture'").get().stage,"checkout");
 assert.equal(sql.prepare("SELECT stage FROM practice_instagram_leads WHERE handle='archive.test'").get().stage,"dmed");
 assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM practice_checkout_leads").get().n,3);
 assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM practice_business_leads").get().n,2);
});

test("an older archived checkout remains discoverable, and paid rows cannot be hidden",async t=>{
 const {sql,db,get,submit,checkout}=fixture(t);
 checkout("old-test","Older hidden lead","old@example.test","5035550110","book");
 const board=await html(get("/admin/leads?segment=b2c&view=kanban"));
 const proof=proofFrom(board);
 assert.ok(proof);assert.equal((await submit("archive",proof)).status,303);
 sql.prepare("UPDATE practice_checkout_leads SET created_at=datetime('now','-60 days') WHERE id='old-test'").run();
 assert.match(await html(get(archive)),/Older hidden lead/);
 const rows=[{id:"new-paid",name:"Paid row",email:"old@example.test",phone:"+15035550110",stage:"paid"}];
 const checked=await leadArchiveBoard(new Request(origin),db,rows,r=>({...r,kind:"b2c"}));
 assert.equal(checked.rows.length,1);assert.equal(checked.rows[0].archiveMarkup,undefined);
});

test("Archive gets a current proof after Access renews, including Kanban templates, and never submits a different lead",async t=>{
 const {sql,get,submit,business,claim}=fixture(t);
 business("old-open", "Lead with an old form");
 business("leave-untouched", "Leave this lead alone");
 const route="/admin/leads?segment=b2b&view=kanban";
 const old=await html(get(route));
 const card=old.match(/<article[^>]*>[\s\S]*?<\/article>/g).find(s=>s.includes("Lead with an old form"));
 const oldProof=proofFrom(card),ref=card.match(/data-archive-ref="([^"]+)"/)[1];
 const renewed=claim("hello@masonpalmer.co");
 assert.equal((await submit("archive",oldProof,origin,renewed)).status,403);

 async function click(nextRef){
  const button={disabled:false},proof={value:oldProof},note={textContent:"",setAttribute(){}};
  let handler,posted=[];
  const form={dataset:{archiveRef:ref},querySelector:s=>s.startsWith("button")?button:proof,after(n){assert.equal(n,note);}};
  runInNewContext(leadArchiveScript,{
   document:{addEventListener:(type,fn)=>{assert.equal(type,"submit");handler=fn;},createElement:()=>note},
   location:{pathname:"/admin/leads",search:"?segment=b2b&view=kanban"},
   fetch:(path,opts)=>{assert.equal(path,route);assert.equal(opts.cache,"no-store");return get(path,renewed);},
   DOMParser:class{parseFromString(markup){return {querySelector:()=>null,querySelectorAll:s=>{
    assert.equal(s,"template[data-kanban-content]");
    return markup.match(/<article[^>]*>[\s\S]*?<\/article>/g).map(row=>({content:{querySelector:selector=>row.includes('data-archive-ref="'+nextRef+'"')&&selector.includes(nextRef)?{value:proofFrom(row)}:null}}));
   }};}},
   HTMLFormElement:class{submit(){posted.push(submit("archive",this.querySelector('input[name="proof"]').value,origin,renewed));}}
  });
  let prevented=false;
  const event={target:form,preventDefault:()=>{prevented=true;}};
  await Promise.all([handler(event),handler(event)]);
  assert.equal(prevented,true);
  return {posted,note,button};
 }
 const unavailable=await click("archive-"+"0".repeat(64));
 assert.equal(unavailable.posted.length,0);assert.match(unavailable.note.textContent,/may have changed/);
 assert.equal(unavailable.button.disabled,false);
 const actual=await click(ref);
 assert.equal(actual.posted.length,1);assert.equal((await actual.posted[0]).status,303);
 assert.match(await html(get(archive)),/Lead with an old form/);
 assert.doesNotMatch(await html(get(archive)),/Leave this lead alone/);
 assert.equal(sql.prepare("SELECT count(*) n FROM practice_business_leads").get().n,2);
});

test("a drag can move a lead after sign-in refresh without replacing an intervening stage change",async t=>{
 const {sql,get,stage,business,claim}=fixture(t);
 const id="5e57841aa79d427b8e924690728cd7eb",route="/admin/leads?segment=b2b&view=kanban";
 business(id,"Drag fixture");
 const moveFrom=html=>html.match(/data-lead-move-ref="([^"]+)"[^>]*><input type="hidden" name="proof" value="([^"]+)"/)?.slice(1);
 const [ref,oldProof]=moveFrom(await html(get(route)));
 const renewed=claim("hello@masonpalmer.co");
 assert.equal((await stage(route,oldProof,"contacted",renewed)).status,403);
 const outcome=[];
 async function click(){
  let handler;
  const note={textContent:"",setAttribute(){}}, proof={value:oldProof};
  const form={dataset:{leadMoveRef:ref},querySelector:s=>s.startsWith("input")?proof:null,after(){}};
  runInNewContext(leadArchiveScript,{
   document:{addEventListener:(type,fn)=>{handler=fn;},createElement:()=>note},
   location:{pathname:"/admin/leads",search:"?segment=b2b&view=kanban"},fetch:path=>get(path,renewed),
   DOMParser:class{parseFromString(s){
    const [current,challenge]=moveFrom(s);
    return {querySelector:()=>null,querySelectorAll:()=>[{content:{querySelector:selector=>selector.includes('data-lead-move-ref="'+current+'"')?{value:challenge}:null}}]};
   }},
   HTMLFormElement:class{submit(){outcome.push(stage(route,proof.value,"contacted",renewed));}}
  });
  await handler({target:form,preventDefault(){}});
  return note.textContent;
 }
 assert.equal(await click(),"");
 assert.equal((await outcome[0]).status,303);
 assert.deepEqual({...sql.prepare("SELECT stage,revision FROM practice_lead_pipeline_stages WHERE lead_id=?").get(id)},{stage:"contacted",revision:1});
 assert.match(await click(),/lead may have changed/i);
 assert.equal(outcome.length,1);
 assert.match(await html(get(route)),/Drag fixture/);
 assert.doesNotMatch(await html(get(archive)),/Drag fixture/);
});

test("B2C Kanban projects genuine inbound replies into one Engaged card, with manual moves and protected lanes intact", async t=>{
 const {sql,db,get,stage,checkout}=fixture(t);
 const {ensureCommunicationSchema}=await import("../src/admin-communications.mjs");
 const {clientPhoneTable}=await import("../src/admin-client-phone.mjs");
 await ensureCommunicationSchema(db);
 sql.exec(clientPhoneTable);
 const reply="a".repeat(32), duplicate="b".repeat(32), sent="c".repeat(32), stop="d".repeat(32), closed="e".repeat(32), paid="f".repeat(32), check="1".repeat(32), clientLead="2".repeat(32), noReply="3".repeat(32), facebook="4".repeat(32), optedOut="5".repeat(32);
 const entry=(id,name,phone,cta="book",email=name.toLowerCase().replaceAll(" ","")+"@example.test")=>checkout(id,name,email,phone,cta);
 entry(reply,"One Respondent","5035550110");entry(duplicate,"Duplicate Respondent","+15035550110","book","onerespondent@example.test");
 entry(sent,"Only Sent","+15035550111");entry(stop,"Only Stop","+15035550112");entry(closed,"Closed Reply","+15035550113");
 entry(paid,"Paid Reply","+15035550114");entry(check,"Checkout Reply","+15035550115");
 entry(clientLead,"Imported Reply","+15035550116");entry(noReply,"Imported Silent","+15035550117");entry(facebook,"Facebook Reply","+15035550118","admin-facebook");
 entry(optedOut,"Revoked Reply","+15035550119");
 const mark=sql.prepare("INSERT INTO practice_lead_pipeline_stages(segment,lead_id,stage,revision,updated_at) VALUES('b2c',?,?,1,'2020-01-01 00:00:00')");
 for(const id of [reply,sent,stop,closed,paid,check,clientLead,facebook,optedOut])mark.run(id,id===closed?"closed":id===check?"checkout":"contacted");
 sql.prepare("UPDATE practice_checkout_leads SET stripe_session_id=? WHERE id=?").run("cs_fixture",paid);
 sql.exec("INSERT INTO clients(id,email,name) VALUES('paid-client','paidreply@example.test','Paid Reply');INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES('purchase','paid-client','cs_fixture','single',1);INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES('booking','paid-client','purchase','2030-01-02','confirmed');INSERT INTO practice_payments(stripe_intent_id,booking_id,amount_cents,currency,paid_at) VALUES('pi','booking',25000,'usd','2030-01-01');");
 for(const [id,email,phone] of [["imported-a","importedreply@example.test","+15035550116"],["imported-b","importedsilent@example.test","+15035550117"]]){
  sql.prepare("INSERT INTO clients(id,email,name) VALUES(?,?,?)").run(id,email,id);
  sql.prepare("INSERT INTO practice_client_phones(client_id,phone,revision) VALUES(?,?,1)").run(id,phone);
  sql.prepare("INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES(?,?,?,'legacy-90',1)").run("legacy-90:"+id,id,"legacy-import:legacy-90:"+id);
 }
 const received=Date.now()-4000, comm=sql.prepare("INSERT INTO practice_communications(id,kind,contact_id,channel,destination,body,status,created_at) VALUES(?,?,?,?,?,?,?,?)");
 const msg=(id,contact,kind="b2c",channel="sms",body="Yes, I can come in.",status="received")=>comm.run(id,kind,contact,channel,"",body,status,received);
 msg("inbound-reply",duplicate);msg("gmail-reply","imported-a","client","email");
 msg("outbound-delivery",sent,"b2c","sms","Checking in","delivered");
 msg("auto-booking-confirm",sent,"b2c","email","Automatic reminder","received");msg("inbound-stop",stop,"b2c","sms","STOP");
 for(const id of [closed,paid,check,facebook,optedOut])msg("inbound-"+id,id);
 sql.exec("INSERT INTO practice_contact_sms_consent(phone,evidence,consented_at,revoked_at) VALUES('+15035550119','Twilio opt-out',0,1000)");
 const path="/admin/leads?segment=b2c&view=kanban";
 const board=await html(get(path));
 assert.match(board,/aria-label="Contacted"[\s\S]*?aria-label="Engaged"[\s\S]*?aria-label="Checkout started"/);
 const lane=(page,name)=>page.match(new RegExp('<section class="pipe-lane" aria-label="'+name+'"[^>]*>[\\s\\S]*?</section>'))?.[0]||"";
 const engaged=lane(board,"Engaged");
 assert.match(engaged,/Respondent/);assert.match(engaged,/Imported Reply/);
 assert.equal((engaged.match(/data-lead-card/g)||[]).length,2);
 assert.match(engaged,/Review conversation/);assert.doesNotMatch(engaged,/free 30 minute massage/);
 for(const name of ["Only Sent","Only Stop","Closed Reply","Paid Reply","Checkout Reply","Imported Silent","Facebook Reply","Revoked Reply"])assert.doesNotMatch(engaged,new RegExp(name));
 assert.match(lane(board,"Paid"),/Paid Reply/);assert.match(lane(board,"Checkout started"),/Checkout Reply/);assert.match(lane(board,"Not moving forward"),/Closed Reply/);
 assert.equal(sql.prepare("SELECT stage FROM practice_lead_pipeline_stages WHERE lead_id=?").get(reply).stage,"contacted");
 assert.equal(sql.prepare("SELECT SUM(amount_cents) AS cents FROM practice_payments").get().cents,25000);
 const list=await html(get("/admin/leads?segment=b2c&view=list"));
 assert.match(list,/Review conversation/); // Same derived stage and filter in both views.
 assert.match(await html(get("/admin/leads/facebook?view=kanban")),/Facebook Reply/);
 assert.doesNotMatch(lane(await html(get("/admin/leads/facebook?view=kanban")),"Engaged"),/Facebook Reply/);
 const card=engaged.match(/<article[^>]*>[\s\S]*?<\/article>/g).find(v=>v.includes("Respondent"));
 const proof=card.match(/name="proof" value="([^"]+)"/)[1];
 assert.equal((await stage(path,proof,"contacted")).status,303);
 assert.doesNotMatch(lane(await html(get(path)),"Engaged"),/Respondent/);
 assert.match(lane(await html(get(path)),"Contacted"),/Respondent/);
});
