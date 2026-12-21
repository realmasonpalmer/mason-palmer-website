// Version 3 covers the client's side of a SOAP note: where and how strong, history and pattern, function, goal, motivation.
// Only discomfort is scored. Order matters: the stored answers are [pattern, impact, outcome, why].
export const maxIssues=3;
export const issueQuestion="Where do you feel discomfort, and how strong has it been this past week?";
export const questionsV3=Object.freeze([
 "When did it start, and what makes it better or worse?",
 "What has it made harder, or stopped you from doing?",
 "If your body felt its best 90 days from now, what would you do first?",
 "Why does that matter to you now?",
]);
export const motivationQuestion="Everyone needs a \"why\", what keeps you going when things are tough, and what keeps you going?";
const isScore=x=>Number.isInteger(x)&&x>=1&&x<=10;
export function cleanIssues(list){
 if(!Array.isArray(list)||list.length>maxIssues)return null;
 const out=[];
 for(const x of list){
  if(!x||typeof x.area!=="string"||x.area.trim().length>120||!(x.score===null||isScore(x.score)))return null;
  const area=x.area.trim().replace(/\s+/g," ");
  if(area||x.score!==null)out.push({area,score:x.score});
 }
 return out;
}
// Stored answers are read defensively: anything unexpected returns null.
export function readV3(text){
 try{
  const a=JSON.parse(text),issues=cleanIssues(a?.issues);
  return issues&&Array.isArray(a.goals)&&a.goals.length===questionsV3.length&&a.goals.every(g=>typeof g==="string")?{issues,goals:a.goals}:null;
 }catch{return null;}
}
