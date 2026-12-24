// Weekly emails and check-ins, in test mode. This works out who would get what and when, and can
// practise a delivery. It has no way to reach anyone: whoever calls runMail supplies the delivery,
// and the only caller in the app records a practice run. Timing, consent and provider are Mason's to settle.
import {weekView,weeklyEmail} from "./portal-view.mjs";
import {accessFor,addDays,REMOVED} from "./portal-rules.mjs";
// Not confirmed by Mason: the check-in goes three days after a week opens.
export const CHECKIN_AFTER=3;
export function plannedMail({clients,live,now,days=7}){
 const out=[];
 for(const c of clients){
  if(c.stage===REMOVED||c.stage==="paused")continue;
  const a=accessFor(c,now),until=addDays(a.today,days-1);
  for(let w=1;w<=a.weeks;w++)for(const [kind,on] of [["weekly",a.opensOn(w)],["checkin",addDays(a.opensOn(w),CHECKIN_AFTER)]]){
   if(on<a.today||on>until||c.ends_on&&on>c.ends_on)continue;
   const v=weekView({program:c.program_id,week:w,items:live.items,texts:live.texts}),mail=weeklyEmail(v,c.name.split(/\s+/)[0]);
   const missing=kind==="weekly"?v.lessons.length||v.movements.length?"":"Week isn’t published":v.checkin?"":"No check-in written";
   out.push({id:[c.id,kind,w].join(":"),client_id:c.id,name:c.name,to:c.email,kind,week:w,on,today:on===a.today,missing,subject:kind==="weekly"?mail.subject:"How is week "+w+" going?",html:kind==="weekly"?mail.html:"",text:kind==="checkin"?v.checkin:""});
  }
 }
 return out.sort((a,b)=>a.on.localeCompare(b.on)||a.name.localeCompare(b.name)||a.week-b.week);
}
// Claims each message before handing it over, so a second run, or two at once, never repeats one.
export async function runMail(db,{messages,deliver,mode,now}){
 let done=0,again=0,failed=0;const skipped=messages.filter(m=>m.missing).length;
 for(const m of messages.filter(m=>!m.missing)){
  const id=mode+":"+m.id,claim=await db.prepare("INSERT INTO practice_portal_outbox(id,client_id,kind,week,status,at_ms) VALUES(?,?,?,?,'claimed',?) ON CONFLICT(id) DO NOTHING").bind(id,m.client_id,m.kind,m.week,now).run();
  if(claim.meta.changes!==1){again++;continue;}
  // After a failure the message stays claimed as failed. Nobody is messaged twice because of a lost reply.
  let status="failed";try{await deliver(m);status=mode==="test"?"simulated":"sent";done++;}catch{failed++;}
  await db.prepare("UPDATE practice_portal_outbox SET status=? WHERE id=?").bind(status,id).run();
 }
 return {done,again,failed,skipped};
}
