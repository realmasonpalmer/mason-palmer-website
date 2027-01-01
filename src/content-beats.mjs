// Split a source transcript into the beats a remake has to keep, then check
// that the new script still has those beats in the same order and length.
const text=v=>typeof v==="string"?v.trim():"";
const clean=s=>text(s).replace(/\[(?:music|applause|laughter)\]/gi," ").replace(/[♪♫]/g," ").replace(/\s+/g," ").trim();
export const words=s=>clean(s).split(/\s+/).filter(Boolean);
const STAMP=/(?:^|\n)\s*(?:\[)?(?:\d{1,2}:)?\d{1,2}:\d{2}(?:\s*[-–]\s*(?:\d{1,2}:)?\d{1,2}(?::\d{2})?s?)?(?:\])?\s*/g;
const RANGE=/\[(?:\d+\s*[-–]\s*\d+s|CTA)\]\s*/gi;

function splitStamped(raw){
 const marks=[...raw.matchAll(STAMP)];
 if(marks.length<2)return [];
 const out=[];
 for(let i=0;i<marks.length;i++){
  const start=marks[i].index+marks[i][0].length,end=i+1<marks.length?marks[i+1].index:raw.length;
  const line=clean(raw.slice(start,end).replace(RANGE," "));
  if(line)out.push(line);
 }
 return out;
}
function splitSentences(raw){
 const parts=clean(raw).split(/(?<=[.!?])\s+(?=[A-Z0-9“"'])/).map(clean).filter(Boolean);
 return parts.length?parts:[clean(raw)].filter(Boolean);
}
export function splitBeats(transcript){
 const raw=text(transcript).replace(/\r\n/g,"\n");
 if(!raw)return [];
 const stamped=splitStamped(raw);
 if(stamped.length>=2)return stamped.map((line,i)=>({n:i+1,text:line,words:words(line).length}));
 const ranged=raw.split(RANGE).map(clean).filter(Boolean);
 if(ranged.length>=2&&/\[(?:\d+\s*[-–]\s*\d+s|CTA)\]/i.test(raw))return ranged.map((line,i)=>({n:i+1,text:line,words:words(line).length}));
 const lines=raw.split("\n").map(clean).filter(Boolean);
 const spoken=lines.length>=2?lines:splitSentences(raw);
 return spoken.map((line,i)=>({n:i+1,text:line,words:words(line).length}));
}
export function scriptLines(script){
 return text(script).replace(/\r\n/g,"\n").split("\n").map(clean).filter(Boolean);
}
const closeEnough=(want,got)=>{
 if(want<=4)return got>=1&&got<=want+6;
 return got>=Math.max(1,Math.floor(want*0.45))&&got<=Math.ceil(want*1.75);
};
const STOP=new Set("about after again also and are because been before being but can does for from have into just like make more now that the their them then there these they this through want was were what when where which while with would you your".split(" "));
const stems=s=>[...new Set((clean(s).toLowerCase().match(/[a-z]{4,}/g)||[]).filter(w=>!STOP.has(w)).map(w=>w.replace(/(ings?|ed|es|s)$/,"")))];
export function ideaKept(idea,script){
 const want=stems(idea);
 if(want.length<2)return true;
 const got=new Set(stems(script)),hay=clean(script).toLowerCase();
 const hits=want.filter(w=>got.has(w)||hay.includes(w)).length;
 return hits>=Math.min(3,Math.max(1,Math.ceil(want.length*0.25)));
}
const numbers=s=>[...clean(s).matchAll(/\d+(?:\.\d+)?/g)].map(m=>m[0]);
export function noInventedNumbers(script,idea,transcript){
 const allowed=new Set([...numbers(idea),...numbers(transcript)]);
 return numbers(script).every(n=>allowed.has(n));
}
export function checkBeats({script,visual,beats,idea="",transcript=""}){
 const lines=scriptLines(script),problems=[];
 if(!beats.length)problems.push("The original transcript had no beats to follow.");
 if(lines.length!==beats.length)problems.push(`The script has ${lines.length} lines, and the original has ${beats.length} beats.`);
 for(let i=0;i<Math.min(lines.length,beats.length);i++){
  if(!closeEnough(beats[i].words,words(lines[i]).length))problems.push(`Line ${i+1} is ${words(lines[i]).length} words, and the original beat is ${beats[i].words}.`);
 }
 if(idea&&!ideaKept(idea,script))problems.push("The script dropped Mason’s idea.");
 if(!noInventedNumbers(script,idea,transcript))problems.push("The script added a number that was not in the idea or the original.");
 return {ok:!problems.length,problems,lines};
}
export function beatMapText(beats){
 return beats.map(b=>`${b.n}. (${b.words} words) ${b.text}`).join("\n");
}
export function alignVisual(visual,beats,lines){
 const shots=scriptLines(visual);
 if(shots.length===beats.length)return shots.join("\n");
 return beats.map((b,i)=>shots[i]||`Beat ${b.n}: ${lines[i]||b.text}`).join("\n");
}
