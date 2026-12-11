// Instagram B2C prospect list. Scheduled jobs research and draft; the owner
// does every like, comment and DM by hand and taps Done here.
// Owner-only: every route sits behind adminIdentity (Cloudflare Access).
import {signAdminForm,verifyAdminForm,safeAdminPost} from "./admin-action-forms.mjs";
import {pipelineStyles,pipelineScript,typeTabs,leadFinder} from "./admin-lead-pipelines.mjs";
import {taskAttr,taskName} from "./next-task.mjs";

export const IG_STAGES=[
 ["new","New"],["liked","Liked + followed"],["commented","Commented"],["dmed","DMed"],
 ["followed_up","Followed up"],["replied","Replied"],["booked","Booked"],["client","Client"],["not_now","Not now"]];
const STAGE_SET=new Set(IG_STAGES.map(x=>x[0]));
export const IG_CAPS={like:25,comment:15,dm:15,followup:15};
const TEXT_FIELDS={display_name:80,source:200,niche:40,pain_signal:300,angle:300,comment_1:300,comment_2:300,
 dm_draft:600,followup_draft:600,their_reply:1000,reply_draft:600,notes:1000};
const URL_FIELDS=["comment_1_post","comment_2_post"];
const e=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);

const SCHEMA=[
 `CREATE TABLE IF NOT EXISTS practice_instagram_leads (handle TEXT PRIMARY KEY NOT NULL, display_name TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT '', niche TEXT NOT NULL DEFAULT '', pain_signal TEXT NOT NULL DEFAULT '', score INTEGER NOT NULL DEFAULT 0 CHECK(score BETWEEN 0 AND 5), angle TEXT NOT NULL DEFAULT '', comment_1 TEXT NOT NULL DEFAULT '', comment_1_post TEXT NOT NULL DEFAULT '', comment_2 TEXT NOT NULL DEFAULT '', comment_2_post TEXT NOT NULL DEFAULT '', dm_draft TEXT NOT NULL DEFAULT '', followup_draft TEXT NOT NULL DEFAULT '', their_reply TEXT NOT NULL DEFAULT '', reply_draft TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '', stage TEXT NOT NULL DEFAULT 'new' CHECK(stage IN ('new','liked','commented','dmed','followed_up','replied','booked','client','not_now')), last_touch_at TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
 `CREATE INDEX IF NOT EXISTS practice_instagram_leads_stage ON practice_instagram_leads(stage,score DESC,created_at)`,
 `CREATE TABLE IF NOT EXISTS practice_instagram_lead_events (id INTEGER PRIMARY KEY AUTOINCREMENT, handle TEXT NOT NULL, stage TEXT NOT NULL, at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
 `CREATE INDEX IF NOT EXISTS practice_instagram_lead_events_at ON practice_instagram_lead_events(at)`];
const ready=new WeakMap();
// warm = they already engaged with Mason (liked his post), so they skip straight to the DM list.
async function init(db){
 await db.batch(SCHEMA.map(s=>db.prepare(s)));
 for(const col of ["warm INTEGER NOT NULL DEFAULT 0","phone TEXT NOT NULL DEFAULT ''","email TEXT NOT NULL DEFAULT ''"]){
  try{await db.prepare("ALTER TABLE practice_instagram_leads ADD COLUMN "+col).bind().run();}
  catch(err){if(!/duplicate column/i.test(String(err?.message||err)))throw err;}
 }
}
export async function ensureInstagramTables(db){
 if(!ready.has(db))ready.set(db,init(db).catch(err=>{ready.delete(db);throw err;}));
 return ready.get(db);
}

// ---------- validation ----------
export function cleanHandle(v){
 if(typeof v!=="string")return null;
 let s=v.trim().toLowerCase();
 const m=/^https:\/\/(?:www\.)?instagram\.com\/([a-z0-9._]{1,30})\/?(?:\?.*)?$/.exec(s);
 if(m)s=m[1];
 s=s.replace(/^@/,"");
 return /^[a-z0-9._]{1,30}$/.test(s)?s:null;
}
const text=(v,max)=>v===undefined?undefined:typeof v==="string"&&v.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v)?v.trim():null;
function postUrl(v){
 if(v===undefined)return undefined;
 if(v==="")return "";
 if(typeof v!=="string"||v.length>300)return null;
 try{const u=new URL(v.trim());return u.protocol==="https:"&&/^(?:www\.)?instagram\.com$/.test(u.hostname)?u.origin+u.pathname:null;}catch{return null;}
}
// Returns {handle, fields} or null. `isImport` requires a handle only; every other key must be known.
export function parseLead(x,isImport){
 if(!x||typeof x!=="object"||Array.isArray(x))return null;
 const known=new Set(["handle",...Object.keys(TEXT_FIELDS),...URL_FIELDS,"score","stage","warm"]);
 if(Object.keys(x).some(k=>!known.has(k)))return null;
 const handle=cleanHandle(x.handle);
 if(!handle)return null;
 const fields={};
 for(const [k,max] of Object.entries(TEXT_FIELDS)){const v=text(x[k],max);if(v===null)return null;if(v!==undefined)fields[k]=v;}
 for(const k of URL_FIELDS){const v=postUrl(x[k]);if(v===null)return null;if(v!==undefined)fields[k]=v;}
 if(x.warm!==undefined){if(typeof x.warm!=="boolean")return null;fields.warm=x.warm?1:0;}
 if(x.score!==undefined){if(!Number.isInteger(x.score)||x.score<0||x.score>5)return null;fields.score=x.score;}
 if(x.stage!==undefined){if(!STAGE_SET.has(x.stage)||(isImport&&x.stage!=="new"))return null;fields.stage=x.stage;}
 return {handle,fields};
}

// ---------- time ----------
const pacific=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"});
const asDate=s=>{if(!s)return null;const d=new Date(/Z|[+-]\d\d:\d\d$/.test(s)?s:s.replace(" ","T")+"Z");return isNaN(d)?null:d;};
export const pacificDay=d=>pacific.format(d);
const daysBetween=(a,b)=>Math.round((Date.parse(b+"T00:00:00Z")-Date.parse(a+"T00:00:00Z"))/86400000);

// ---------- queue ----------
// Pure function so it can be tested: which leads to touch today, in order, within the caps.
export function buildQueue(rows,events,now=new Date()){
 const today=pacificDay(now);
 const doneToday={like:0,comment:0,dm:0,followup:0};
 const map={liked:"like",commented:"comment",dmed:"dm",followed_up:"followup"};
 for(const ev of events){const d=asDate(ev.at);if(d&&pacificDay(d)===today&&map[ev.stage])doneToday[map[ev.stage]]++;}
 const age=r=>{const d=asDate(r.last_touch_at);return d?daysBetween(pacificDay(d),today):999;};
 const byScore=(a,b)=>(b.score-a.score)||String(a.created_at).localeCompare(String(b.created_at));
 const pick=(key,list)=>list.sort(byScore).slice(0,Math.max(0,IG_CAPS[key]-doneToday[key]));
 return {
  today,doneToday,
  like:pick("like",rows.filter(r=>r.stage==="new"&&!r.warm&&r.score>=3&&r.dm_draft&&r.comment_1)),
  comment:pick("comment",rows.filter(r=>r.stage==="liked"&&age(r)>=1)),
  dm:pick("dm",rows.filter(r=>(r.stage==="commented"&&age(r)>=1)||(r.stage==="new"&&r.warm&&r.dm_draft)).map(r=>({...r,score:r.warm?r.score+10:r.score}))).map(r=>r.warm?{...r,score:r.score-10}:r),
  followup:pick("followup",rows.filter(r=>r.stage==="dmed"&&age(r)>=3&&r.followup_draft)),
  replies:rows.filter(r=>r.stage==="replied").sort(byScore),
 };
}

// ---------- JSON API for scheduled jobs (called same-origin from an admin tab) ----------
const json=(status,body)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
const COLS="warm,phone,email,handle,display_name,source,niche,pain_signal,score,angle,comment_1,comment_1_post,comment_2,comment_2_post,dm_draft,followup_draft,their_reply,reply_draft,notes,stage,last_touch_at,created_at,updated_at";
async function readJSON(req){
 const raw=await req.text();
 if(raw.length>120_000)return {error:413};
 try{return {data:JSON.parse(raw)};}catch{return {error:400};}
}
export async function instagramApi(req,env,origin){
 const db=env.PRACTICE_DB;
 if(!db)return json(503,{error:"Database unavailable"});
 await ensureInstagramTables(db);
 const u=new URL(req.url);
 if(req.method==="GET"&&u.pathname==="/admin/api/instagram/leads"){
  const stage=u.searchParams.get("stage"), limit=Math.min(500,Math.max(1,Number(u.searchParams.get("limit"))||200));
  const needsDrafts=u.searchParams.get("needs_drafts")==="1";
  if(stage&&!STAGE_SET.has(stage))return json(400,{error:"Unknown stage"});
  const where=[],args=[];
  if(stage){where.push("stage=?");args.push(stage);}
  if(needsDrafts)where.push("(dm_draft='' OR comment_1='')");
  const {results=[]}=await db.prepare(`SELECT ${COLS} FROM practice_instagram_leads ${where.length?"WHERE "+where.join(" AND "):""} ORDER BY created_at DESC LIMIT ${limit}`).bind(...args).all();
  return json(200,{leads:results});
 }
 if(req.method==="GET"&&u.pathname==="/admin/api/instagram/handles"){
  const {results=[]}=await db.prepare("SELECT handle FROM practice_instagram_leads").bind().all();
  return json(200,{handles:results.map(r=>r.handle)});
 }
 if(req.method==="GET"&&u.pathname==="/admin/api/instagram/stats"){
  const days=Math.min(90,Math.max(1,Number(u.searchParams.get("days"))||7));
  const {results:ev=[]}=await db.prepare("SELECT e.stage,e.at,l.niche FROM practice_instagram_lead_events e LEFT JOIN practice_instagram_leads l ON l.handle=e.handle WHERE e.at>=datetime('now',?)").bind(`-${days} days`).all();
  const {results:st=[]}=await db.prepare("SELECT stage,niche,COUNT(*) AS n FROM practice_instagram_leads GROUP BY stage,niche").bind().all();
  return json(200,{days,events:ev,totals:st});
 }
 if(req.method==="GET"&&u.pathname==="/admin/api/instagram/queue"){
  const {results:rows=[]}=await db.prepare(`SELECT ${COLS} FROM practice_instagram_leads WHERE stage IN ('new','liked','commented','dmed','replied')`).bind().all();
  const {results:ev=[]}=await db.prepare("SELECT stage,at FROM practice_instagram_lead_events WHERE at>=datetime('now','-2 days')").bind().all();
  const q=buildQueue(rows,ev);
  return json(200,{today:q.today,doneToday:q.doneToday,caps:IG_CAPS,counts:{like:q.like.length,comment:q.comment.length,dm:q.dm.length,followup:q.followup.length,replies:q.replies.length}});
 }
 if(req.method==="POST"&&u.pathname==="/admin/api/instagram/leads"){
  // Same-origin JSON only: a cross-site form cannot send application/json with this Origin.
  if(new URL(req.url).origin!==origin||req.headers.get("Origin")!==origin||!/^application\/json(?:\s*;|$)/i.test(req.headers.get("Content-Type")||"")||["cross-site","same-site"].includes(req.headers.get("Sec-Fetch-Site")))
   return json(403,{error:"Same-origin JSON required"});
  const {data,error}=await readJSON(req);
  if(error)return json(error,{error:"Invalid or oversized JSON"});
  const action=data?.action, list=action==="import"?data.leads:action==="update"?data.updates:null;
  if(!Array.isArray(list)||!list.length||list.length>50)return json(400,{error:"Send action import (leads) or update (updates) with 1-50 items"});
  const parsed=list.map(x=>parseLead(x,action==="import"));
  const bad=parsed.flatMap((x,i)=>x?[]:[i]);
  if(bad.length)return json(400,{error:"Invalid items",rows:bad});
  if(action==="import"){
   const seen=new Set(),stmts=[];
   for(const {handle,fields} of parsed){
    if(seen.has(handle))continue;seen.add(handle);
    const keys=Object.keys(fields).filter(k=>k!=="stage");
    stmts.push(db.prepare(`INSERT INTO practice_instagram_leads(handle${keys.map(k=>","+k).join("")}) VALUES(?${keys.map(()=>",?").join("")}) ON CONFLICT(handle) DO NOTHING`).bind(handle,...keys.map(k=>fields[k])));
   }
   const res=await db.batch(stmts);
   const inserted=res.reduce((n,r)=>n+Number(r?.meta?.changes||0),0);
   return json(200,{ok:true,inserted,skipped:stmts.length-inserted});
  }
  const stmts=[],updateAt=[],missing=[];
  for(const {handle,fields} of parsed){
   const keys=Object.keys(fields);
   if(!keys.length)continue;
   updateAt.push([stmts.length,handle]);
   stmts.push(db.prepare(`UPDATE practice_instagram_leads SET ${keys.map(k=>k+"=?").join(",")},updated_at=CURRENT_TIMESTAMP WHERE handle=?`).bind(...keys.map(k=>fields[k]),handle));
   if(fields.stage)stmts.push(db.prepare("INSERT INTO practice_instagram_lead_events(handle,stage) SELECT ?,? WHERE EXISTS(SELECT 1 FROM practice_instagram_leads WHERE handle=?)").bind(handle,fields.stage,handle));
  }
  const res=stmts.length?await db.batch(stmts):[];
  let updated=0;
  for(const [i,handle] of updateAt){if(Number(res[i]?.meta?.changes||0))updated++;else missing.push(handle);}
  return json(200,{ok:true,updated,missing});
 }
 return json(404,{error:"Not found"});
}

// ---------- owner page ----------
const igLink=h=>`https://www.instagram.com/${encodeURIComponent(h)}/`;
const NEXT={like:"liked",comment:"commented",dm:"dmed",followup:"followed_up"};
async function moveForm(req,handle,stage,label,extra=""){
 const proof=await signAdminForm(req,{action:"ig-move",handle,stage});
 return `<form method="post" action="/admin/leads/instagram" class="ig-act"><input type="hidden" name="proof" value="${e(proof)}">${extra}<button>${e(label)}</button></form>`;
}
const draft=(label,val)=>val?`<div class="ig-draft"><small>${e(label)}</small><textarea readonly rows="3">${e(val)}</textarea><button type="button" data-copy>Copy</button></div>`:"";
const DONE_LABEL={like:"Done: followed + liked",comment:"Done: commented",dm:"Done: DM sent",followup:"Done"};
// Comment drafts with their posts. Some jobs saved them in notes as
// "Post link: <url> (<date>). Comment draft: <text> | ...", so read those too.
export function commentPairs(r){
 const saved=[[r.comment_1,r.comment_1_post],[r.comment_2,r.comment_2_post]].filter(x=>x[0]).map(([comment,post])=>({comment,post:post||""}));
 if(saved.length)return saved;
 return String(r.notes||"").split(" | ").flatMap(part=>{
  const m=/^\s*Post link:\s*(\S+)[^|]*?Comment draft:\s*([\s\S]+)$/.exec(part);
  const post=m&&postUrl(m[1]);
  return post?[{comment:m[2].trim(),post}]:[];
 }).slice(0,2);
}
const out=(href,label)=>`<a href="${e(href)}" target="_blank" rel="noopener">${e(label)}</a>`;
const commentList=r=>commentPairs(r).map((c,i)=>`<div>${c.post?`<p>${out(c.post,"Open post "+(i+1))}</p>`:""}${draft("Comment "+(i+1),c.comment)}</div>`).join("");
// One numbered path per card, in the order to click.
function steps(r,kind){
 const pairs=commentPairs(r);
 const list=[`<strong>${out(igLink(r.handle),"Open profile")}</strong> and follow.`];
 pairs.forEach(c=>list.push(`<strong>${c.post?out(c.post,"Open post"):"Open a recent post"}</strong>, like it, then paste this comment.${draft("Comment",c.comment)}`));
 if(!pairs.length)list.push("Like two recent posts. No comment draft yet.");
 if(kind==="dm")list.push(`<strong>Send the DM.</strong>${draft("DM",r.dm_draft)}`);
 return `<ol class="ig-steps">${list.map(x=>`<li>${x}</li>`).join("")}</ol>`;
}
async function card(req,r,kind){
 const parts=[`<article class="ig-card"${igTask(r,kind)}><h3>${taskName("@"+r.handle)}${r.display_name?` <small>${e(r.display_name)}</small>`:""} <small>· ${e(r.niche||"")} · score ${e(r.score)}</small></h3>`];
 if(r.warm)parts.push(`<p><strong>Warm: ${e(r.source||"engaged with your posts")}</strong></p>`);
 if(r.angle)parts.push(`<p>${e(r.angle)}</p>`);
 const warmDm=kind==="dm"&&r.warm&&r.stage==="new";
 if(kind==="like"||kind==="comment"||warmDm)parts.push(steps(r,kind));
 else if(kind==="dm")parts.push(draft("DM",r.dm_draft));
 if(kind==="followup")parts.push(draft("Follow-up",r.followup_draft));
 if(kind==="reply"){
  if(r.their_reply)parts.push(`<p><small>They said:</small> ${e(r.their_reply)}</p>`);
  parts.push(r.reply_draft?draft("Your reply",r.reply_draft):`<p><small>Reply draft arrives with the 5 PM job.</small></p>`);
 }
 const btns=[];
 if(NEXT[kind])btns.push(await moveForm(req,r.handle,NEXT[kind],DONE_LABEL[kind]));
 if(kind==="like"&&commentPairs(r).length)btns.push(await moveForm(req,r.handle,"commented","Done: followed + commented"));
 if(kind==="dm"||kind==="followup"||kind==="comment")btns.push(await moveForm(req,r.handle,"replied","They replied",`<input name="their_reply" maxlength="1000" placeholder="Paste their reply (optional)">`));
 if(kind==="reply")btns.push(await moveForm(req,r.handle,"replied","Save new reply",`<input name="their_reply" maxlength="1000" placeholder="Paste their latest reply">`));
 btns.push(await moveForm(req,r.handle,"booked","Booked"));
 btns.push(await moveForm(req,r.handle,"not_now","Not now"));
 parts.push(`<div class="ig-btns">${btns.join("")}</div></article>`);
 return parts.join("");
}
export const instagramScript=`document.addEventListener("click",ev=>{const b=ev.target.closest("[data-copy]");if(!b)return;const t=b.parentElement.querySelector("textarea");navigator.clipboard.writeText(t.value).then(()=>{b.textContent="Copied";setTimeout(()=>b.textContent="Copy",1500);},()=>{t.select();});});`;
export const instagramCss=`<style>.ig-card{border:1px solid #ded7ca;border-radius:10px;padding:12px 14px;margin:10px 0;background:#fff}.ig-card h3{margin:0 0 6px;font-size:1.05rem}.ig-draft textarea{width:100%;font:inherit;padding:8px;border:1px solid #ded7ca;border-radius:6px}.ig-draft button{margin-top:4px}.ig-steps{padding-left:1.3rem;margin:8px 0}.ig-steps li{margin:0 0 12px}.ig-btns{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.ig-act{display:flex;gap:6px}.ig-act input[name=their_reply]{min-width:12rem}.ig-stats{display:flex;flex-wrap:wrap;gap:12px}.ig-stats span{background:#f2ece2;border-radius:6px;padding:4px 10px}</style>`;

const IG_VIEWS=[["today","Today"],["list","List"],["kanban","Kanban"]];
const igView=v=>v==="list"||v==="kanban"?v:"today";
const igUrl=view=>"/admin/leads/instagram"+(view==="today"?"":"?view="+view);
const tabs=view=>`<style>${pipelineStyles}.ig-board{grid-template-columns:repeat(${IG_STAGES.length},minmax(202px,1fr))}</style><div class="pipe-toolbar">${typeTabs("instagram",view)}<nav class="pipe-tabs" aria-label="Instagram view">${IG_VIEWS.map(([k,l])=>`<a ${k===view?'aria-current="page" ':""}href="${igUrl(k)}">${l}</a>`).join("")}</nav></div>`;
// Stage picker used by the list and the board. Dragging a card submits the same form.
async function stageForm(req,r,view){
 const proof=await signAdminForm(req,{action:"ig-stage",handle:r.handle});
 return `<form method="post" action="${igUrl(view)}" class="pipe-move"><input type="hidden" name="proof" value="${e(proof)}"><label><span class="pipe-sr">Stage for @${e(r.handle)}</span><select name="stage">${IG_STAGES.map(([k,l])=>`<option value="${k}"${k===r.stage?" selected":""}>${e(l)}</option>`).join("")}</select></label><button>Move</button></form>`;
}
const drafts=r=>(commentPairs(r).length?`<details><summary>Comment drafts</summary>${commentList(r)}</details>`:"")+(r.dm_draft?`<details><summary>DM draft</summary>${draft("DM",r.dm_draft)}</details>`:"");
const igTask=(r,queueTask)=>taskAttr({...r,kind:"instagram",id:r.handle,name:r.display_name||"@"+r.handle,detail:[r.niche,"@"+r.handle].filter(Boolean).join(" · "),queueTask});
async function allLeads(req,db,view){
 const {results:rows=[]}=await db.prepare(`SELECT ${COLS} FROM practice_instagram_leads ORDER BY created_at DESC,handle LIMIT 500`).bind().all();
 const head=`${instagramCss}<h1>Instagram leads</h1>${tabs(view)}${leadFinder(IG_STAGES)}`;
 if(view==="list"){
  const lines=await Promise.all(rows.map(async r=>`<tr${igTask(r)}><td>${taskName("@"+r.handle)}</td><td>${e(r.display_name)}</td><td>${e(r.niche)}</td><td>${e(r.score)}</td><td>${r.warm?"Warm":""}</td><td>${await stageForm(req,r,view)}</td><td>${drafts(r)}</td></tr>`));
  return head+`<div class="table-scroll" tabindex="0" aria-label="Instagram lead list"><table><thead><tr>${["Profile","Name","Niche","Score","Warm","Stage","Draft"].map(t=>`<th scope="col">${t}</th>`).join("")}</tr></thead><tbody>${lines.join("")||'<tr><td colspan="7">No Instagram leads yet.</td></tr>'}</tbody></table></div>`;
 }
 const lanes=await Promise.all(IG_STAGES.map(async([key,label])=>{
  const column=rows.filter(r=>r.stage===key);
  const cards=await Promise.all(column.map(async r=>`<article class="pipe-card" data-lead-card${igTask(r)} draggable="true"><h3>${taskName("@"+r.handle)}</h3><p class="pipe-detail">${e([r.display_name,r.niche,"score "+r.score,r.warm?"warm":""].filter(Boolean).join(" · "))}</p>${drafts(r)}${await stageForm(req,r,view)}</article>`));
  return `<section class="pipe-lane" aria-label="${e(label)}" data-drop-stage="${key}"><h2>${e(label)} <span class="pipe-count">${column.length}</span></h2>${cards.join("")||'<p class="pipe-empty">No leads</p>'}</section>`;
 }));
 return head+`<p class="pipe-help">Drag a card, or choose a stage and select Move.</p><div class="pipe-board ig-board" tabindex="0" aria-label="Instagram Kanban board">${lanes.join("")}</div>`;
}

export async function setInstagramStage(db,handle,stage){
 if(!cleanHandle(handle)||!STAGE_SET.has(stage))return false;
 const touch=["liked","commented","dmed","followed_up"].includes(stage);
 const res=await db.batch([
  db.prepare(`UPDATE practice_instagram_leads SET stage=?,updated_at=CURRENT_TIMESTAMP${touch?",last_touch_at=strftime('%Y-%m-%dT%H:%M:%SZ','now')":""} WHERE handle=?`).bind(stage,handle),
  db.prepare("INSERT INTO practice_instagram_lead_events(handle,stage) SELECT ?,? WHERE EXISTS(SELECT 1 FROM practice_instagram_leads WHERE handle=?)").bind(handle,stage,handle)]);
 return Number(res[0]?.meta?.changes)===1;
}

export async function instagramPage(req,env,origin,render){
 const db=env.PRACTICE_DB;
 if(!db)return render("<h1>Instagram leads</h1><p>Practice records are unavailable.</p>",503);
 await ensureInstagramTables(db);
 const view=igView(new URL(req.url).searchParams.get("view"));
 if(req.method==="POST"){
  if(!safeAdminPost(req,origin)||Number(req.headers.get("Content-Length")||0)>8000)return render("<h1>Instagram leads</h1><p>Form not available.</p>",403);
  const f=new URLSearchParams(await req.text());
  let p=await verifyAdminForm(req,f.get("proof"),"ig-move");
  if(!p){const board=await verifyAdminForm(req,f.get("proof"),"ig-stage");if(board)p={handle:board.handle,stage:f.get("stage")};}
  if(!p||!cleanHandle(p.handle)||!STAGE_SET.has(p.stage))return render('<h1>Instagram leads</h1><p>This form expired. <a href="/admin/leads/instagram">Reload the list</a>.</p>',403);
  const reply=text(f.get("their_reply")||"",1000);
  const touch=["liked","commented","dmed","followed_up"].includes(p.stage);
  const sets=["stage=?","updated_at=CURRENT_TIMESTAMP"],args=[p.stage];
  if(touch)sets.push("last_touch_at=strftime('%Y-%m-%dT%H:%M:%SZ','now')");
  if(reply){sets.push("their_reply=?","reply_draft=''");args.push(reply);}
  await db.batch([
   db.prepare(`UPDATE practice_instagram_leads SET ${sets.join(",")} WHERE handle=?`).bind(...args,p.handle),
   db.prepare("INSERT INTO practice_instagram_lead_events(handle,stage) SELECT ?,? WHERE EXISTS(SELECT 1 FROM practice_instagram_leads WHERE handle=?)").bind(p.handle,p.stage,p.handle)]);
  return new Response(null,{status:303,headers:{Location:igUrl(view),"Cache-Control":"no-store"}});
 }
 if(!["GET","HEAD"].includes(req.method))return render("<h1>Method not allowed</h1>",405);
 if(view!=="today")return render(await allLeads(req,db,view),200,{script:instagramScript+"\n"+pipelineScript});
 const {results:rows=[]}=await db.prepare(`SELECT ${COLS} FROM practice_instagram_leads WHERE stage IN ('new','liked','commented','dmed','replied')`).bind().all();
 const {results:ev=[]}=await db.prepare("SELECT stage,at FROM practice_instagram_lead_events WHERE at>=datetime('now','-2 days')").bind().all();
 const {results:totals=[]}=await db.prepare("SELECT stage,COUNT(*) AS n FROM practice_instagram_leads GROUP BY stage").bind().all();
 const q=buildQueue(rows,ev);
 const count=Object.fromEntries(totals.map(t=>[t.stage,t.n]));
 const section=async(title,kind,list,hint)=>`<section><h2>${e(title)} <small>(${list.length})</small></h2><p><small>${e(hint)}</small></p>${list.length?(await Promise.all(list.map(r=>card(req,r,kind)))).join(""):"<p>Nothing here today.</p>"}</section>`;
 let body=`${instagramCss}<h1>Instagram leads</h1>${tabs("today")}<p>Today (${e(q.today)}): like ${q.doneToday.like}/${IG_CAPS.like} · comment ${q.doneToday.comment}/${IG_CAPS.comment} · DM ${q.doneToday.dm}/${IG_CAPS.dm} · follow-up ${q.doneToday.followup}/${IG_CAPS.followup}. Open each profile on your phone, do the action yourself, then tap Done.</p>
<div class="ig-stats">${IG_STAGES.map(([k,l])=>`<span>${e(l)}: ${count[k]||0}</span>`).join("")}</div>`;
 body+=await section("Replies to answer","reply",q.replies,"Send the reply, then mark Booked or Not now.");
 body+=await section("1. Like and follow","like",q.like,"Follow the numbered steps. Day 1.");
 body+=await section("2. Comment","comment",q.comment,"Open the post, paste the comment. Day 2.");
 body+=await section("3. DM","dm",q.dm,"Warm leads first: follow, comment, then DM. Tweak a word so it sounds like you.");
 body+=await section("4. Follow up","followup",q.followup,"One nudge, 3+ days after the DM.");
 return render(body,200,{script:instagramScript+"\n"+pipelineScript});
}

// Leads added by hand in Admin or by a job through the B2C/Facebook routes with an
// Instagram source. They go to the Instagram funnel, keyed by profile handle.
// Returns {inserted, skipped} or null when a lead has no usable Instagram profile.
export async function addInstagramLeads(db,leads){
 await ensureInstagramTables(db);
 const rows=leads.map(x=>({handle:cleanHandle(x.instagram_url||x.handle||""),name:[x.first,x.last].filter(Boolean).join(" "),warm:x.source==="admin-instagram-engaged"?1:0}));
 if(rows.some(r=>!r.handle))return null;
 const res=await db.batch(rows.map(r=>db.prepare("INSERT INTO practice_instagram_leads(handle,display_name,source,warm) VALUES(?,?,?,?) ON CONFLICT(handle) DO NOTHING").bind(r.handle,r.name,r.warm?"added by hand":"",r.warm)));
 const inserted=res.reduce((n,r)=>n+Number(r?.meta?.changes||0),0);
 return {inserted,skipped:rows.length-inserted};
}
