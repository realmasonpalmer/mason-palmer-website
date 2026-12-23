// Shared curriculum contract, version 1. Pure rules: no storage, no page code.
// The board and the scheduled jobs' write path both validate against this file.
// Slots are generated here and never stored, so an empty lesson costs no record.
export const CURRICULUM_VERSION=1;
export const PROGRAMS=Object.freeze({
 neck_shoulders:Object.freeze({code:"N",label:"Neck & Shoulders",titles:Object.freeze(["A lighter reach","When shoulders creep up","Looking to the side","How hard are you gripping?","Reach toward a shelf","Space between your shoulder blades","A softer grip","Reach across your body","Carry with less effort","A steady wall press","Choose your own reset","Your shoulder routine"])}),
 lower_back:Object.freeze({code:"B",label:"Lower Back",titles:Object.freeze(["Stand after sitting","First movements of the day","Lean with support","Turn and come back","Reach toward your shoes","After a long sit","Reach and return","Move sideways","A smoother landing","Your first few steps","Pace a longer task","Your back routine"])}),
});
export const PILLARS=Object.freeze({
 listen:Object.freeze({label:"Listen",weeks:[1,2,3,4],subs:["somatic_awareness","body_scan","breathwork","self_assessment","anatomy"]}),
 lengthen:Object.freeze({label:"Lengthen",weeks:[5,6,7,8],subs:["self_massage","guided_stretching","qigong","mobility","yoga"]}),
 strengthen:Object.freeze({label:"Strengthen",weeks:[9,10,11,12],subs:["stability","muscle_activation","functional_strength"]}),
});
export const SUB_PILLARS=Object.freeze(Object.values(PILLARS).flatMap(p=>p.subs));
export const ASSET_ROLES=Object.freeze(["source","hook","social_short","client_lesson"]);
export const CLASSIFICATION_STATES=Object.freeze(["proposed","confirmed","review","universal"]);
export const PLACEMENT_FIELDS=Object.freeze(["program_id","pillar","sub_pillar","lesson_id","week_number","slot_id"]);
export const CURRICULUM_FIELDS=Object.freeze(["curriculum_version",...PLACEMENT_FIELDS,"asset_role","classification_state","classification_reason","mapping_locked"]);
// Set only from the signed-in owner page. Jobs can never mark client media reviewed or pin a card.
export const OWNER_FIELDS=Object.freeze(["client_asset_url","client_asset_reviewed","film_pinned"]);

export const humanize=x=>String(x??"").replace(/_/g," ").replace(/^./,c=>c.toUpperCase());
export const pillarOf=sub=>Object.keys(PILLARS).find(k=>PILLARS[k].subs.includes(sub))||"";
export const pillarForWeek=week=>Object.keys(PILLARS).find(k=>PILLARS[k].weeks.includes(week))||"";
export const lessonId=(program,week)=>PROGRAMS[program]&&pillarForWeek(week)?PROGRAMS[program].code+String(week).padStart(2,"0"):"";
export const slotId=(program,week,sub)=>pillarOf(sub)&&pillarOf(sub)===pillarForWeek(week)&&PROGRAMS[program]?lessonId(program,week)+"-"+sub:"";
export const lessonTitle=(program,week)=>PROGRAMS[program]?.titles[week-1]||"";
export const SLOTS=Object.freeze(Object.keys(PROGRAMS).flatMap(program=>Object.entries(PILLARS).flatMap(([pillar,p])=>p.weeks.flatMap(week=>p.subs.map(sub=>Object.freeze({
 slot_id:slotId(program,week,sub),lesson_id:lessonId(program,week),program_id:program,pillar,sub_pillar:sub,week_number:week,title:lessonTitle(program,week)}))))));
export const parseSlotId=id=>SLOTS.find(s=>s.slot_id===id)||null;

// Validates the curriculum fields on one record and fills in what they imply.
// Unknown values are omitted, never guessed. Returns {fields} or {error}.
export function normalizeCurriculum(input){
 const x={};
 for(const k of CURRICULUM_FIELDS)if(input[k]!==undefined&&input[k]!==null&&input[k]!=="")x[k]=input[k];
 if(!Object.keys(x).length)return {fields:{}};
 const bad=error=>({error});
 if(x.curriculum_version!==undefined&&x.curriculum_version!==CURRICULUM_VERSION)return bad("curriculum_version must be 1");
 if(x.program_id!==undefined&&!Object.hasOwn(PROGRAMS,x.program_id))return bad("Unknown program_id");
 if(x.asset_role!==undefined&&!ASSET_ROLES.includes(x.asset_role))return bad("Unknown asset_role");
 if(x.classification_state!==undefined&&!CLASSIFICATION_STATES.includes(x.classification_state))return bad("Unknown classification_state");
 if(x.classification_reason!==undefined&&(typeof x.classification_reason!=="string"||x.classification_reason.length>1000))return bad("classification_reason must be text up to 1000 characters");
 if(x.mapping_locked!==undefined&&typeof x.mapping_locked!=="boolean")return bad("mapping_locked must be true or false");
 if(x.week_number!==undefined&&(!Number.isInteger(x.week_number)||x.week_number<1||x.week_number>12))return bad("week_number must be a whole number from 1 to 12");
 if(x.sub_pillar!==undefined&&!SUB_PILLARS.includes(x.sub_pillar))return bad("Unknown sub_pillar");
 if(x.pillar!==undefined&&!Object.hasOwn(PILLARS,x.pillar))return bad("Unknown pillar");
 const fill=(k,v)=>{if(x[k]!==undefined&&x[k]!==v)return false;x[k]=v;return true;};
 if(x.slot_id!==undefined){
  const s=parseSlotId(x.slot_id);
  if(!s)return bad("Unknown slot_id");
  for(const k of PLACEMENT_FIELDS)if(!fill(k,s[k]))return bad(k+" does not match slot_id");
 }
 if(x.lesson_id!==undefined){
  const s=SLOTS.find(s=>s.lesson_id===x.lesson_id);
  if(!s)return bad("Unknown lesson_id");
  for(const k of ["program_id","week_number"])if(!fill(k,s[k]))return bad(k+" does not match lesson_id");
 }
 if(x.sub_pillar&&!fill("pillar",pillarOf(x.sub_pillar)))return bad("pillar does not match sub_pillar");
 if(x.week_number&&!fill("pillar",pillarForWeek(x.week_number)))return bad((x.sub_pillar||x.pillar)+" does not belong in week "+x.week_number);
 if(x.program_id&&x.week_number){
  x.lesson_id=lessonId(x.program_id,x.week_number);
  if(x.sub_pillar)x.slot_id=slotId(x.program_id,x.week_number,x.sub_pillar);
 }
 x.curriculum_version=CURRICULUM_VERSION;
 return {fields:x};
}
// What a saved record says about itself. Contradictory metadata counts for nothing.
export function readCurriculum(r){
 const {fields,error}=normalizeCurriculum(r||{});
 return error?{invalid:error,classification_state:"review",mapping_locked:r.mapping_locked===true}:fields;
}
// The program filter a record sits under. No metadata means Unassigned, never a default.
export function programBucket(m){
 return m.classification_state==="universal"?"universal":m.program_id||"unassigned";
}

const stageRank={"DRAFT":1,"NEEDS REVISION":1,"READY TO FILM":2,"FILMED":3,"PUBLISHED":3};
export const SLOT_STATES=Object.freeze(["empty","draft","approved","filmed"]);
export const clientReady=r=>r.client_asset_reviewed===true&&typeof r.client_asset_url==="string"&&/^https:\/\/[^\s]+$/.test(r.client_asset_url.trim());
// scripts: [{record,stage}]; sources: hook and video records.
// Only confirmed assignments count. A marketing short never fills a client lesson.
export function coverage(scripts,sources=[]){
 const out=new Map(SLOTS.map(s=>[s.slot_id,{...s,state:"empty",clientReady:false,lessons:0,shorts:0,shortsFilmed:0,sources:0,proposed:0}]));
 for(const {record,stage} of scripts){
  const m=readCurriculum(record),slot=out.get(m.slot_id),rank=stageRank[stage]||0;
  if(!slot||!rank)continue;
  if(m.classification_state==="proposed")slot.proposed++;
  if(m.classification_state!=="confirmed")continue;
  if(m.asset_role==="client_lesson"){
   slot.lessons++;
   if(rank>SLOT_STATES.indexOf(slot.state))slot.state=SLOT_STATES[rank];
   if(clientReady(record))slot.clientReady=true;
  }else if(m.asset_role==="social_short"){slot.shorts++;if(rank===3)slot.shortsFilmed++;}
 }
 for(const record of sources){
  const m=readCurriculum(record),slot=out.get(m.slot_id);
  if(!slot)continue;
  if(m.classification_state==="proposed")slot.proposed++;
  if(m.classification_state==="confirmed"&&["source","hook"].includes(m.asset_role))slot.sources++;
 }
 return out;
}
export const slotMissing=slot=>Boolean(slot)&&slot.state!=="filmed"&&!slot.clientReady;

const num=x=>{const n=Number(x);return Number.isFinite(n)?n:0;};
// Up to three cards: pinned, then the earliest missing client lesson, then quality,
// then the same setup as the card before so nothing has to be moved between takes.
export function pickToFilm(cards,slots,count=3){
 const left=cards.map(c=>({...c,m:readCurriculum(c.record)})),picked=[],filled=new Set();
 const week=c=>c.m.classification_state==="confirmed"&&c.m.asset_role==="client_lesson"&&slotMissing(slots.get(c.m.slot_id))&&!filled.has(c.m.slot_id)?c.m.week_number:99;
 const setup=c=>String(c.record.setup||"").trim().toLowerCase();
 while(left.length&&picked.length<count){
  const last=picked.length?setup(picked.at(-1)):"";
  const key=c=>[c.record.film_pinned===true?0:1,week(c),-num(c.record.quality_score),last&&setup(c)===last?0:1];
  let best=0;
  for(let i=1;i<left.length;i++){
   const a=key(left[i]),b=key(left[best]),at=a.findIndex((v,j)=>v!==b[j]);
   if(at>=0&&a[at]<b[at])best=i;
  }
  const [c]=left.splice(best,1);
  picked.push(c);if(c.m.slot_id)filled.add(c.m.slot_id);
 }
 return picked;
}

// ---------- optional job controls (kind=config) ----------
export const CONFIG=Object.freeze({
 curriculum_mode:{label:"Job classification",options:[["off","Off"],["shadow","Shadow: report only"],["live","Live: save new fields"]],fallback:"off"},
 curriculum_backfill:{label:"Tag older records",options:[["off","Off"],["on","On"]],fallback:"off"},
 curriculum_focus:{label:"Research priority",options:[["balanced","Balanced"],["neck_shoulders","Neck & Shoulders"],["lower_back","Lower Back"]],fallback:"balanced"},
 curriculum_week_n:{label:"Neck & Shoulders production week",options:Array.from({length:12},(_,i)=>[String(i+1),"Week "+(i+1)]),fallback:"1"},
 curriculum_week_b:{label:"Lower Back production week",options:Array.from({length:12},(_,i)=>[String(i+1),"Week "+(i+1)]),fallback:"1"},
});
export const configField=row=>["value","setting_value","setting"].find(k=>row?.[k]!==undefined)||"value";
export function curriculumConfig(rows){
 const by=new Map(rows.map(r=>[r.key,r]));
 return Object.fromEntries(Object.entries(CONFIG).map(([k,c])=>{
  const v=String(by.get(k)?.[configField(by.get(k))]??"").trim().toLowerCase();
  return [k,c.options.some(([o])=>o===v)?v:c.fallback];
 }));
}
