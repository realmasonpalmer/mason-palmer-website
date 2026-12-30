// The email for each new lesson, in test mode. This works out who would get what and when, and can
// practise a delivery. It has no way to reach anyone: whoever calls runMail supplies the delivery,
// and the lesson emails only ever get a practice run. Real reminders are in portal-nudge.mjs.
import {weekView,weeklyEmail} from "./portal-view.mjs";
import {accessFor,addDays,REMOVED} from "./portal-rules.mjs";
export function plannedMail({clients,live,now,days=7}){
 const out=[];
 for(const c of clients){
  if(c.stage===REMOVED||c.stage==="paused")continue;
  const a=accessFor(c,now),until=addDays(a.today,days-1);
  for(let w=1;w<=a.lessons;w++){
   const kind="weekly",on=a.opensOn(w);
   if(on<a.today||on>until||c.ends_on&&on>c.ends_on)continue;
   const v=weekView({program:c.program_id,week:w,items:live.items,texts:live.texts}),mail=weeklyEmail(v,c.name.split(/\s+/)[0]);
   const missing=v.lessons.length||v.movements.length?"":"Lesson isn’t published";
   out.push({id:[c.id,kind,w].join(":"),client_id:c.id,name:c.name,to:c.email,kind,week:w,on,today:on===a.today,missing,subject:mail.subject,html:mail.html});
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
