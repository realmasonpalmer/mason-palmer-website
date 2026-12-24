// The accountability loop: a daily plan, a Sunday check-in, and what needs Mason today.
// Pure rules. Nothing here stores, sends or decides a change to anyone's plan.
// Answers are taps on purpose. Anything personal goes to Mason by email, not into this database.
import {weekMovements} from "./course-plan.mjs";
import {addDays,niceDay,localDay,programWeek,PROGRAM_WEEKS} from "./portal-rules.mjs";

export const CHECKIN=Object.freeze([
 {id:"feel",ask:"How did your practice feel this week?",options:{easy:"Too easy",right:"About right",hard:"Too much"}},
 {id:"week",ask:"Compared with last week, how do you feel?",options:{better:"Better",same:"About the same",harder:"Worse"}},
 {id:"block",ask:"What got in the way?",options:{none:"Nothing",time:"Time",forgot:"I forgot",unsure:"I wasn’t sure how",sore:"Something didn’t feel good"}},
 {id:"talk",ask:"Would you like Mason to get in touch?",options:{no:"Not this week",yes:"Yes, please"}},
]);
export const PLAN_MOST=12,AMOUNT_MOST=60,NOTE_MOST=400,MISSED_DAYS=2,REASSESS_WEEKS=4,VISIT_DAYS=14;
export const weekdayOf=day=>new Date(day+"T00:00:00Z").getUTCDay();
export const daysApart=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000);
export const sundayOf=day=>addDays(day,-weekdayOf(day));
// The Sunday whose check-in is open now. It stays open all week. Someone who started that weekend waits for the next.
export function checkinDue(client,today){const s=sundayOf(today);return s>=addDays(client.starts_on,2)?s:"";}
export const didMark=(day,slot,id)=>`did:${day}:${slot}:${id}`;
export function readAnswers(f){
 const out={};for(const q of CHECKIN){const v=f.get(q.id);if(!Object.hasOwn(q.options,v||""))return null;out[q.id]=v;}
 return out;
}
// What a client does today: the current lesson's movements, the same for everyone in the program.
// They change by themselves when the next lesson opens. Mason can still set someone's own plan, but never has to.
// A movement Mason paused for them stays out until he brings it back, whichever lesson they reach.
// Only movements they can open count, so a hidden video or a program change can't leave a dead row.
export function planFor({client,a,items,plan}){
 const open=x=>x&&x.role==="practice"&&x.media==="video"&&a.canOpen(x);
 const own=(plan?.items||[]).map(p=>({x:items.find(x=>x.key===p.id),amount:p.amount||"",times:p.times===2?2:1})).filter(p=>open(p.x));
 const all=own.length?own:a.current?weekMovements(items,client.program_id,a.current).filter(open).map(x=>({x,amount:"",times:1})):[],held=new Set(plan?.paused||[]);
 return {own:own.length>0,all,list:all.filter(p=>!held.has(p.x.key)),held,note:plan?.note||""};
}
export const practicedOn=marks=>new Set([...marks.keys()].filter(k=>/^(day|did):/.test(k)).map(k=>k.slice(4,14)));
// Whole days since they last practiced. Today never counts against them.
export function missedDays(client,marks,today){
 const last=[...practicedOn(marks)].sort().at(-1)||addDays(client.starts_on,-1);
 return Math.max(0,daysApart(last,today)-1);
}
// Feeling worse, or something that didn't feel good. These wait for Mason, and hold back cheerful reminders.
export const isConcern=x=>x.block==="sore"||x.week==="harder";
const CONCERN_DAYS=28;
export const openConcern=({checkins,handled},today)=>checkins.some(c=>isConcern(c.answers)&&!handled.has("review:"+c.sunday)&&daysApart(c.sunday,today)<=CONCERN_DAYS);
// A suggestion in plain words. Mason makes the change.
export function suggest(answers,days){
 if(!answers)return "";
 if(answers.block==="sore")return "Get in touch first. Pause the movement that didn’t feel good.";
 if(answers.week==="harder")return "Get in touch and ask what feels worse. Pause any movement that might be adding to it.";
 if(answers.feel==="hard")return "Ease off: take one movement out, or go down to once a day.";
 if(answers.block==="unsure")return "Keep the plan. Go over the movements again at the next visit.";
 if(answers.feel==="easy")return days>=4?"Ready for more: add a movement or go up to twice a day.":"Keep the plan until practice is steady, then add more.";
 return "Keep the plan as it is.";
}
// coach: {plan,checkins:[{sunday,answers}] newest first,handled:Set}. visits: times, or null when unknown.
// Each reason has a key. Marking a key handled hides it; the same thing next week gets a new key.
export function coachState({client,a,marks,coach,items,visits=null,now}){
 const {plan,checkins,handled}=coach,today=a.today,sunday=sundayOf(today),days=practicedOn(marks),reasons=[];
 const add=(key,text,urgent=false)=>{if(!handled.has(key))reasons.push({key,text,urgent});};
 const week=Array.from({length:7},(_,i)=>addDays(today,i-6)).map(d=>({day:d,done:days.has(d),before:d<client.starts_on}));
 const latest=checkins[0]||null,mine=planFor({client,a,items,plan}),recent=week.filter(d=>d.done).length;
 if(a.state!=="open")return {reasons,week,latest,plan:mine,suggestion:""};
 // An older check-in stays on the list while someone is still waiting to hear from Mason.
 for(const c of checkins){
  const x=c.answers,urgent=isConcern(x)||x.talk==="yes";if(c!==latest&&!(urgent&&daysApart(c.sunday,today)<=CONCERN_DAYS))continue;
  const says=[x.week==="harder"&&"feels worse than last week",x.block==="sore"&&"something didn’t feel good",x.talk==="yes"&&"wants to hear from you",x.block==="unsure"&&"wasn’t sure how to do it",x.feel==="hard"&&"too much",x.feel==="easy"&&"too easy"].filter(Boolean);
  add("review:"+c.sunday,(c===latest?"Check-in to review":`Still open from ${niceDay(c.sunday,true)}`)+(says.length?": "+says.join(", "):""),urgent);
 }
 const due=checkinDue(client,today);
 if(due&&today>due&&latest?.sunday!==due)add("ask:"+due,"Hasn’t answered Sunday’s check-in");
 const missed=missedDays(client,marks,today);
 if(mine.list.length&&missed>=MISSED_DAYS)add("missed:"+sunday,`No practice for ${missed} days`);
 const n=Math.min(PROGRAM_WEEKS/REASSESS_WEEKS,Math.floor(programWeek(client,today)/REASSESS_WEEKS));
 if(n>=1)add("reassess:"+n,n*REASSESS_WEEKS===PROGRAM_WEEKS?"Final reassessment and maintenance plan due":`Week ${n*REASSESS_WEEKS} reassessment due`);
 if(client.stage==="trial"&&client.ends_on&&daysApart(today,client.ends_on)<7)add("trial:"+client.ends_on,"Trial ends "+niceDay(client.ends_on));
 if(mine.own&&plan.set_on<a.opensOn(a.current))add("plan:"+a.current,`Lesson ${a.current} opened. See if their plan should change`);
 if(visits&&!visits.some(t=>daysApart(today,localDay(t,client.time_zone))<=VISIT_DAYS))add("visit:"+sunday,`No visit found in the next ${VISIT_DAYS} days`);
 return {reasons:reasons.sort((p,q)=>q.urgent-p.urgent),week,latest,plan:mine,suggestion:suggest(latest?.answers,recent)};
}
export const REASON=/^((review|ask|missed|visit|trial):\d{4}-\d{2}-\d{2}|(reassess|plan):\d{1,2})$/;
export function readPlan(text,allowed){
 let x;try{x=JSON.parse(text);}catch{return null;}
 if(!x||!Array.isArray(x.items)||x.items.length>PLAN_MOST||typeof x.note!=="string"||x.note.trim().length>NOTE_MOST)return null;
 const items=x.items.map(i=>({id:i?.id,amount:String(i?.amount??"").trim(),times:Number(i?.times)}));
 if(new Set(items.map(i=>i.id)).size!==items.length||!items.every(i=>allowed.has(i.id)&&i.amount.length<=AMOUNT_MOST&&[1,2].includes(i.times)))return null;
 if(x.paused!==undefined&&(!Array.isArray(x.paused)||!x.paused.every(id=>allowed.has(id))))return null;
 return {items,...(x.paused?{paused:[...new Set(x.paused)]}:{}),note:x.note.replace(/\r\n/g,"\n").trim()};
}
