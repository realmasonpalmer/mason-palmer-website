export {feedbackFollowupInternal,feedbackFollowupEnabled} from "./visit-feedback-followup.mjs";
import {feedbackFollowupEnabled,runFeedbackFollowup} from "./visit-feedback-followup.mjs";
import {appointmentMessageCandidates} from "./appointment-reminders.mjs";
import {ensureCommunicationSchema,loadContact,sendPracticeSms} from "./admin-communications.mjs";
import {bookingTextReady} from "./appointment-confirmation-sms.mjs";
const first=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const run=(db,sql,...args)=>db.prepare(sql).bind(...args).run();

export async function dispatchVisitFeedback(env,at,{sendMail,calendar,origin}){
 if(!feedbackFollowupEnabled(env))return;
 const db=env.PRACTICE_DB;
 await ensureCommunicationSchema(db);
 await run(db,`CREATE TABLE IF NOT EXISTS practice_visit_feedback_claims(
  message_key TEXT PRIMARY KEY, created_at INTEGER NOT NULL)`);
 await run(db,`CREATE TABLE IF NOT EXISTS practice_visit_feedback_opt_outs(
  email TEXT PRIMARY KEY, created_at INTEGER NOT NULL)`);
 const smsPhone=async visit=>{
  if(!bookingTextReady(env))return null;
  const phone=(await loadContact(db,"client",visit.client_id))?.phone;
  if(!phone)return null;
  // Appointment reminders alone are not permission for feedback requests.
  const consent=await first(db,`SELECT 1 AS ok FROM practice_contact_sms_consent
   WHERE phone=? AND consented_at>0 AND revoked_at IS NULL AND lower(evidence) LIKE '%post-visit feedback sms%'`,phone);
  return consent?.ok?phone:null;
 };
 const canEmail=async visit=>!!sendMail&&!await first(db,`SELECT 1 FROM practice_visit_feedback_opt_outs WHERE email=?`,visit.email.toLowerCase());
 return runFeedbackFollowup({at,now:Date.now(),enabledSince:Date.parse(env.PRACTICE_VISIT_FEEDBACK_SINCE),
  list:(from,to)=>appointmentMessageCandidates(db,from,to),calendar,canEmail,smsPhone,
  deliver:async(visit,msg)=>{
   if(msg.channel==="sms" ? await smsPhone(visit)!==msg.to : !await canEmail(visit))return;
   const now=Date.now(),id=crypto.randomUUID();
   const claim=await run(db,`INSERT INTO practice_visit_feedback_claims(message_key,created_at)
     VALUES(?,?) ON CONFLICT(message_key) DO NOTHING`,msg.key,now);
   if(claim.meta?.changes!==1)return;
   await run(db,`INSERT INTO practice_communications(id,kind,contact_id,channel,destination,subject,body,status,created_at)
    VALUES (?,'client',?,?,?,?,?,'dispatching',?)`,id,visit.client_id,msg.channel,msg.to,msg.subject,msg.body,now);
   try{
    const receipt=msg.channel==="email"?await sendMail(env,msg.key,{to:msg.to,subject:msg.subject,text:msg.body}):
     await sendPracticeSms(env,{destination:msg.to,body:msg.body,origin,id});
    if(!receipt)throw new Error("missing receipt");
    await run(db,`UPDATE practice_communications SET provider_id=COALESCE(provider_id,?),
      status=CASE WHEN status='dispatching' THEN 'accepted' ELSE status END WHERE id=?`,receipt,id);
   }catch{await run(db,`UPDATE practice_communications SET status='review' WHERE id=? AND status='dispatching'`,id);}
  }});
}
