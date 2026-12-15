const MIN=60_000, DELAY=120*MIN, WINDOW=10*MIN, MAX_DURATION=180*MIN;
export const feedbackUrl="https://masonpalmer.co/feedback";
export const feedbackFollowupInternal="https://booking-lock.invalid/send-visit-feedback";
export const feedbackFollowupEnabled=env=>env.PRACTICE_VISIT_FEEDBACK==="enabled"&&
 Boolean(env.PRACTICE_DB)&&Number.isFinite(Date.parse(env.PRACTICE_VISIT_FEEDBACK_SINCE||""));
const emailOk=x=>typeof x==="string"&&x.length<=254&&/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(x);
const e164=x=>typeof x==="string"&&/^\+[1-9]\d{7,14}$/.test(x);
const sendKey=(v,channel)=>`visit-feedback/${v.kind}/${v.id}/${channel}`;

export function feedbackDue(visit,event,at,enabledSince){
 const start=Date.parse(visit.starts_at),end=Date.parse(event?.end?.dateTime);
 if(event?.id!==visit.id||event?.status!=="confirmed"||Date.parse(event.start?.dateTime)!==start||
    !Number.isFinite(start)||start<enabledSince||!(end>start&&end-start<=MAX_DURATION)||
    /^(no[-_ ]?show|cancelled|canceled)$/i.test(event.extendedProperties?.private?.attendance||"")||
    /^\[NO[ -]SHOW\](?:\s|$)/i.test(event.summary||""))return false;
 const due=end+DELAY;
 return due<=at&&due>at-WINDOW;
}
export function feedbackCopy(){
 return {
  subject:"Thanks for coming in",
  email:`Thank you for coming in for a massage. I’d love to hear how it went. You can share your feedback here:\n\n${feedbackUrl}\n\nTake care,\nMason`,
  sms:`Mason Palmer: Thanks for coming in for a massage. How was your visit? ${feedbackUrl} Reply STOP to opt out.`
 };
}
export async function runFeedbackFollowup({at,now,enabledSince,list,calendar,canEmail,smsPhone,deliver}){
 if(![at,now,enabledSince].every(Number.isFinite)||now<at||now-at>5*MIN||enabledSince>at)return;
 const since=new Date(Math.max(enabledSince,at-DELAY-MAX_DURATION-WINDOW)).toISOString();
 const to=new Date(at-DELAY).toISOString();
 const visits=await list(since,to);
 const copy=feedbackCopy();
 const results=[];
 for(const visit of visits.slice(0,20)){
  const event=await calendar(visit).catch(()=>null);
  if(!feedbackDue(visit,event,at,enabledSince))continue;
  const channels=[];
  if(emailOk(visit.email)&&await canEmail(visit))channels.push({channel:"email",to:visit.email,subject:copy.subject,body:copy.email});
  const phone=await smsPhone(visit);
  if(e164(phone))channels.push({channel:"sms",to:phone,subject:"Post-visit feedback",body:copy.sms});
  results.push(await Promise.allSettled(channels.map(message=>deliver(visit,{...message,key:sendKey(visit,message.channel)}))));
 }
 return results;
}
