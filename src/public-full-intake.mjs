import {cleanIssues,issueQuestion,questionsV3,readV3} from "./intake-questions.mjs";
import {fullIntakeBlank} from "./admin-full-intake.mjs";
export const intakeVersion=3;
const questionSets={1:["What brought you in, and why now?","How is your discomfort affecting your daily life or limiting what you can do?","What have you already tried, and what helped?","If your condition improved over the next 90 days, what would you be able to do again?","Why would achieving that outcome matter to you right now?"],2:["What’s your top priority? Name the one area or issue you most want fixed.","What brought you in, and why now?","How is it affecting your daily life or limiting what you can do?","What have you already tried, and what helped?","If it improved over the next 90 days, what would you be able to do again?","Why does that matter to you right now?"],3:questionsV3};
const limit=65536;
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const clean=(x,n)=>typeof x==="string"&&x.trim().length<=n?x.trim():null;
const nameKey=x=>String(x??"").normalize("NFC").trim().replace(/\s+/g," ").toLowerCase();
export function parseFullIntake(input,phone){
 if(!input||!idPattern.test(input.id||"")||![1,2,3].includes(input.version)||input.agreed!==true)return null;
 const name=clean(input.name,100),email=clean(input.email,254)?.toLowerCase(),number=phone(input.phone),date=clean(input.date,80);
 if(!name||!email||!/^\S+@[^@\s]+\.[^@\s]+$/.test(email)||email.split("@").length!==2||!number||date===null)return null;
 if(!Array.isArray(input.goals)||input.goals.length!==questionSets[input.version].length)return null;
 const goals=input.goals.map(x=>clean(x,1500));
 if(goals.includes(null))return null;
 const issues=input.version===3?cleanIssues(input.issues):undefined;
 if(issues===null)return null;
 const s=input.signature;
 let signature;
 if(s?.mode==="type"&&clean(s.value,100))signature={mode:"type",value:clean(s.value,100)};
 if(s?.mode==="draw"&&Array.isArray(s.value)&&s.value.length&&s.value.length<=80){
  let total=0;
  if(!s.value.every(line=>Array.isArray(line)&&line.length>=2&&(total+=line.length)<=2500&&line.every(p=>Array.isArray(p)&&p.length===2&&p.every(x=>Number.isInteger(x)&&x>=0&&x<=1000))))return null;
  if(!s.value.some(line=>line.some(([x,y])=>x!==line[0][0]||y!==line[0][1])))return null;
  signature={mode:"draw",value:s.value};
 }
 return signature?{id:input.id,version:input.version,name,email,phone:number,date,goals:issues?{issues,goals}:goals,signature}:null;
}
export async function matchFullIntake(db,data,loadContact){
 const {results=[]}=await db.prepare("SELECT id,name FROM clients WHERE lower(email)=? LIMIT 2").bind(data.email).all();
 if(results.length!==1||nameKey(results[0].name)!==nameKey(data.name))return null;
 const contact=await loadContact(db,"client",results[0].id);
 return contact?.phone===data.phone?results[0].id:null;
}
export const createFullIntakeTable=`CREATE TABLE IF NOT EXISTS practice_full_intakes(
 id TEXT PRIMARY KEY, client_id TEXT REFERENCES clients(id), submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 version INTEGER NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, appointment_date TEXT NOT NULL,
 answers TEXT NOT NULL, signature TEXT NOT NULL)`;
const existing=db=>db.prepare("SELECT 1 AS present FROM sqlite_schema WHERE type='table' AND name='practice_full_intakes'").first();
export async function readFullIntakes(db,clientId=null){
 if(!(await existing(db))?.present)return [];
 const query=db.prepare(`SELECT id,name,email,phone,appointment_date,submitted_at,version,answers,signature FROM practice_full_intakes
 WHERE ${clientId?"client_id=?":"client_id IS NULL"} ORDER BY submitted_at DESC,id DESC LIMIT 50`);
 const {results}=await (clientId?query.bind(clientId):query).all();
 return results||[];
}
// Matched intakes, newest first, without answers: enough to list their slide decks.
export async function readMatchedIntakes(db){
 if(!(await existing(db))?.present)return [];
 const {results}=await db.prepare(`SELECT i.id,i.submitted_at,c.id AS client_id,c.name FROM practice_full_intakes i
 JOIN clients c ON c.id=i.client_id WHERE i.version IN (1,2,3) ORDER BY i.submitted_at DESC,i.id DESC LIMIT 50`).all();
 return results||[];
}
const reply=(error,status)=>Response.json(error?{error}:{ok:true},{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
const unavailable="The form couldn’t be saved. Your answers are still here. Please try again.";
const sameOriginJson=(req,origin)=>req.headers.get("Origin")===origin&&!["same-site","cross-site"].includes(req.headers.get("Sec-Fetch-Site"))&&/^application\/json(?:;|$)/i.test(req.headers.get("Content-Type")||"");
// Which of these clients already have a full intake on their record.
export async function clientsWithFullIntake(db){
 if(!(await existing(db))?.present)return new Set();
 const {results}=await db.prepare("SELECT DISTINCT client_id FROM practice_full_intakes WHERE client_id IS NOT NULL").bind().all();
 return new Set((results||[]).map(r=>r.client_id));
}
// Staff opened this form from an appointment, so the client is already known:
// save to that record even when the client corrects their contact details.
export async function saveClientFullIntake(req,db,{origin,phone,clientId}){
 if(!sameOriginJson(req,origin))return reply("Not found.",404);
 try{return await storeFullIntake(req,db,phone,()=>clientId);}catch{return reply(unavailable,503);}
}
export async function fullIntakePublic(req,env,{origin,phone,loadContact}){
 const url=new URL(req.url);
 if(url.origin!==origin)return reply("Not found.",404);
 if(["GET","HEAD"].includes(req.method)&&/^\/intake\/?$/.test(url.pathname))return fullIntakeBlank(req,{publicForm:true});
 if(url.pathname!=="/api/intake"||req.method!=="POST")return reply("Not found.",404);
 if(!sameOriginJson(req,origin))return reply("Not found.",404);
 try{
  if(!env.PRACTICE_DB||!env.FULL_INTAKE_RATE)return reply(unavailable,503);
  if(!(await env.FULL_INTAKE_RATE.limit({key:req.headers.get("CF-Connecting-IP")||"unknown"})).success)return reply("Too many tries. Please wait a minute and try again.",429);
  return await storeFullIntake(req,env.PRACTICE_DB,phone,data=>matchFullIntake(env.PRACTICE_DB,data,loadContact));
 }catch{return reply(unavailable,503);}
}
async function storeFullIntake(req,db,phone,findClient){
  if(!req.body)return reply("Invalid form.",400);
  const reader=req.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
  let size=0,text="";
  try{
   for(;;){
    const {value,done}=await reader.read();
    if(done)break;
    size+=value.length;
    if(size>limit){await reader.cancel();return reply("Your form is too large to save.",413);}
    text+=decoder.decode(value,{stream:true});
   }
   text+=decoder.decode();
  }catch{return reply("Invalid form.",400);}
  let b;try{b=JSON.parse(text);}catch{return reply("Invalid form.",400);}
  const data=parseFullIntake(b,phone);
  if(!data||b.company)return reply("Check your contact details and add your signature.",400);
  const clientId=await findClient(data);
  if(!(await existing(db))?.present)await db.prepare(createFullIntakeTable).run();
  await db.prepare(`INSERT INTO practice_full_intakes(id,client_id,version,name,email,phone,appointment_date,answers,signature)
    VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`)
   .bind(data.id,clientId,data.version,data.name,data.email,data.phone,data.date,JSON.stringify(data.goals),JSON.stringify(data.signature)).run();
  return reply(null,200);
}
export function renderFullIntakes(rows,{esc,when,planHref,matchControl,openNewest=false}){
 return rows.map((r,i)=>{
  const questions=[1,2,3].includes(r.version)?questionSets[r.version]:null;
  if(!questions)return "";
  const v3=r.version===3?readV3(r.answers):null;
  if(r.version===3&&!v3)return "";
  let goals,s;try{goals=v3?v3.goals:JSON.parse(r.answers);s=JSON.parse(r.signature);}catch{return "";}
  if(!Array.isArray(goals)||goals.length!==questions.length||!s)return "";
  const signature=s.mode==="type"?esc(s.value):Array.isArray(s.value)?'<svg role="img" aria-label="Drawn signature" viewBox="0 0 1000 1000" preserveAspectRatio="none" width="230" height="105"><g fill="none" stroke="currentColor" stroke-width="12" stroke-linecap="round" stroke-linejoin="round">'+s.value.filter(Array.isArray).map(line=>'<polyline points="'+line.filter(p=>Array.isArray(p)&&p.length===2&&p.every(x=>Number.isInteger(x)&&x>=0&&x<=1000)).map(p=>p.join(",")).join(" ")+'"/>').join("")+'</g></svg>':"";
  return '<li><details'+(openNewest&&i===0?' open':'')+'><summary>Full intake form · '+esc(r.name)+' · '+esc(when(r.submitted_at))+'</summary><p>'+esc(r.email)+' · '+esc(r.phone)+'</p>'+
   (r.appointment_date?'<p>Appointment: '+esc(r.appointment_date)+'</p>':"")+'<dl class="intake-list">'+(v3?'<dt>'+esc(issueQuestion)+'</dt><dd>'+(v3.issues.map(x=>esc(x.area||"Area not named")+(x.score?' · <strong>'+x.score+'/10</strong>':"")).join("<br>")||"Not answered")+'</dd>':"")+goals.map((g,i)=>'<dt>'+esc(questions[i])+'</dt><dd>'+esc(g||"Not answered")+'</dd>').join("")+
   '</dl><p>Public intake · consent and limited release signed · form v'+r.version+'</p>'+'<div>'+signature+'</div></details>'+(planHref?'<p><a class="primary" target="_blank" rel="noopener" href="'+esc(planHref(r))+'">Open slide deck</a></p>':"")+(matchControl?matchControl(r):"")+'</li>';
 }).join("");
}
