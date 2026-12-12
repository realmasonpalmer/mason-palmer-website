import {pipelineStages} from "./admin-lead-pipelines.mjs";
import {IG_STAGES} from "./instagram-leads.mjs";

const stageTrigger="lead_stage_entered";
const stageChoices = stages => Object.freeze(stages.map(stage=>Object.freeze([...stage])));
export const sequencePipelines=Object.freeze(Object.fromEntries([
  ["b2b","B2B"],["b2c","B2C"],["facebook","Facebook"],["instagram","Instagram"],
].map(([key,label])=>[key,Object.freeze({label,stages:stageChoices(key==="instagram"?IG_STAGES:pipelineStages(key))})])));
export const sequenceId=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const triggers=new Set(["booking_confirmed","appointment_rescheduled","appointment_canceled","appointment_completed","lead_created",stageTrigger]);
const maxDelay={minutes:43200,hours:720,days:30};
const run=async(db,sql,...vals)=>db.prepare(sql).bind(...vals).run();
const clean=(v,n)=>typeof v==="string"&&v.trim().length<=n?v.trim():null;
export function parseSequenceDraft(raw){
  if(typeof raw!=="string"||raw.length>30000||new TextEncoder().encode(raw).byteLength>30000)return null;
  let source;try{source=JSON.parse(raw);}catch{return null;}
  if(!source||typeof source!=="object"||!sequenceId.test(source.id||"")||
    !Number.isSafeInteger(source.revision)||source.revision<0||!triggers.has(source.trigger)||
    !Array.isArray(source.steps)||source.steps.length>16)return null;
  const name=clean(source.name,100);if(!name)return null;
  const when=source.trigger===stageTrigger?{pipeline:source.pipeline,stage:source.stage}:{};
  if(source.trigger===stageTrigger&&(typeof when.pipeline!=="string"||
    !Object.hasOwn(sequencePipelines,when.pipeline)||!sequencePipelines[when.pipeline].stages.some(([key])=>key===when.stage)))return null;
  const steps=[];
  for(const step of source.steps){
    if(step?.type==="wait"&&typeof step.unit==="string"&&Object.hasOwn(maxDelay,step.unit)&&Number.isSafeInteger(step.amount)&&step.amount>0&&step.amount<=maxDelay[step.unit]){
      steps.push({type:"wait",amount:step.amount,unit:step.unit});continue;
    }
    if(step?.type==="email"){
      const subject=clean(step.subject,160),body=clean(step.body,2500);
      if(subject!==null&&body!==null&&!/[\r\n]/.test(subject)){steps.push({type:"email",subject,body});continue;}
    }
    if(step?.type==="sms"){
      const body=clean(step.body,480);
      if(body!==null){steps.push({type:"sms",body});continue;}
    }
    if(step?.type==="call"){
      const note=clean(step.note===undefined?"":step.note,480);
      const dueHours=step.dueHours;
      if(note!==null&&(dueHours===undefined||Number.isSafeInteger(dueHours)&&dueHours>=1&&dueHours<=720)){
        steps.push({type:"call",note,...(dueHours===undefined?{}:{dueHours})});continue;
      }
    }
    return null;
  }
  return {id:source.id,revision:source.revision,name,trigger:source.trigger,...when,steps};
}
function decodeSequenceTrigger(key){
  const tag=/^lead_stage_entered:([a-z0-9_]+):([a-z0-9_]+)$/.exec(key);
  return tag?{trigger:stageTrigger,pipeline:tag[1],stage:tag[2]}:{trigger:key};
}
export async function listSequenceDrafts(db){
  const result=await run(db,`SELECT id,name,revision,updated_at,trigger_key,
    CASE WHEN json_valid(steps_json) THEN json_array_length(steps_json) ELSE NULL END AS step_count
    FROM practice_sequence_drafts ORDER BY updated_at DESC,id DESC LIMIT 100`);
  return (result.results||[]).map(({trigger_key,step_count,...row})=>({
    ...row,...decodeSequenceTrigger(trigger_key),stepCount:Number.isSafeInteger(step_count)?step_count:null,
  }));
}
export async function loadSequenceDraft(db,id){
  if(!sequenceId.test(id||""))return null;
  const row=(await run(db,"SELECT id,name,trigger_key,steps_json,revision FROM practice_sequence_drafts WHERE id=?",id)).results?.[0];
  if(!row)return null;
  // The existing draft table allows a free-text trigger key, so scoped
  // triggers do not require a migration or a rewrite of legacy step arrays.
  if(row.trigger_key===stageTrigger)return null;
  try{
    return parseSequenceDraft(JSON.stringify({id:row.id,name:row.name,
      ...decodeSequenceTrigger(row.trigger_key),
      steps:JSON.parse(row.steps_json),revision:row.revision}));
  }catch{return null;}
}
export async function saveSequenceDraft(db,input){
  let d;try{d=parseSequenceDraft(JSON.stringify(input));}catch{return false;}
  if(!d)return false;
  const key=d.trigger===stageTrigger?`${stageTrigger}:${d.pipeline}:${d.stage}`:d.trigger;
  const values=[d.name,key,JSON.stringify(d.steps)];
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
        timeline.push({type:"email",offsetMinutes,subject:render(step.subject),body:render(step.body)});
        break;
      case "sms":
        timeline.push({type:"sms",offsetMinutes,body:render(step.body)});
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
