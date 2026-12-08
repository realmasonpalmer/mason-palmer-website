import {intakeReady,verifyIntakeToken} from "./booking-intake.mjs";
const enc=new TextEncoder(), dec=new TextDecoder();
export const questions=[
 "What brought you in, and why now?",
 "How is your discomfort affecting your daily life or limiting what you can do?",
 "What have you already tried, and what helped?",
 "If your condition improved over the next 90 days, what would you be able to do again?",
 "Why would achieving that outcome matter to you right now?"
];
const validKey=env=>/^[0-9a-f]{64}$/i.test(env.PRACTICE_INTAKE_V2_KEY||"");
export const v2Ready=env=>intakeReady(env)&&env.PRACTICE_INTAKE_V2==="enabled"&&validKey(env);
const bytes=hex=>Uint8Array.from(hex.match(/../g),p=>parseInt(p,16));
const b64=buf=>btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function aes(env){return crypto.subtle.importKey("raw",bytes(env.PRACTICE_INTAKE_V2_KEY),{name:"AES-GCM"},false,["encrypt","decrypt"]);}
const aad=id=>enc.encode("massage-intake-v2:"+id);
export function parseV2(body){
 if(body?.intent!==true||!Array.isArray(body.answers)||body.answers.length!==5||!body.answers.every(x=>typeof x==="string"&&x.length<=1500))return null;
 const answers=body.answers.map(x=>x.trim());
 if(!answers[0])return null;
 const s=body.signature;
 if(s?.type==="typed"&&typeof s.value==="string"&&s.value.trim().length>=2&&s.value.length<=100)return {answers,signature:{type:"typed",value:s.value.trim()}};
 if(s?.type!=="drawn"||!Array.isArray(s.value)||s.value.length<1||s.value.length>60)return null;
 let count=0,moved=false;
 for(const stroke of s.value){
   if(!Array.isArray(stroke)||stroke.length<2||(count+=stroke.length)>1200)return null;
   if(!stroke.every(p=>Array.isArray(p)&&p.length===2&&p.every(v=>Number.isFinite(v)&&v>=0&&v<=1)))return null;
   if(stroke.some(p=>p[0]!==stroke[0][0]||p[1]!==stroke[0][1]))moved=true;
 }
 return moved?{answers,signature:{type:"drawn",value:s.value}}:null;
}
export async function sealV2(env,id,data){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const blob=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(id)},await aes(env),enc.encode(JSON.stringify(data)));
 return b64(iv)+"."+b64(blob);
}
export async function readV2(env,id,sealed){
 if(!validKey(env)||!sealed)return null;
 const [iv,data]=sealed.split(".");
 return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(iv),additionalData:aad(id)},await aes(env),unb64(data))));
}
const eligible="b.id=? AND b.calendar_status='confirmed' AND b.cancelled_at IS NULL AND datetime(b.starts_at)>=datetime('now','-90 minutes') AND EXISTS(SELECT 1 FROM practice_payments p WHERE p.booking_id=b.id)";
export async function handleV2(env,body,agreement,policy){
 if(!v2Ready(env))return {status:404};
 const id=await verifyIntakeToken(env,body?.proof,Date.now(),"intake-v2");
 if(!id)return {status:404};
 const db=env.PRACTICE_DB;
 if(await db.prepare("SELECT 1 AS saved FROM practice_booking_intake_v2 WHERE booking_id=?").bind(id).first())return {status:200,data:{ok:true,saved:true}};
 if(body.action==="context"){
   const row=await db.prepare(`SELECT c.name,b.starts_at FROM practice_bookings b JOIN clients c ON c.id=b.client_id WHERE ${eligible}`).bind(id).first();
   return row?{status:200,data:{name:row.name,start:row.starts_at}}:{status:409};
 }
 const parsed=parseV2(body);
 if(!parsed)return {status:400};
 const row=await db.prepare(`SELECT c.name,b.starts_at FROM practice_bookings b JOIN clients c ON c.id=b.client_id WHERE ${eligible}`).bind(id).first();
 if(!row)return {status:409};
 const sealed=await sealV2(env,id,{...parsed,name:row.name,start:row.starts_at,agreement,policy});
 const result=await db.prepare(`INSERT INTO practice_booking_intake_v2(booking_id,sealed,form_version)
 SELECT b.id,?,2 FROM practice_bookings b WHERE ${eligible} AND b.starts_at=? ON CONFLICT(booking_id) DO NOTHING`).bind(sealed,id,row.starts_at).run();
 if(result.meta?.changes===1||await db.prepare("SELECT 1 AS saved FROM practice_booking_intake_v2 WHERE booking_id=?").bind(id).first())return {status:200,data:{ok:true,saved:true}};
 return {status:409};
}
