import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHmac,generateKeyPairSync} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
const source=readFileSync(new URL("../worker.js",import.meta.url),"utf8").replace(/from "\.\/src\/([^"]+)"/g,(_,f)=>'from "'+new URL("../src/"+f,import.meta.url).href+'"');
const {default:worker,BookingLock}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const origin="https://masonpalmer.co",start="2026-12-28T18:00:00.000Z",id="cs_live_giftbooking";
for(const [when,now,giftCents] of [["during the holiday offer","2026-12-21T19:00:00Z",30000],["after it ends","2026-12-28T19:00:00Z",50000]])
test("booking with a gift card added "+when+" charges the shown price, confirms the visit and issues the full card",async t=>{
 t.mock.timers.enable({apis:["Date"],now:Date.parse(now)});
 const sql=new DatabaseSync(":memory:"),slot=giftCents===30000?start:"2027-01-04T18:00:00.000Z";t.after(()=>sql.close());
 for(const file of ["0001_practice.sql","0004_single_booking_admin.sql","0006_admin_scheduling.sql","0007_confirmation_copy.sql","0009_booking_sms_consent.sql","0025_gift_card_ledger.sql"])
  sql.exec(readFileSync(new URL("../migrations/"+file,import.meta.url),"utf8"));
 const db={prepare:q=>{const bind=(...p)=>({first:async()=>sql.prepare(q).get(...p)||null,all:async()=>({results:sql.prepare(q).all(...p)}),run:async()=>({meta:{changes:sql.prepare(q).run(...p).changes}})});return {...bind(),bind};},
  batch:async qs=>{sql.exec("BEGIN");try{const out=[];for(const q of qs)out.push(await q.run());sql.exec("COMMIT");return out;}catch(e){sql.exec("ROLLBACK");throw e;}}};
 const {privateKey}=generateKeyPairSync("rsa",{modulusLength:2048,privateKeyEncoding:{type:"pkcs8",format:"pem"},publicKeyEncoding:{type:"spki",format:"pem"}});
 const env={STRIPE_SECRET_KEY:"rk_live_fake",STRIPE_BOOKING_MODE:"live",STRIPE_WEBHOOK_SECRET:"whsec_fake",RESEND_API_KEY:"re_fake",PRACTICE_DB:db,PRACTICE_GIFT_PURCHASE:"enabled",
  GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({private_key:privateKey,client_email:"calendar@example.invalid"})};
 env.BOOKING_LOCK={idFromName:()=>1,get:()=>new BookingLock(null,env)};
 let record,session,opened=0;const mail=[];
 t.mock.method(globalThis,"fetch",async(url,input={})=>{
  if(url==="https://oauth2.googleapis.com/token")return Response.json({access_token:"fake"});
  if(url.includes("/events?"))return Response.json({items:[]});
  if(url.endsWith("/freeBusy"))return Response.json({calendars:{[JSON.parse(input.body).items[0].id]:{busy:[]}}});
  if(url.includes("/prices/"))return Response.json({active:true,livemode:true,currency:"usd",unit_amount:25000,type:"one_time"});
  if(url.endsWith("/events")&&input.method==="POST"){record=JSON.parse(input.body);return Response.json(record);}
  if(url.endsWith("/checkout/sessions")&&input.method==="POST"){
   opened++;const raw=Object.fromEntries(input.body);
   assert.equal(raw["line_items[1][price_data][unit_amount]"],String(giftCents));
   const metadata=Object.fromEntries(Object.entries(raw).filter(([k])=>k.startsWith("metadata[")).map(([k,v])=>[k.slice(9,-1),v]));
   session={id,livemode:true,mode:"payment",status:"open",payment_status:"unpaid",amount_total:25000+Number(raw["line_items[1][price_data][unit_amount]"]),currency:"usd",created:Date.now()/1000,metadata,customer_details:{email:"customer@example.invalid"},url:"https://checkout.stripe.com/mock"};
   return Response.json(session);
  }
  if(record?.id&&url.endsWith("/events/"+record.id)){if(input.method==="PATCH")record={...record,...JSON.parse(input.body)};return Response.json(record);}
  if(url==="https://api.resend.com/emails"){mail.push(JSON.parse(input.body));return Response.json({id:"mail"+mail.length});}
  throw Error("Unexpected fetch: "+url);
 });
 const checkout=cents=>worker.fetch(new Request(origin+"/api/booking/checkout",{method:"POST",headers:{"Content-Type":"application/json",Origin:origin},
  body:JSON.stringify({first:"Sample",last:"Customer",email:"customer@example.invalid",phone:"(503) 555-0123",start:slot,plan:"single",giftSku:"500",giftCents:cents})}),env);
 assert.equal((await checkout(giftCents===30000?50000:30000)).status,409);assert.equal(opened,0);
 const res=await checkout(giftCents);assert.equal(res.status,200,await res.clone().text());
 const send=async object=>{const ts=Date.now()/1000,raw=JSON.stringify({livemode:true,type:"checkout.session.completed",data:{object}});
  return worker.fetch(new Request(origin+"/api/stripe/webhook",{method:"POST",body:raw,headers:{"stripe-signature":"t="+ts+",v1="+createHmac("sha256",env.STRIPE_WEBHOOK_SECRET).update(ts+"."+raw).digest("hex")}}),env);};
 const paid={...session,status:"complete",payment_status:"paid",payment_intent:"pi_giftbooking"};
 assert.notEqual((await send({...paid,amount_total:paid.amount_total-1})).status,200);
 assert.equal(record.status,"tentative");
 assert.equal((await send(paid)).status,200);assert.equal((await send(paid)).status,200);
 assert.equal(record.status,"confirmed");
 const card=sql.prepare("SELECT * FROM practice_gift_cards").all();assert.equal(card.length,1);
 assert.deepEqual([card[0].value_cents,card[0].remaining_cents,card[0].booking_cents,card[0].discount_cents],[50000,50000,25000,50000-giftCents]);
 assert.equal(mail.filter(m=>/MP-[0-9A-F]{8}/.test(m.text||"")).length,1);
});
