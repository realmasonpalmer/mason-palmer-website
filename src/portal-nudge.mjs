// The part that follows up by itself. The five-minute timer calls portalTick. Both switches are off
// until Mason turns them on in Portal settings. Emails say nothing about a body or a program,
// because an inbox is not a private place, and nobody gets more than one a day.
import {loadLive} from "./course-publish.mjs";
import {ensureRecordTables} from "./job-record-store.mjs";
import {accessFor,localDay,programWeek,HOME_ZONE} from "./portal-rules.mjs";
import {ensurePortalTables,listClients,allMarks,allCoach,readSettings} from "./portal-store.mjs";
import {checkinDue,coachState,missedDays,openConcern,planFor,sundayOf,weekdayOf,MISSED_DAYS} from "./portal-coach.mjs";
import {runMail} from "./portal-mail.mjs";
import {upcomingVisits} from "./portal-visits.mjs";
export const OWNER_EMAIL="hello@masonpalmer.co";
const hourIn=(ms,zone)=>Number(new Intl.DateTimeFormat("en-US",{timeZone:zone,hour:"2-digit",hourCycle:"h23"}).format(ms));
const WORDS={
 checkin:["Your weekly check-in","Your weekly check-in is ready. It’s four quick taps."],
 reminder:["Your check-in is still open","Your weekly check-in is still open. It’s four quick taps, and it helps me see how you’re doing."],
 nudge:["A quick hello","I haven’t seen you in your portal for a couple of days. A few minutes today is a good place to start again."],
};
// The one email a client should get right now, or null.
export function nudgeFor({client,a,marks,coach,items,now}){
 const hour=hourIn(now,client.time_zone),day=weekdayOf(a.today);
 // Someone who was never invited, or asked not to get these, is left alone.
 if(a.state!=="open"||hour<9||hour>=17||!(client.link_sent_ms||marks.size)||coach.handled.has("nomail"))return null;
 const due=checkinDue(client,a.today),open=due&&coach.checkins[0]?.sunday!==due,week=sundayOf(a.today);
 const kind=day===0?open&&"checkin":day===6?"":day===2&&open?"reminder"
  :!openConcern(coach,a.today)&&planFor({client,a,items,plan:coach.plan}).list.length&&missedDays(client,marks,a.today)>=MISSED_DAYS&&!coach.handled.has("missed:"+week)?"nudge":"";
 return kind?{id:[client.id,kind,week].join(":"),client_id:client.id,kind,week:programWeek(client,a.today),to:client.email,first:client.name.split(/\s+/)[0]}:null;
}
export async function portalTick(env,{sendMail,origin,now=Date.now()}){
 const db=env.PRACTICE_DB;if(!db||env.PRACTICE_CONTENT_CURRICULUM!=="enabled")return null;
 await ensurePortalTables(db);
 const s=await readSettings(db),today=localDay(now,HOME_ZONE),hour=hourIn(now,HOME_ZONE),weekday=weekdayOf(today)%6!==0;
 const digest=s.digest==="on"&&weekday&&hour>=8&&hour<12;
 if(s.reminders!=="on"&&!digest)return null;
 await ensureRecordTables(db);
 const [clients,marks,coach,{items}]=await Promise.all([listClients(db),allMarks(db),allCoach(db),loadLive(db)]);
 const people=clients.map(client=>({client,a:accessFor(client,now),marks:marks.get(client.id)||new Map(),coach:coach(client.id),items,now})).filter(p=>p.a.state==="open");
 const messages=s.reminders==="on"?people.map(nudgeFor).filter(Boolean).map(m=>({...m,subject:WORDS[m.kind][0],text:`Hi ${m.first},\n\n${WORDS[m.kind][1]}\n\nOpen your portal: ${origin}/portal/\n\nQuestions, or something doesn’t feel right? Just reply. If you’d rather not get these reminders, reply and say so.\n\nMason`})):[];
 if(digest){
  const waiting=(await Promise.all(people.map(async p=>coachState({...p,visits:await upcomingVisits(db,p.client.email,now).catch(()=>null)})))).filter(x=>x.reasons.length),n=waiting.length;
  // A count only. Names and answers stay behind the owner sign-in.
  if(n)messages.push({id:"digest:"+today,client_id:"owner",kind:"digest",week:0,to:OWNER_EMAIL,subject:`${n} ${n===1?"client needs":"clients need"} a look today`,text:`${waiting.filter(x=>x.reasons.some(r=>r.urgent)).length} marked urgent.\n\nOpen the list: ${origin}/admin/course?view=clients`});
 }
 const r=await runMail(db,{messages,mode:"live",now,deliver:m=>sendMail(env,"portal/"+m.id,{to:m.to,subject:m.subject,text:m.text})});
 if(r.failed)console.error("Portal reminders not sent",r.failed);
 return r;
}
