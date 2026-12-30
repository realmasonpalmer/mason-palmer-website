// The words a Plan of Care deck takes from one intake form. Nothing about the client comes from
// anywhere else. The slides themselves live in the Google Slides template.
import {readV3} from "./intake-questions.mjs";
import {PROGRAMS} from "./content-curriculum.mjs";

// Map each older intake form version's answers to the deck's fields.
const fieldsByVersion={
 1:{priority:0,outcome:3,why:4},
 2:{priority:0,outcome:4,why:5},
};
const clip=(s,n)=>{s=String(s||"").replace(/\s+/g," ").trim();return s.length>n?s.slice(0,n).replace(/\s+\S*$/,"")+"…":s;};
// Fix names typed in all caps or all lowercase. Mixed case (McKenna) and two-letter initials (TJ) stay as typed.
const nameCase=s=>(s===s.toUpperCase()&&s.length>2)||s===s.toLowerCase()?s.toLowerCase().replace(/(^|[-'’])\p{L}/gu,x=>x.toUpperCase()):s;

export function planOfCareFields(row){
 const first=nameCase(clip(String(row?.name||"").trim().split(/\s+/)[0],40));
 if(row?.version===3){
  const a=readV3(row.answers);if(!a)return null;
  const [pattern,,outcome,why]=a.goals.map(g=>clip(g,200));
  return {first,issues:a.issues.filter(x=>x.area).map(x=>({area:clip(x.area,90),score:x.score})),pattern,outcome,why};
 }
 const map=fieldsByVersion[row?.version];
 let answers=[];try{answers=JSON.parse(row?.answers||"[]");}catch{}
 if(!map||!Array.isArray(answers))return null;
 const priority=clip(answers[map.priority],90);
 return {first,issues:priority?[{area:priority,score:null}]:[],pattern:"",outcome:clip(answers[map.outcome],200),why:clip(answers[map.why],200)};
}
// Only when the intake clearly points one way. Otherwise the title names no area.
const programFor=text=>{
 const back=/\b(back|hips?|glutes?|sacrum|sciatica)\b/i.test(text.replace(/\bupper back\b/gi,"")),neck=/\b(neck|shoulders?|upper back|traps?)\b/i.test(text);
 return back===neck?"":back?"lower_back":"neck_shoulders";
};
// What replaces each {{tag}} in the template. An empty tag takes its text box off the slide.
export function deckTags(row){
 const f=planOfCareFields(row);
 if(!f)return null;
 const program=PROGRAMS[programFor(f.issues.map(x=>x.area).join(" "))],scored=f.issues.filter(x=>x.score);
 return {
  first_name:f.first||"Hello",
  program_title:"Your "+(program?program.label+" ":"")+"Program",
  goal:f.outcome,why:f.why,
  main_area:f.issues[0]?.area||"",score:f.issues[0]?.score?String(f.issues[0].score):"",
  pattern:f.pattern,
  starting_point:scored.map(x=>x.score+"/10 "+x.area).join("\n")||"We’ll find your start point.",
  goal_short:f.outcome||"Move through your day with ease.",
 };
}
