// Waitlist for the low back and hip course (/low-back-hips/). A sign-up is stored once per
// email, appears on the B2C lead board, and gets one email with the free guide.
import {insertBookingLead} from "./booking-lead-gate.mjs";
import {greetingName} from "./admin-campaigns.mjs";

export const waitlistPath="/api/waitlist";
export const waitlistSource="course-waitlist";
export const guidePath="/downloads/stand-up-with-more-ease.pdf";
const DAY=86400000;
const EMAIL=/^[^\s@<>,;:"()]+@[^\s@<>,;:"()]+\.[^\s@<>,;:"()]+$/;
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const run=(db,sql,...v)=>db.prepare(sql).bind(...v).run();
const first=(db,sql,...v)=>db.prepare(sql).bind(...v).first();
const table=`CREATE TABLE IF NOT EXISTS practice_course_waitlist(
 email TEXT PRIMARY KEY NOT NULL,first_name TEXT NOT NULL,lead_id TEXT NOT NULL,token TEXT NOT NULL UNIQUE,
 created_ms INTEGER NOT NULL,mailed_ms INTEGER)`;
const optouts="CREATE TABLE IF NOT EXISTS practice_email_optouts(email TEXT PRIMARY KEY NOT NULL,created_ms INTEGER NOT NULL)";

export function parseWaitlist(input){
 const name=typeof input?.first==="string"?input.first.trim().replace(/\s+/g," "):"";
 const email=typeof input?.email==="string"?input.email.trim().toLowerCase():"";
 return name.length<=39&&/\p{L}/u.test(name)&&/^[\p{L}\p{M} .’'\-]+$/u.test(name)&&email.length<=120&&EMAIL.test(email)?{first:name,email}:null;
}
export function guideEmail({first:name,email,token},origin){
 const link=origin+guidePath,off=origin+"/unsubscribe?t="+token,hi=greetingName(name);
 const about="Mason Palmer - Massage & Movement, LLC\n1311 SE Miller St, Portland, OR 97202\nYou’re getting this because you joined the Low Back and Hip Mobility waitlist.";
 const body=["Here’s your free guide, Stand up with more ease. It’s one page with one movement you can practice in any firm chair.",
  "You’re also on the waitlist for Low Back and Hip Mobility, my 4-week online course. It launches January 31. Before then, I’ll email you to set up a free 15-minute call, so we can see if it’s a good fit.",
  "Have a question about your back or hips? Just reply to this email."];
 const p=t=>`<p style="margin:0 0 18px">${esc(t)}</p>`;
 return {to:email,subject:"Your free guide: Stand up with more ease",
  headers:{"List-Unsubscribe":`<${off}>`,"List-Unsubscribe-Post":"List-Unsubscribe=One-Click"},
  text:[`Hi ${hi},`,body[0],"Open the guide: "+link,body[1],body[2],"Mason","--\n"+about+"\nUnsubscribe: "+off].join("\n\n"),
  html:`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#f5f1e9"><div style="max-width:560px;margin:0 auto;padding:32px 22px;font:17px/1.6 -apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#252722">
${p(`Hi ${hi},`)}${p(body[0])}<p style="margin:26px 0"><a href="${esc(link)}" style="display:inline-block;padding:14px 24px;background:#252722;color:#f5f1e9;font-weight:600;text-decoration:none;border-radius:2px">Open the guide</a></p>${p(body[1])}${p(body[2])}${p("Mason")}
<p style="margin:32px 0 0;padding-top:18px;border-top:1px solid #d6cec1;font-size:14px;color:#514e46">${esc(about).replaceAll("\n","<br>")} <a href="${esc(off)}" style="color:#514e46">Unsubscribe</a></p></div></body></html>`};
}
// The reply never says whether an email was already on the list.
export async function joinWaitlist(env,input,{sendMail,reply,origin,now=Date.now()}){
 const db=env.PRACTICE_DB,person=parseWaitlist(input);
 if(!db)return reply({error:"The waitlist isn’t available right now. Please try again later."},503);
 if(!person)return reply({error:"Enter your first name and a valid email."},400);
 // People never see the "company" box, so only bots fill it in.
 if(input.company)return reply({ok:true,emailed:true});
 await run(db,table);await run(db,optouts);
 await run(db,"INSERT INTO practice_course_waitlist(email,first_name,lead_id,token,created_ms) VALUES(?,?,?,?,?) ON CONFLICT(email) DO NOTHING",
  person.email,person.first,crypto.randomUUID(),crypto.randomUUID().replaceAll("-",""),now);
 const row=await first(db,"SELECT * FROM practice_course_waitlist WHERE email=?",person.email);
 // Same lead id every time, so a retry repairs a missing board card and never adds a second one.
 await insertBookingLead(db,{id:row.lead_id,plan:waitlistSource,source:waitlistSource,first:row.first_name,last:"",email:row.email,phone:""});
 if(await first(db,"SELECT 1 AS yes FROM practice_email_optouts WHERE email=?",row.email))return reply({ok:true,emailed:false});
 let emailed=Boolean(row.mailed_ms&&now-row.mailed_ms<DAY);
 if(!emailed)try{
  await sendMail(env,"course-waitlist/"+row.token+"/"+Math.floor(now/DAY),guideEmail({first:row.first_name,email:row.email,token:row.token},origin));
  emailed=true;
  await run(db,"UPDATE practice_course_waitlist SET mailed_ms=? WHERE email=?",now,row.email);
 }catch{console.error("Waitlist guide email failed");}
 return reply({ok:true,emailed});
}
// Lets the shared /unsubscribe page recognize links from the guide email.
export async function waitlistUnsubscriber(db,token){
 if(!await first(db,"SELECT 1 AS yes FROM sqlite_schema WHERE type='table' AND name='practice_course_waitlist'"))return null;
 return first(db,"SELECT email FROM practice_course_waitlist WHERE token=?",token);
}
