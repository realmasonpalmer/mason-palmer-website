// The real worker over SQLite with an in-memory Stripe. No network, no real cards.
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {generateKeyPairSync,createPublicKey,createHmac,sign} from "node:crypto";
import worker,{BookingLock} from "../../worker.js";
export const origin="https://masonpalmer.co",issuer="https://plan-fixture.cloudflareaccess.com";
export const visits={long:"a".repeat(32),free:"b".repeat(32),online:"c".repeat(32)};
const prices={price_1Ukcss1iTSsvutijPA2vxEHN:50000,price_1Ukcxe1iTSsvutijSXRNfvpI:100000,price_1UkriM1iTSsvutijNubs2oor:35000};
export function planFixture({now=Date.now(),cards=1}={}){
 const sql=new DatabaseSync(":memory:"),iso=t=>new Date(t).toISOString();
 for(const f of ["0001_practice","0004_single_booking_admin","0005_admin_refunds","0006_admin_scheduling","0014_fixed_installments","0015_admin_quick_booking","0016_admin_manual_changes","0023_six_month_package_expiry","0024_package_self_booking","0025_gift_card_ledger","0026_comped_admin_visits","0027_admin_visit_phone"])
  sql.exec(readFileSync(new URL("../../migrations/"+f+".sql",import.meta.url),"utf8"));
 sql.exec("INSERT INTO clients(id,name,email) VALUES('buyer','Jordan Fixture','fixture@example.invalid')");
 const visit=sql.prepare("INSERT INTO practice_manual_visits(id,client_id,starts_at,created_at,booked_at,state,duration_minutes) VALUES(?,'buyer',?,?,?,'confirmed',?)");
 visit.run(visits.long,iso(now-90*60000),iso(now-9e8),iso(now-9e8),90);visit.run(visits.free,iso(now-4*3600000),iso(now-9e8),iso(now-9e8),30);
 sql.prepare("INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES('first','buyer','cs_live_first','single',1)").run();
 sql.prepare("INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES(?,'buyer','first',?,'confirmed')").run(visits.online,iso(now-26*3600000));
 sql.prepare("INSERT INTO practice_payments(stripe_intent_id,booking_id,amount_cents,currency,paid_at) VALUES('pi_first',?,25000,'usd',?)").run(visits.online,iso(now-9e8));
 const bind=q=>(...a)=>({first:async()=>sql.prepare(q).get(...a)??null,all:async()=>({results:sql.prepare(q).all(...a)}),
  sync(){const s=sql.prepare(q);return s.columns().length?{results:s.all(...a),meta:{changes:0}}:{meta:s.run(...a)};},async run(){return this.sync();}});
 const db={prepare(q){return {bind:bind(q),...bind(q)()};},async batch(ops){sql.exec("BEGIN");try{const r=ops.map(o=>o.sync());sql.exec("COMMIT");return r;}catch(e){sql.exec("ROLLBACK");throw e;}}};
 const {privateKey}=generateKeyPairSync("rsa",{modulusLength:2048}),jwk={...createPublicKey(privateKey).export({format:"jwk"}),kid:"fixture"};
 const jwt=()=>{const d=[{alg:"RS256",kid:"fixture"},{iss:issuer,aud:["fixture"],email:"hello@masonpalmer.co",exp:Date.now()/1000+600}].map(x=>Buffer.from(JSON.stringify(x)).toString("base64url")).join(".");return d+"."+sign("RSA-SHA256",Buffer.from(d),privateKey).toString("base64url");};
 const env={PRACTICE_DB:db,ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:"fixture",PRACTICE_ADMIN_ACTIONS:"enabled",PRACTICE_QUICK_BOOKING:"enabled",PRACTICE_QUICK_CHANGES:"enabled",
  STRIPE_BOOKING_MODE:"live",STRIPE_SECRET_KEY:"sk_live_fixture",STRIPE_WEBHOOK_SECRET:"whsec_fixture",RESEND_API_KEY:"re_fixture"};
 const lock=new BookingLock(null,env);env.BOOKING_LOCK={idFromName:()=>1,get:()=>lock};
 const world={sql,db,env,now,mode:"ok",charges:[],intents:new Map(),sessions:new Map(),schedules:[],scheduleOk:true,mail:[],calls:[],visits,
  cards:[["pm_visa","visa","4242"],["pm_mc","mastercard","4444"]].slice(0,cards).map(([id,brand,last4],i)=>({id,livemode:true,customer:"cus_fixture",created:100-i,card:{brand,last4,fingerprint:id,exp_month:12,exp_year:2099}}))};
 const meta=raw=>Object.fromEntries(Object.entries(raw).filter(([k])=>k.startsWith("metadata[")).map(([k,v])=>[k.slice(9,-1),v]));
 const stamp=()=>Math.floor(Date.now()/1000);
 world.fetch=async(url,opts={})=>{
  url=String(url);
  if(url===issuer+"/cdn-cgi/access/certs")return Response.json({keys:[jwk]});
  if(url==="https://api.resend.com/emails"){world.mail.push(JSON.parse(opts.body));return Response.json({id:"mail"+world.mail.length});}
  if(!url.startsWith("https://api.stripe.com/v1/"))throw Error("Unexpected call "+url);
  const path=url.slice(26),raw=opts.body?Object.fromEntries(new URLSearchParams(opts.body)):{},key=opts.headers?.["Idempotency-Key"];
  world.calls.push([opts.method,path,raw,key]);
  if(path==="checkout/sessions/cs_live_first")return Response.json({id:"cs_live_first",livemode:true,status:"complete",payment_status:"paid",customer:"cus_fixture",customer_details:{email:"fixture@example.invalid"}});
  if(path.startsWith("payment_methods?"))return Response.json({data:new URLSearchParams(path.split("?")[1]).get("customer")==="cus_fixture"?world.cards:[]});
  if(path.startsWith("prices/"))return Response.json({id:path.slice(7),active:true,livemode:true,currency:"usd",type:"recurring",recurring:{interval:"month",interval_count:1},unit_amount:world.priceCents??prices[path.slice(7)]});
  if(path==="payment_intents"&&opts.method==="POST"){
   if(world.mode==="declined")return Response.json({error:{code:"card_declined"}},{status:402});
   if(world.mode==="lost")throw Error("network");
   const p={id:"pi_plan"+(world.intents.size+1),livemode:true,currency:"usd",amount:+raw.amount,amount_received:+raw.amount,status:"succeeded",customer:raw.customer,payment_method:raw.payment_method,metadata:meta(raw),created:stamp(),latest_charge:{paid:true,refunded:false,disputed:false,amount_refunded:0}};
   if(world.mode==="challenge"){p.status="requires_action";p.amount_received=0;}
   world.intents.set(p.id,p);world.charges.push(raw);
   if(world.mode==="charged-but-lost")throw Error("network");
   return Response.json(p);
  }
  if(path.startsWith("payment_intents?"))return Response.json({data:[...world.intents.values()]});
  const cancel=/^payment_intents\/(\w+)\/cancel$/.exec(path);if(cancel){const p=world.intents.get(cancel[1]);p.status="canceled";return Response.json(p);}
  if(path.startsWith("payment_intents/")){const p=world.intents.get(path.slice(16).split("?")[0]);if(p)return Response.json(p);}
  if(path==="subscription_schedules"){
   if(!world.scheduleOk)return Response.json({error:{}},{status:500});
   const start=+raw.start_date,d=new Date(start*1000),day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+2);
   d.setUTCDate(Math.min(day,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));
   world.schedules.push(raw);
   return Response.json({id:"sub_sched_"+world.schedules.length,livemode:true,end_behavior:raw.end_behavior,customer:raw.customer,metadata:meta(raw),
    default_settings:{default_payment_method:raw["default_settings[default_payment_method]"],collection_method:"charge_automatically"},
    phases:[{start_date:start,end_date:Math.floor(d/1000),items:[{price:raw["phases[0][items][0][price]"],quantity:1}],proration_behavior:"none"}]});
  }
  if(path==="checkout/sessions"){
   const id="cs_live_plan"+(world.sessions.size+1),amount=+raw["line_items[0][price_data][unit_amount]"];
   const s={id,raw,mode:"payment",livemode:true,currency:"usd",amount_total:amount,status:"open",payment_status:"unpaid",metadata:meta(raw),url:"https://checkout.stripe.com/c/pay/"+id,customer:raw.customer||null,created:stamp()};
   world.sessions.set(id,s);return Response.json(s);
  }
  const s=world.sessions.get(path.split("/")[2]);
  if(s){if(path.endsWith("/expire"))s.status="expired";return Response.json(s);}
  throw Error("Unexpected Stripe call "+path);
 };
 world.payLink=id=>{
  const s=world.sessions.get(id),p={id:"pi_link"+id.at(-1),livemode:true,currency:"usd",amount:s.amount_total,amount_received:s.amount_total,status:"succeeded",customer:s.customer||"cus_new",payment_method:"pm_new",created:stamp(),metadata:{}};
  world.intents.set(p.id,p);Object.assign(s,{status:"complete",payment_status:"paid",customer:p.customer,payment_intent:p.id});return s;
 };
 world.request=(path,o={})=>worker.fetch(new Request(origin+path,{...o,headers:{"Cf-Access-Jwt-Assertion":world.token??=jwt(),...o.headers}}),env);
 world.panel=async id=>(await world.request("/admin/clients/buyer?appointment="+id+"&panel=client",{headers:{"Sec-Fetch-Dest":"iframe","Sec-Fetch-Site":"same-origin"}})).text();
 world.lookup=async id=>(await world.request("/admin/api/plan-checkout?client=buyer&visit="+id)).json();
 world.post=async fields=>{const r=await world.request("/admin/actions/plan-checkout",{method:"POST",headers:{Origin:origin},body:new URLSearchParams(fields)});return {status:r.status,...await r.json()};};
 world.buy=async(id,plan,cents,extra={})=>{const l=await world.lookup(id);return world.post({proof:l.proof,plan,cents:String(cents),cover:"yes",pay:"card",card:l.cards[0]?.id||"",...extra});};
 world.resume=async(id,what="check")=>world.post({proof:(await world.lookup(id)).proof,do:what});
 world.webhook=(type,object)=>{const ts=String(Math.floor(Date.now()/1000)),body=JSON.stringify({type,livemode:true,created:+ts,data:{object}});
  return worker.fetch(new Request(origin+"/api/stripe/webhook",{method:"POST",body,headers:{"Stripe-Signature":"t="+ts+",v1="+createHmac("sha256","whsec_fixture").update(ts+"."+body).digest("hex")}}),env);};
 return world;
}
