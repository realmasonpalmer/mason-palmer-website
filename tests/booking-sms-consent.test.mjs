import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {generateKeyPairSync} from "node:crypto";
import {DatabaseSync} from "node:sqlite";

const read=(name)=>readFile(new URL("../"+name,import.meta.url),"utf8");
const source=(await read("worker.js")).replace(/from "\.\/src\/([^"]+)"/g,(_,f)=>'from "'+new URL("../src/"+f,import.meta.url).href+'"');
const {default:worker,BookingLock,recordSingleBooking,heldSmsConsent}=await import("data:text/javascript;base64,"+Buffer.from(source+"\nexport {recordSingleBooking,heldSmsConsent};").toString("base64"));

test("the checkout entry point holds only explicit opt-in with a normalized number", async t=>{
  t.mock.timers.enable({apis:["Date"],now:Date.parse("2026-12-24T20:00:00Z")});
  const {privateKey}=generateKeyPairSync("rsa",{modulusLength:2048,privateKeyEncoding:{type:"pkcs8",format:"pem"},publicKeyEncoding:{type:"spki",format:"pem"}});
  const env={PRACTICE_SMS_OPT_IN:"enabled",PRACTICE_DB:{prepare(){return {bind(){return {first:async()=>{throw Error("no such table: practice_booking_conflict_calendar");},all:async()=>({results:[]})};}};}},STRIPE_BOOKING_MODE:"live",STRIPE_SECRET_KEY:"rk_live_fake",STRIPE_WEBHOOK_SECRET:"whsec_fake",RESEND_API_KEY:"re_fake",GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({private_key:privateKey,client_email:"sample@example.invalid"})};
  env.BOOKING_LOCK={idFromName:()=>1,get:()=>new BookingLock(null,env)};
  const holds=[];
  let sessions=0;
  t.mock.method(globalThis,"fetch",async(url,init={})=>{
    if(url.includes("oauth2.googleapis.com")) return Response.json({access_token:"fake"});
    if(url.includes("/events?")&&url.includes("nextPageToken%2Citems"))return Response.json({items:[]});
    if(url.endsWith("/freeBusy")) {
      const calendar=JSON.parse(init.body).items[0].id;
      return Response.json({calendars:{[calendar]:{busy:[]}}});
    }
    if(url.includes("/prices/")) return Response.json({active:true,livemode:true,currency:"usd",unit_amount:25000,type:"one_time"});
    if(url.endsWith("/events")) return Response.json(JSON.parse(init.body));
    if(url.endsWith("/checkout/sessions")) {
      assert.equal(init.body.has("metadata[smsPhone]"),false);
      return Response.json({id:"cs_live_test"+ ++sessions,url:"https://example.invalid"});
    }
    if(url.includes("/events/")&&init.method==="PATCH") {
      const state=JSON.parse(init.body).extendedProperties.private;
      holds.push(state);
      return Response.json({id:"mock"});
    }
    throw new Error("Unexpected mock route");
  });
  const origin="https://masonpalmer.co";
  const avail=()=>worker.fetch(new Request(origin+"/api/booking/availability"),env).then(r=>r.json());
  assert.equal((await avail()).smsOptInEnabled,true);
  const startDate=new Date(Math.ceil((Date.now()+48*3600000)/3600000)*3600000);
  const clock=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",weekday:"short",hour:"numeric",hourCycle:"h23"});
  let start;
  for(let i=0;i<168;i++){const d=new Date(+startDate+i*3600000); if(/^(Mon|Tue|Wed).*10/.test(clock.format(d))){start=d.toISOString();break;}}
  const checkout=(smsOptIn,phone)=>worker.fetch(new Request(origin+"/api/booking/checkout",{method:"POST",body:JSON.stringify({plan:"single",first:"Sample",last:"Client",email:"sample@example.invalid",start,smsOptIn,phone})}),env);
  assert.equal((await checkout(true,"+44 7911 123456")).status,200);
  assert.equal((await checkout("true","(503) 555-0123")).status,200);
  assert.equal((await checkout(true,"(503) 555-0123")).status,200);
  assert.equal(holds[0].smsPhone,undefined);
  assert.equal(holds[1].smsPhone,undefined);
  assert.equal(holds[2].smsPhone,"+15035550123");
  assert.equal(holds[2].smsVersion,"booking-sms-v2");
  assert.ok(heldSmsConsent(holds[2],Date.now()));
  assert.equal(heldSmsConsent(holds[2],Date.now()-5000),null);
  env.PRACTICE_SMS_OPT_IN="true";
  assert.equal((await avail()).smsOptInEnabled,false);
  assert.equal((await checkout(true,"invalid")).status,400);
  assert.equal((await checkout(false,"+44 7911 123456")).status,200);
  assert.equal(holds[3].smsPhone,undefined);
});

test("empty migration does not backfill; paid ledger writes stable consent once",async()=>{
  const sql=new DatabaseSync(":memory:",{enableForeignKeyConstraints:true});
  for (const migration of ["0001_practice.sql","0004_single_booking_admin.sql","0009_booking_sms_consent.sql","0048_booking_sms_consent_phone_check.sql"]) sql.exec(await read("migrations/"+migration));
  const db={prepare:(statement)=>({bind:(...values)=>()=>sql.prepare(statement).run(...values)}),batch:async(queries)=>{
    sql.exec("BEGIN");
    try {for(const run of queries) run(); sql.exec("COMMIT");} catch(e){sql.exec("ROLLBACK");throw e;}
  }};
  const now=new Date("2026-12-10T10:00:00Z"), event="a".repeat(32);
  const session={id:"cs_live_demo",payment_intent:"pi_demo",amount_total:25000,currency:"usd"};
  const metadata={plan:"single",email:"sample@example.invalid",name:"Sample",start:now.toISOString(),createdAt:+now,event};
  const consent={phone:"+15035550123",version:"booking-sms-v1",at:now.toISOString()};
  const rows=()=>sql.prepare("SELECT * FROM practice_booking_sms_consent").all();
  const older={...metadata,event:"b".repeat(32)};
  await recordSingleBooking(db,{...session,id:"cs_live_older",payment_intent:"pi_older"},older,"confirmed");
  assert.equal(rows().length,0);
  assert.throws(()=>sql.prepare("INSERT INTO practice_booking_sms_consent VALUES (?,?,?,?)").run("missing",consent.phone,consent.version,consent.at),/FOREIGN KEY/);
  await recordSingleBooking(db,session,metadata,"confirmed",consent);
  await recordSingleBooking(db,session,metadata,"confirmed",{...consent,phone:"+15035550124"});
  assert.deepEqual(rows().map(r=>({...r})),[{booking_id:event,phone_e164:consent.phone,disclosure_version:consent.version,consented_at:consent.at}]);
  sql.close();
});

test("the consent table accepts only US numbers with patterns D1 can run",async()=>{
  const sql=new DatabaseSync(":memory:",{enableForeignKeyConstraints:false});
  for(const name of ["0009_booking_sms_consent.sql","0048_booking_sms_consent_phone_check.sql"])sql.exec(await read("migrations/"+name));
  const {sql:schema}=sql.prepare("SELECT sql FROM sqlite_schema WHERE name='practice_booking_sms_consent'").get();
  // D1 fails any statement whose LIKE or GLOB pattern is over 50 bytes; node:sqlite does not.
  for(const [,pattern] of schema.matchAll(/(?:GLOB|LIKE)\s+'([^']*)'/gi))assert.ok(pattern.length<=50,pattern);
  const add=phone=>sql.prepare("INSERT INTO practice_booking_sms_consent VALUES(?,?,?,?)").run(phone,phone,"booking-sms-v2","2026-12-10T10:00:00.000Z");
  add("+15035550123");
  for(const bad of ["+10035550123","+15031550123","+1503555012","+150355501234","+1503555012x","+25035550123","15035550123"])assert.throws(()=>add(bad),/CHECK/,bad);
  sql.close();
});
