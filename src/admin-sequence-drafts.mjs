export const sequenceId=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const triggers=new Set(["booking_confirmed","appointment_rescheduled","appointment_canceled","appointment_completed","lead_created"]);
const maxDelay={minutes:43200,hours:720,days:30};
const run=async(db,sql,...vals)=>db.prepare(sql).bind(...vals).run();
const clean=(v,n)=>typeof v==="string"&&v.trim().length<=n?v.trim():null;
export function parseSequenceDraft(raw){
  if(typeof raw!=="string"||raw.length>30000)return null;
  let source;try{source=JSON.parse(raw);}catch{return null;}
  if(!source||typeof source!=="object"||!sequenceId.test(source.id||"")||
    !Number.isSafeInteger(source.revision)||source.revision<0||!triggers.has(source.trigger)||
    !Array.isArray(source.steps)||source.steps.length>16)return null;
  const name=clean(source.name,100);if(!name)return null;
  const steps=[];
  for(const step of source.steps){
    if(step?.type==="wait"&&Object.hasOwn(maxDelay,step.unit)&&Number.isSafeInteger(step.amount)&&step.amount>0&&step.amount<=maxDelay[step.unit]){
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
    return null;
  }
  return {id:source.id,revision:source.revision,name,trigger:source.trigger,steps};
}
export async function listSequenceDrafts(db){
  return (await run(db,"SELECT id,name,revision,updated_at FROM practice_sequence_drafts ORDER BY updated_at DESC,id DESC LIMIT 100")).results||[];
}
export async function loadSequenceDraft(db,id){
  if(!sequenceId.test(id||""))return null;
  const row=(await run(db,"SELECT id,name,trigger_key,steps_json,revision FROM practice_sequence_drafts WHERE id=?",id)).results?.[0];
  if(!row)return null;
  return parseSequenceDraft(JSON.stringify({id:row.id,name:row.name,trigger:row.trigger_key,steps:JSON.parse(row.steps_json),revision:row.revision}));
}
export async function saveSequenceDraft(db,d){
  const values=[d.name,d.trigger,JSON.stringify(d.steps)];
  const result=d.revision===0 ? await run(db,
    "INSERT INTO practice_sequence_drafts(id,name,trigger_key,steps_json) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING",d.id,...values)
    : await run(db,`UPDATE practice_sequence_drafts SET name=?,trigger_key=?,steps_json=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP
         WHERE id=? AND revision=?`,...values,d.id,d.revision);
  return result?.meta?.changes===1;
}
