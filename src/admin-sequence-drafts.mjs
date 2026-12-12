import {sequenceEmailHelpers} from "./admin-sequence-email.mjs";
import {pipelineStages} from "./admin-lead-pipelines.mjs";
import {MASSAGE_CATALOG} from "./massage-catalog.mjs";
import {IG_STAGES} from "./instagram-leads.mjs";

export const sequenceAppointmentTypes=Object.freeze({
  "30":"30-minute appointment",
  ...Object.fromEntries(Object.values(MASSAGE_CATALOG.services).map(service=>[service.durationMinutes,service.name])),
});
const stageTrigger="lead_stage_entered";
const stageChoices = stages => Object.freeze(stages.map(stage=>Object.freeze([...stage])));
export const sequencePipelines=Object.freeze(Object.fromEntries([
  ["b2b","B2B"],["b2c","B2C"],["facebook","Facebook"],["instagram","Instagram"],
].map(([key,label])=>[key,Object.freeze({label,stages:stageChoices(key==="instagram"?IG_STAGES:pipelineStages(key))})])));
export const sequenceId=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const triggerTypes=new Set(["booking_confirmed","appointment_rescheduled","appointment_canceled","appointment_completed","lead_created",stageTrigger]);
const exitTriggerTypes=new Set(["lead_replied","lead_archived"]);
export const sequenceTriggerLimit=8;
const taggedOr="or:v1:";
const taggedPartial="partial:v1:";
const taggedEnrollment="enrollment:v1:";
export const sequenceEnrollmentDefaults=Object.freeze({firstBookingOnly:false,noReentry:true});
function normalizeEnrollment(source,{partial=false}={}){
  if(!Object.hasOwn(source,"enrollment"))return {};
  const settings=source.enrollment;
  if(!settings||typeof settings!=="object"||Array.isArray(settings)||
    typeof settings.firstBookingOnly!=="boolean"||typeof settings.noReentry!=="boolean")return null;
  const {firstBookingOnly,noReentry}=settings;
  const exitTriggers=Object.hasOwn(settings,"exitTriggers")?
    normalizeTriggers(settings.exitTriggers,{partial,exit:true,allowEmpty:true}):[];
  if(!exitTriggers)return null;
  // Preserve the original storage and data shape for unchanged behavior.
  return firstBookingOnly||!noReentry||exitTriggers.length?
    {enrollment:{firstBookingOnly,noReentry,...(exitTriggers.length?{exitTriggers}:{})}}:{};
}
const maxDelay={minutes:43200,hours:720,days:30};
const run=async(db,sql,...vals)=>db.prepare(sql).bind(...vals).run();
const clean=(v,n)=>typeof v==="string"&&v.trim().length<=n?v.trim():null;
const text=(v,n,partial)=>partial?(typeof v==="string"&&v.length<=n?v:null):clean(v,n);
const intermediateNumber=v=>v===null||Number.isFinite(v)&&Math.abs(v)<=1_000_000;
function normalizeTrigger(candidate,{legacy=false,partial=false,exit=false}={}){
  if(!candidate||typeof candidate!=="object"||Array.isArray(candidate))return null;
  const {trigger,pipeline,stage,appointmentType}=candidate;
  if(Object.hasOwn(candidate,"appointmentType")&&(trigger!=="booking_confirmed"||
    typeof appointmentType!=="string"||!Object.hasOwn(sequenceAppointmentTypes,appointmentType)))return null;
  if(partial&&trigger===""&&(!pipeline&&!stage))return {trigger};
  if(!triggerTypes.has(trigger)&&!(exit&&exitTriggerTypes.has(trigger)))return null;
  if(trigger===stageTrigger){
    const p=pipeline??"",st=stage??"";
    if(typeof p!=="string"||typeof st!=="string")return null;
    if(partial&&!p&&!st)return {trigger,pipeline:"",stage:""};
    if(!Object.hasOwn(sequencePipelines,p)||
      !(partial&&!st)&&!sequencePipelines[p].stages.some(([key])=>key===st))return null;
    return {trigger,pipeline:p,stage:st};
  }
  if(!legacy&&(Object.hasOwn(candidate,"pipeline")||Object.hasOwn(candidate,"stage")))return null;
  return appointmentType?{trigger,appointmentType}:{trigger};
}
function encodeSequenceTrigger(branch){
  return branch.trigger===stageTrigger?`${stageTrigger}:${branch.pipeline}:${branch.stage}`:branch.appointmentType?`${branch.trigger}:${branch.appointmentType}`:branch.trigger;
}
function normalizeTriggers(branches,opts){
  if(!Array.isArray(branches)||!opts?.partial&&!opts?.allowEmpty&&branches.length===0||branches.length>sequenceTriggerLimit)return null;
  const result=[], seen=new Set();
  for(const branch of branches){
    const checked=normalizeTrigger(branch,opts);
    if(!checked)return null;
    const key=encodeSequenceTrigger(checked);
    // Several blank rows are ordinary while editing; complete branches
    // remain unique even during autosave.
    if(checked.trigger&&(checked.trigger!==stageTrigger||checked.stage)){
      if(seen.has(key))return null;
      seen.add(key);
    }
    result.push(checked);
  }
  return result;
}
export function parseSequenceDraft(raw,{partial=false}={}){
  if(typeof raw!=="string"||raw.length>30000||new TextEncoder().encode(raw).byteLength>30000)return null;
  let source;try{source=JSON.parse(raw);}catch{return null;}
  if(!source||typeof source!=="object"||typeof source.id!=="string"||!sequenceId.test(source.id)||
    !Number.isSafeInteger(source.revision)||source.revision<0||
    !Array.isArray(source.steps)||source.steps.length>16)return null;
  const name=text(source.name,100,partial);if(name===null||(!partial&&!name))return null;
  const multi=Object.hasOwn(source,"triggers");
  if(multi&&["trigger","pipeline","stage","appointmentType"].some(key=>Object.hasOwn(source,key)))return null;
  const triggers=multi?normalizeTriggers(source.triggers,{partial}):normalizeTriggers([source],{legacy:true,partial});
  const enrollment=normalizeEnrollment(source,{partial});
  if(!triggers||!enrollment)return null;
  const steps=[];
  for(const step of source.steps){
    if(step?.type==="wait"&&typeof step.unit==="string"&&Object.hasOwn(maxDelay,step.unit)&&(partial?intermediateNumber(step.amount):Number.isSafeInteger(step.amount)&&step.amount>0&&step.amount<=maxDelay[step.unit])){
      steps.push({type:"wait",amount:step.amount,unit:step.unit});continue;
    }
    if(step?.type==="email"){
      const subject=text(step.subject,160,partial);
      if(subject===null||/[\r\n]/.test(subject))return null;
      if(Object.hasOwn(step,"rich")){
        const rich=sequenceEmailHelpers.validate(step.rich,{partial});
        if(!rich)return null;
        steps.push({type:"email",subject,body:sequenceEmailHelpers.plain(rich.blocks).trim(),rich});continue;
      }
      const body=text(step.body,2500,partial);
      if(body!==null){steps.push({type:"email",subject,body});continue;}
    }
    if(step?.type==="sms"){
      const body=text(step.body,480,partial);
      if(body!==null){steps.push({type:"sms",body});continue;}
    }
    if(step?.type==="tag"){
      // Tags are draft labels, not selectors or live CRM writes.
      const tag=text(step.tag===undefined?"":step.tag,80,partial);
      if(tag!==null&&!/[\u0000-\u001f\u007f-\u009f]/u.test(tag)){steps.push({type:"tag",tag});continue;}
    }
    if(step?.type==="call"){
      const note=text(step.note===undefined?"":step.note,480,partial);
      const dueHours=step.dueHours;
      if(note!==null&&(dueHours===undefined||(partial?intermediateNumber(dueHours):Number.isSafeInteger(dueHours)&&dueHours>=1&&dueHours<=720))){
        steps.push({type:"call",note,...(dueHours===undefined?{}:{dueHours})});continue;
      }
    }
    return null;
  }
  return {id:source.id,revision:source.revision,name,triggers,...enrollment,steps};
}
function decodeSequenceTrigger(key){
  const appointment=/^booking_confirmed:([0-9]+)$/.exec(key);
  if(appointment)return {trigger:"booking_confirmed",appointmentType:appointment[1]};
  const tag=/^lead_stage_entered:([a-z0-9_]+):([a-z0-9_]+)$/.exec(key);
  return tag?{trigger:stageTrigger,pipeline:tag[1],stage:tag[2]}:{trigger:key};
}
function decodeSequenceTriggers(key){
  if(typeof key!=="string"||key.length>1024)return null;
  if(key.startsWith(taggedPartial)){
    try{return normalizeTriggers(JSON.parse(key.slice(taggedPartial.length)),{partial:true});}catch{return null;}
  }
  if(!key.startsWith(taggedOr))return normalizeTriggers([decodeSequenceTrigger(key)]);
  let stored;try{stored=JSON.parse(key.slice(taggedOr.length));}catch{return null;}
  if(!Array.isArray(stored)||stored.length<2||stored.length>sequenceTriggerLimit||stored.some(x=>typeof x!=="string"))return null;
  return normalizeTriggers(stored.map(decodeSequenceTrigger));
}
function decodeSequenceSetup(value){
  let key=value, enrollment={};
  if(typeof key!=="string"||key.length>4096)return null;
  if(key.startsWith(taggedEnrollment)){
    let packet;try{packet=JSON.parse(key.slice(taggedEnrollment.length));}catch{return null;}
    if(!packet||typeof packet.key!=="string"||!Object.hasOwn(packet,"enrollment"))return null;
    key=packet.key;
    enrollment=normalizeEnrollment(packet,{partial:key.startsWith(taggedPartial)});
    if(!enrollment)return null;
  }
  const triggers=decodeSequenceTriggers(key);
  return triggers?{triggers,...enrollment,partial:key.startsWith(taggedPartial)}:null;
}
export async function listSequenceDrafts(db){
  const result=await run(db,`SELECT id,name,revision,updated_at,trigger_key,
    CASE WHEN json_valid(steps_json) THEN json_array_length(steps_json) ELSE NULL END AS step_count
    FROM practice_sequence_drafts ORDER BY updated_at DESC,id DESC LIMIT 100`);
  return (result.results||[]).map(({trigger_key,step_count,...row})=>{
    const {partial:_partial,triggers=[],...enrollment}=decodeSequenceSetup(trigger_key)||{};
    return {...row,triggers,...enrollment,triggerCount:triggers.length,stepCount:Number.isSafeInteger(step_count)?step_count:null};
  });
}
export async function loadSequenceDraft(db,id){
  if(typeof id!=="string"||!sequenceId.test(id))return null;
  const row=(await run(db,"SELECT id,name,trigger_key,steps_json,revision FROM practice_sequence_drafts WHERE id=?",id)).results?.[0];
  if(!row)return null;
  const setup=decodeSequenceSetup(row.trigger_key);
  if(!setup)return null;
  const {partial,...settings}=setup;
  try{
    return parseSequenceDraft(JSON.stringify({id:row.id,name:row.name,
      ...settings,
      steps:JSON.parse(row.steps_json),revision:row.revision}),{partial});
  }catch{return null;}
}
export async function saveSequenceDraft(db,input,{partial=false}={}){
  let d;try{d=parseSequenceDraft(JSON.stringify(input),{partial});}catch{return false;}
  if(!d)return false;
  // A single-branch draft keeps its previous on-disk shape. Multiple
  // disjunctive branches use a versioned tag in the same free-text column.
  const keys=d.triggers.map(encodeSequenceTrigger);
  const strict=partial?parseSequenceDraft(JSON.stringify(d)):null;
  const preservePartial=partial&&(!strict||JSON.stringify(strict)!==JSON.stringify(d));
  const key=preservePartial?taggedPartial+JSON.stringify(d.triggers):keys.length===1?keys[0]:taggedOr+JSON.stringify(keys);
  // Draft-only preferences live beside the trigger configuration, rather
  // than requiring a new column or touching onboarding or delivery state.
  const storedKey=d.enrollment?taggedEnrollment+JSON.stringify({key,enrollment:d.enrollment}):key;
  const values=[d.name,storedKey,JSON.stringify(d.steps)];
  const result=d.revision===0 ? await run(db,
    "INSERT INTO practice_sequence_drafts(id,name,trigger_key,steps_json) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING",d.id,...values)
    : await run(db,`UPDATE practice_sequence_drafts SET name=?,trigger_key=?,steps_json=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP
         WHERE id=? AND revision=?`,...values,d.id,d.revision);
  return result?.meta?.changes===1;
}


// Local-only simulation. It never reads contacts, starts clocks or operates
// transport. User-supplied strings are plain text for display via textContent.
export function buildSequencePreview(draft){
  const contact={name:"Avery Sample",firstName:"Avery",email:"avery@example.com",phone:"(503) 555-0142"};
  const fields={first_name:contact.firstName,full_name:contact.name,email:contact.email,phone:contact.phone};
  const render=value=>typeof value==="string"?value.replace(/{{\s*(first_name|full_name|email|phone)\s*}}/g,(_all,key)=>fields[key]):"";
  const units={minutes:1,hours:60,days:1440};
  const timeline=[];
  let offsetMinutes=0;
  const steps=Array.isArray(draft?.steps)?draft.steps.slice(0,16):[];
  for(const step of steps){
    switch(step?.type){
      case "wait": {
        const multiplier=typeof step.unit==="string"&&Object.hasOwn(units,step.unit)?units[step.unit]:0;
        const amount=Number.isSafeInteger(step.amount)&&step.amount>0&&step.amount*multiplier<=43200?step.amount:0;
        offsetMinutes+=amount*multiplier;
        timeline.push({type:"wait",offsetMinutes,amount:multiplier?amount:0,unit:multiplier?step.unit:""});
        break;
      }
      case "email":
        timeline.push({type:"email",offsetMinutes,subject:render(step.subject),body:render(step.body),
          ...(step.rich?{rich:step.rich,preheader:render(step.rich.preheader)}:{})});
        break;
      case "sms":
        timeline.push({type:"sms",offsetMinutes,body:render(step.body)});
        break;
      case "tag":
        timeline.push({type:"tag",offsetMinutes,tag:typeof step.tag==="string"?step.tag:""});
        break;
      case "call":
        timeline.push({type:"call",offsetMinutes,note:render(step.note),
          ...(Number.isSafeInteger(step.dueHours)&&step.dueHours>=1&&step.dueHours<=720?{dueHours:step.dueHours}:{})});
        break;
    }
  }
  return {contact,timeline};
}
export const sequencePreviewClientSource="("+buildSequencePreview.toString()+")";
