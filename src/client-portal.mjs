import {claimRecovery,packageRecoveryKey,legacyRecoveryPackages,eligiblePackage,selfPackageProof,pacificDate} from "./package-self-booking.mjs";
import {serviceMinutes} from "./short-booking.mjs";

export const portalPath="/api/client-portal";
const COOKIE="__Host-mp_client";
const TOKEN=/^[a-f0-9]{64}$/;
const LOGIN_MS=15*60*1000,SESSION_MS=30*86400000;
const encode=new TextEncoder();
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");
const token=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const hash=async t=>hex(await crypto.subtle.digest("SHA-256",encode.encode(t)));
const first=(db,q,...a)=>db.prepare(q).bind(...a).first();
const reply=(body,status=200,cookie)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store",...(cookie?{"Set-Cookie":cookie}:{})}});
const sessionCookie=t=>COOKIE+"="+t+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age="+SESSION_MS/1000;
const clearCookie=COOKIE+"=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0";
const schema=[
 `CREATE TABLE IF NOT EXISTS practice_client_portal_links (
 token_hash TEXT PRIMARY KEY,client_id TEXT NOT NULL REFERENCES clients(id),expires_ms INTEGER NOT NULL,session_hash TEXT UNIQUE)`,
 `CREATE TABLE IF NOT EXISTS practice_client_portal_sessions (
 token_hash TEXT PRIMARY KEY,client_id TEXT NOT NULL REFERENCES clients(id),expires_ms INTEGER NOT NULL)`
];
async function ensure(db){for(const sql of schema)await db.prepare(sql).run();}
const cookieToken=req=>{
 const found=(req.headers.get("Cookie")||"").split(";").map(s=>s.trim()).filter(s=>s.startsWith(COOKIE+"="));
 const t=found.length===1?found[0].slice(COOKIE.length+1):null;
 return TOKEN.test(t||"")?t:null;
};
async function clientSession(db,req,now){
 const t=cookieToken(req);if(!t)return null;
 return first(db,`SELECT c.id,c.name,c.email FROM practice_client_portal_sessions s JOIN clients c ON c.id=s.client_id
 WHERE s.token_hash=? AND s.expires_ms>?`,await hash(t),now);
}
async function sendSignIn(db,env,email,now,origin,sendMail){
 if(!await claimRecovery(db,"portal-global",now,60000,20))return;
 const key=await packageRecoveryKey(env,email);
 if(!await claimRecovery(db,"portal:"+key,now,5*60000,2))return;
 const c=await first(db,"SELECT id,email FROM clients WHERE email=?",email);
 if(!c)return;
 // Opaque, one-use email token; the raw value is never stored in the database.
 const raw=token(),digest=await hash(raw);
 await db.batch([
  db.prepare("DELETE FROM practice_client_portal_links WHERE expires_ms<=?").bind(now),
  db.prepare("DELETE FROM practice_client_portal_sessions WHERE expires_ms<=?").bind(now),
  db.prepare("INSERT INTO practice_client_portal_links(token_hash,client_id,expires_ms) VALUES(?,?,?)").bind(digest,c.id,now+LOGIN_MS)
 ]);
 await sendMail(env,"portal-login/"+digest,{to:c.email,subject:"Your Mason Palmer client portal",
 text:"Sign in to your client portal to see your package credits and book your next massage. This one-time link expires in 15 minutes.\n\n"+origin+"/book/package/#login="+raw});
}
async function verifyLogin(db,raw,now){
 if(!TOKEN.test(raw||""))return null;
 const digest=await hash(raw), session=token(),sessionDigest=await hash(session);
 await db.batch([
  db.prepare("UPDATE practice_client_portal_links SET session_hash=? WHERE token_hash=? AND expires_ms>? AND session_hash IS NULL").bind(sessionDigest,digest,now),
  db.prepare(`INSERT INTO practice_client_portal_sessions(token_hash,client_id,expires_ms)
    SELECT ?,client_id,? FROM practice_client_portal_links WHERE token_hash=? AND session_hash=?`).bind(sessionDigest,now+SESSION_MS,digest,sessionDigest)
 ]);
 return await first(db,"SELECT client_id FROM practice_client_portal_sessions WHERE token_hash=?",sessionDigest)?session:null;
}
async function clientPackages(db,c,now){
 const {results=[]}=await db.prepare(`SELECT q.booking_id,q.sessions,q.remaining,q.expires_on,q.plan
 FROM practice_self_book_packages q WHERE q.client_id=? AND q.remaining>0 AND q.expires_on>? ORDER BY q.expires_on LIMIT 24`).bind(c.id,pacificDate(now)).all();
 const legacy=await legacyRecoveryPackages(db,c.email);
 return [...results,...legacy.map(r=>({...r,plan:"legacy-90",expires_on:null}))].map(p=>({
   id:p.booking_id,remaining:Number(p.remaining),minutes:serviceMinutes(p.plan),expires:p.expires_on||null
 }));
}
export async function clientPortal(req,env,u,ctx,{origin,parse,ready,sendMail,packageRequest}){
 if(!ready||u.origin!==origin||req.method!=="POST")return reply({error:"Client portal unavailable."},404);
 const data=await parse(req,u);
 if(!data)return reply({error:"Invalid request."},400);
 const db=env.PRACTICE_DB,now=Date.now();
 try{
  await ensure(db);
  if(data.action==="request"){
   const email=typeof data.email==="string"?data.email.trim().toLowerCase():"";
   if(!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)||email.length>120)return reply({error:"Enter a valid email address."},400);
   if(ctx?.waitUntil)ctx.waitUntil(sendSignIn(db,env,email,now,origin,sendMail).catch(()=>{}));
   return reply({ok:true});
  }
  if(data.action==="verify"){
   const t=await verifyLogin(db,data.token,now);
   return t?reply({ok:true},200,sessionCookie(t)):reply({error:"This sign-in link is expired or was already used. Request a new link."},401);
  }
  if(data.action==="logout"){
   const t=cookieToken(req);
   if(t)await db.prepare("DELETE FROM practice_client_portal_sessions WHERE token_hash=?").bind(await hash(t)).run();
   return reply({ok:true},200,clearCookie);
  }
  const c=await clientSession(db,req,now);
  if(!c)return reply({error:"Sign in to your account."},401,clearCookie);
  if(data.action==="account")return reply({firstName:String(c.name||"").trim().split(/\s+/)[0],packages:await clientPackages(db,c,now)});
  if(!["view","book"].includes(data.action)||typeof data.packageId!=="string"||! /^(?:l)?[a-f0-9]{32}$/.test(data.packageId))return reply({error:"Choose a package."},400);
  const pkg=await eligiblePackage(db,data.packageId);
  if(!pkg||pkg.client_id!==c.id)return reply({error:"Package not available."},404);
  const proof=await selfPackageProof(env,data.packageId,now);
  if(!proof)return reply({error:"Package not available."},404);
  // The account cookie is verified here; the server alone produces a package proof
  // and reuses the existing transactional booking/credit safeguards.
  const clean=new Request(origin+"/api/booking/package",{method:"POST",headers:{"Content-Type":"application/json",Origin:origin},
   body:JSON.stringify({action:data.action,proof,...(data.action==="book"?{slot:data.slot,operation:data.operation}:{})})});
  if(data.action==="view")return packageRequest(clean,env,new URL(clean.url));
  return env.BOOKING_LOCK.get(env.BOOKING_LOCK.idFromName("massage-calendar")).fetch(clean);
 }catch{return reply({error:"We couldn’t check your account right now. Try again."},503);}
}
