import {MASSAGE_CATALOG} from "./massage-catalog.mjs";
const LEGACY_FRIENDS_ID="friends-family-v1", LEGACY_FRIENDS_CENTS=5100;
export const OFFER_ID="friends-family-v2", DISCOUNT_CENTS=MASSAGE_CATALOG.promotions.friendsAndFamily.discountCentsByService.massage_90;
export const SHORT_OFFER_ID="friends-family-short-v1", SHORT_DISCOUNT_CENTS=MASSAGE_CATALOG.promotions.friendsAndFamily.discountCentsByService.massage_60;
export const WELCOME_ID="welcome-ten-v1", WELCOME_CENTS=2500;
const cleanCode=s=>typeof s==="string"&&s.length<=64?s.trim().toUpperCase():"";
export const offerEnabled=env=>Boolean(env.PRACTICE_DB&&cleanCode(env.PRACTICE_FIRST_VISIT_CODE));
export function codeMatches(env,value){
  const code=cleanCode(env.PRACTICE_FIRST_VISIT_CODE), input=cleanCode(value);
  if(!code||code.length!==input.length)return false;
  let mismatch=0;
  for(let i=0;i<code.length;i++)mismatch|=code.charCodeAt(i)^input.charCodeAt(i);
  return mismatch===0;
}
export async function reserveOffer(db, email, event, now, readStripe){
  const existing=await db.prepare("SELECT event_id,stripe_session_id,created_ms FROM practice_first_visit_offer WHERE email=?").bind(email).first();
  if(existing){
    if(existing.stripe_session_id){
      // A paid session consumes the offer even if confirmation has not finished.
      // Never infer expiry from the local clock when a checkout URL was issued.
      const s=await readStripe(existing.stripe_session_id);
      if(s.id!==existing.stripe_session_id||s.status!=="expired"||s.payment_status!=="unpaid")return false;
    }else if(existing.created_ms>now-120000)return false;
    await db.prepare("DELETE FROM practice_first_visit_offer WHERE email=? AND event_id=? AND stripe_session_id IS ?")
      .bind(email,existing.event_id,existing.stripe_session_id).run();
  }
  const result=await db.prepare(`INSERT INTO practice_first_visit_offer(email,event_id,created_ms)
    SELECT ?,?,? WHERE NOT EXISTS (
      SELECT 1 FROM clients c WHERE lower(c.email)=? AND (
        EXISTS(SELECT 1 FROM purchases p WHERE p.client_id=c.id)
        OR EXISTS(SELECT 1 FROM practice_manual_visits v WHERE v.client_id=c.id AND v.state='confirmed' AND v.cancelled_at IS NULL)
      )
    ) ON CONFLICT(email) DO NOTHING`).bind(email,event,now,email).run();
  return result.meta.changes===1;
}
export async function bindOffer(db,event,session){
  if(!/^cs_live_[a-zA-Z0-9]+$/.test(session))throw Error("offer_checkout_missing");
  const result=await db.prepare("UPDATE practice_first_visit_offer SET stripe_session_id=? WHERE event_id=? AND stripe_session_id IS NULL").bind(session,event).run();
  if(result.meta.changes!==1)throw Error("offer_checkout_missing");
}
export async function clearOffer(db,event,session=null){
  await db.prepare("DELETE FROM practice_first_visit_offer WHERE event_id=? AND stripe_session_id IS ?").bind(event,session).run();
}
export function pricedBooking(session, regularCents) {
  const m=session?.metadata;
  if(!m?.booking_offer)return regularCents;
  if(m.plan==="short-single")return regularCents===17500&&m.booking_offer===SHORT_OFFER_ID?regularCents-SHORT_DISCOUNT_CENTS:NaN;
  if(m.plan!=="single"||regularCents!==25000||m.booking_offer===SHORT_OFFER_ID||!knownOffer(m.booking_offer))return NaN;
  return regularCents-(m.booking_offer===WELCOME_ID?WELCOME_CENTS:m.booking_offer===LEGACY_FRIENDS_ID?LEGACY_FRIENDS_CENTS:DISCOUNT_CENTS);
}
export async function validPaidOffer(db,session){
  const m=session.metadata;
  if(!m.booking_offer)return true;
  const r=await db.prepare("SELECT 1 AS valid FROM practice_first_visit_offer WHERE event_id=? AND stripe_session_id=? AND email=?")
    .bind(m.event,session.id,String(m.email||"").trim().toLowerCase()).first();
  return r?.valid===1;
}

export const knownOffer=id=>id===OFFER_ID||id===SHORT_OFFER_ID||id===LEGACY_FRIENDS_ID||id===WELCOME_ID;
export const welcomeReady=env=>Boolean(env.PRACTICE_DB&&env.RESEND_API_KEY&&/^[a-f0-9]{64}$/i.test(env.PRACTICE_INTAKE_SECRET||""));
export const welcomeEmail=value=>typeof value==="string"&&value.trim().length<=120&&/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(value.trim())?value.trim().toLowerCase():"";
const enc=new TextEncoder();
const hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("");
async function welcomeHash(env,purpose,value){
 const key=await crypto.subtle.importKey("raw",enc.encode(env.PRACTICE_INTAKE_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 return hex(await crypto.subtle.sign("HMAC",key,enc.encode("welcome-ten:"+purpose+":"+value)));
}
export async function welcomeMatch(env,value,email=null){
 const code=cleanCode(value);
 if(!welcomeReady(env)||!/^WELCOME-[A-F0-9]{16}$/.test(code))return false;
 const hash=await welcomeHash(env,"stored-code",code);
 const row=await env.PRACTICE_DB.prepare("SELECT email_hash FROM practice_welcome_codes WHERE code_hash=?").bind(hash).first().catch(()=>null);
 return Boolean(row&&(email===null||row.email_hash===await welcomeHash(env,"email",welcomeEmail(email))));
}
export async function requestWelcome(env,email,ip,now,send){
 const db=env.PRACTICE_DB,day=Math.floor(now/86400000),ipHash=await welcomeHash(env,"rate",ip);
 await db.batch([
   db.prepare("CREATE TABLE IF NOT EXISTS practice_welcome_codes(code_hash TEXT PRIMARY KEY,email_hash TEXT NOT NULL UNIQUE,last_day INTEGER NOT NULL)"),
   db.prepare("CREATE TABLE IF NOT EXISTS practice_welcome_rate(actor TEXT PRIMARY KEY,day INTEGER NOT NULL,requests INTEGER NOT NULL)")
 ]);
 const rate=await db.prepare("INSERT INTO practice_welcome_rate(actor,day,requests) VALUES(?,?,1) ON CONFLICT(actor) DO UPDATE SET requests=CASE WHEN day=excluded.day THEN requests+1 ELSE 1 END,day=excluded.day WHERE day<>excluded.day OR requests<6").bind(ipHash,day).run();
 if(rate.meta.changes!==1)return "limited";
 const [emailHash,codeMaterial]=await Promise.all([welcomeHash(env,"email",email),welcomeHash(env,"code",email)]);
 const code="WELCOME-"+codeMaterial.slice(0,16).toUpperCase(), codeHash=await welcomeHash(env,"stored-code",code);
 const claim=await db.prepare("INSERT INTO practice_welcome_codes(code_hash,email_hash,last_day) VALUES(?,?,?) ON CONFLICT(email_hash) DO UPDATE SET last_day=excluded.last_day WHERE last_day<excluded.last_day").bind(codeHash,emailHash,day).run();
 if(claim.meta.changes!==1)return "already";
 try{
   await send("first-massage/"+emailHash+"/"+day,{to:email,subject:"Your 10% off massage code",text:"Use "+code+" at checkout for $25 off your first 90-minute massage ($225 instead of $250). Book with this same email address. The code doesn’t apply to packages or gift cards.\n\nBook your massage: https://masonpalmer.co/book/"});
 }catch(error){
   await db.prepare("UPDATE practice_welcome_codes SET last_day=? WHERE email_hash=? AND last_day=?").bind(day-1,emailHash,day).run().catch(()=>{});
   throw error;
 }
 return "sent";
}
