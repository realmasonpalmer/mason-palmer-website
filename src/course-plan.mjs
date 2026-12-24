// The course itself: what every week holds, what is filmed, and what to film next.
// Pure rules. No storage, no page code, nothing sent to anyone.
import {PROGRAMS,PILLARS,normalizeCurriculum,readCurriculum,pillarForWeek,lessonId,lessonTitle,humanize} from "./content-curriculum.mjs";

// How often a client gets each thing.
export const RHYTHM=Object.freeze([
 {id:"lesson",label:"Lesson",often:"1 a week for the first 5 weeks, then every 2 to 4 weeks"},
 {id:"practice",label:"Movement practice",often:"A little each day, repeated as needed"},
 {id:"checkin",label:"Personal check-in",often:"Every Sunday, in the portal"},
 {id:"session",label:"Massage and movement session",often:"Every other week"},
 {id:"assessment",label:"Progress assessment",often:"Once a month"},
]);
export const hasSession=week=>week%2===1;
export const hasAssessment=week=>week%4===0;
// A lesson number is stored as week_number. It is a place in the course, not the week it opens.
export const ROLES=Object.freeze({lesson:"Lesson",practice:"Movement practice",extra:"Extra"});
// These teach something once. They are not a routine to repeat through the week.
const LESSON_ONLY=["anatomy","self_assessment"];
export const WEEKS=Object.freeze(Object.keys(PROGRAMS).flatMap(program=>Array.from({length:12},(_,i)=>Object.freeze({
 id:lessonId(program,i+1),program,week:i+1,pillar:pillarForWeek(i+1),title:lessonTitle(program,i+1)}))));
export const WEEK_TEXT=Object.freeze({title:["Title",120],overview:["What this lesson is about",1200],practice:["How to practice",1200],checkin:["Check-in message",600],assessment:["Progress assessment",1200]});

// Program, week and method as one unit. Returns {place} or {error}.
export function placeOf(program_id,week_number,sub_pillar){
 const {fields,error}=normalizeCurriculum({program_id,week_number:Number(week_number),sub_pillar});
 if(error||!fields.slot_id)return {error:error||"Choose a program, lesson and method"};
 const {program_id:p,pillar,sub_pillar:s,week_number:w,lesson_id,slot_id}=fields;
 return {place:{program_id:p,pillar,sub_pillar:s,week_number:w,lesson_id,slot_id}};
}
export const inCourse=x=>x.state==="placed"&&Boolean(x.slot_id);
const video=x=>inCourse(x)&&x.media==="video";
export const weekItems=(items,id)=>items.filter(x=>inCourse(x)&&x.lesson_id===id).sort((a,b)=>(a.position??99)-(b.position??99)||["lesson","practice","extra"].indexOf(a.role)-["lesson","practice","extra"].indexOf(b.role)||String(a.created_at||"").localeCompare(String(b.created_at||"")));

// What to film next. Clients reach weeks in order, so the earliest unfinished week comes first,
// its lesson before its practice. The method is the one the program has least of in that sub-pillar.
// After every week is covered, what is left is methods that have no video at all.
// cards: [{record,stage}]. focus: a program to finish first, or "".
export function filmNext(items,cards,{focus="",program="",count=Infinity}={}){
 const have=new Map(),add=(p,s)=>have.set(p+s,(have.get(p+s)||0)+1),got=(p,s)=>have.get(p+s)||0;
 for(const x of items)if(video(x))add(x.program_id,x.sub_pillar);
 const linked=new Set(items.filter(x=>x.state!=="removed").map(x=>x.script_id).filter(Boolean)),used=new Set();
 const order={"FILMED":0,"PUBLISHED":0,"READY TO FILM":1,"NEEDS REVISION":2,"DRAFT":2};
 const ready=cards.filter(c=>c.stage in order&&!linked.has(c.record.key)).map(c=>({...c,m:readCurriculum(c.record)})).filter(c=>c.m.classification_state==="confirmed"&&c.m.slot_id);
 const cardFor=(p,w,s,role)=>ready.filter(c=>!used.has(c.record.key)&&c.m.program_id===p&&c.m.week_number===w&&c.m.sub_pillar===s&&(!c.record.course_role||c.record.course_role===role)).sort((a,b)=>order[a.stage]-order[b.stage]||(Number(b.record.quality_score)||0)-(Number(a.record.quality_score)||0))[0];
 const programs=Object.keys(PROGRAMS).filter(p=>!program||p===program),out=[];
 const total=p=>items.filter(x=>video(x)&&x.program_id===p).length;
 const wants=programs.flatMap(p=>WEEKS.filter(w=>w.program===p).flatMap(w=>["lesson","practice"].filter(role=>!items.some(x=>video(x)&&x.lesson_id===w.id&&x.role===role)).map(role=>({p,w,role}))));
 wants.sort((a,b)=>(focus?(a.p===focus?0:1)-(b.p===focus?0:1):0)||a.w.week-b.w.week||(a.role==="lesson"?0:1)-(b.role==="lesson"?0:1)||total(a.p)-total(b.p));
 const push=(p,w,role,sub,why)=>{
  const card=cardFor(p,w.week,sub,role);if(card)used.add(card.record.key);
  out.push({program_id:p,week_number:w.week,lesson_id:w.id,pillar:w.pillar,sub_pillar:sub,role,why,card:card?{key:card.record.key,title:card.record.title||card.record.video_title||card.record.key,stage:card.stage}:null});
 };
 for(const {p,w,role} of wants){
  const options=PILLARS[w.pillar].subs.filter(s=>role==="lesson"||!LESSON_ONLY.includes(s));
  const taken=out.find(x=>x.lesson_id===w.id)?.sub_pillar||items.find(x=>video(x)&&x.lesson_id===w.id)?.sub_pillar;
  const rank=s=>[got(p,s)?1:0,s===taken?1:0,order[cardFor(p,w.week,s,role)?.stage]??3,got(p,s)];
  const sub=options.map((s,i)=>[s,[...rank(s),i]]).sort((a,b)=>{const at=a[1].findIndex((v,i)=>v!==b[1][i]);return at<0?0:a[1][at]-b[1][at];})[0][0];
  const first=!got(p,sub);
  push(p,w,role,sub,`Lesson ${w.week} has no ${role==="lesson"?"lesson video":"movement practice"} yet${first?`, and ${PILLARS[w.pillar].label} has no ${humanize(sub).toLowerCase()} video`:""}.`);
  add(p,sub);
 }
 for(const p of programs)for(const pillar of Object.values(PILLARS))for(const sub of pillar.subs)if(!got(p,sub)){
  const w=WEEKS.filter(w=>w.program===p&&pillar.weeks.includes(w.week)).sort((a,b)=>weekItems(items,a.id).length-weekItems(items,b.id).length||a.week-b.week)[0];
  push(p,w,"extra",sub,`${pillar.label} has no ${humanize(sub).toLowerCase()} video yet.`);add(p,sub);
 }
 // With every week and method covered, build each week up to three movements of its own.
 for(const n of [2,3])for(const w of WEEKS.filter(w=>programs.includes(w.program))){
  if(items.filter(x=>video(x)&&x.lesson_id===w.id&&x.role==="practice").length>=n)continue;
  const sub=PILLARS[w.pillar].subs.filter(s=>!LESSON_ONLY.includes(s)).sort((a,b)=>got(w.program,a)-got(w.program,b))[0];
  push(w.program,w,"practice",sub,`Lesson ${w.week} could use another movement, so clients repeat less.`);add(w.program,sub);
 }
 return out.slice(0,count);
}
// The three to five movements a client sees in a week: that week's own first, then earlier
// ones from the same program, newest first, since practices are repeated as needed.
export function weekMovements(items,program,week){
 const all=items.filter(x=>video(x)&&x.program_id===program&&x.role==="practice"),own=weekItems(all,lessonId(program,week)).slice(0,5);
 const earlier=all.filter(x=>x.week_number<week).sort((a,b)=>b.week_number-a.week_number||(a.position??99)-(b.position??99));
 return [...own,...earlier.slice(0,Math.max(0,3-own.length)).map(x=>({...x,repeat:true}))];
}
export function progress(items,program){
 const weeks=WEEKS.filter(w=>w.program===program),has=(w,role)=>items.some(x=>video(x)&&x.lesson_id===w.id&&x.role===role);
 return {weeks:weeks.length,lessons:weeks.filter(w=>has(w,"lesson")).length,practices:weeks.filter(w=>has(w,"practice")).length};
}
