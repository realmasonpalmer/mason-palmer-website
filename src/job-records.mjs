// Everything the scheduled jobs used to print to Google Sheets: content research,
// scripts, Facebook outreach and daily counts. Jobs write through /api/leads
// (segment=records); the owner reads it on /admin/content and
// /admin/leads/facebook/messages. Owner pages sit behind adminIdentity.
import {signAdminForm,verifyAdminForm,safeAdminPost} from "./admin-action-forms.mjs";
import {pipelineStyles,pipelineScript,typeTabs,facebookUrl} from "./admin-lead-pipelines.mjs";

export const KINDS=Object.freeze(["script","hook","video","creator","performance","run","brief","config","outreach","engaged","volume"]);
export const SCRIPT_STAGES=[["DRAFT","Draft"],["NEEDS REVISION","Needs revision"],["READY TO FILM","Ready to film"],["FILMED","Filmed"],["PUBLISHED","Published"]];
const e=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const json=(status,body)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});

const ready=new WeakMap();
export async function ensureRecordTables(db){
 if(!ready.has(db))ready.set(db,db.batch([db.prepare("CREATE TABLE IF NOT EXISTS practice_job_records (kind TEXT NOT NULL, key TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(kind,key))")]).catch(err=>{ready.delete(db);throw err;}));
 return ready.get(db);
}
async function load(db,kind){
 const {results=[]}=await db.prepare("SELECT key,data,created_at,updated_at FROM practice_job_records WHERE kind=? ORDER BY created_at DESC,key DESC LIMIT 2000").bind(kind).all();
 return results.map(r=>({...JSON.parse(r.data),key:r.key,created_at:r.created_at,updated_at:r.updated_at}));
}
// Returns {key,fields} or null. Field names are lowercase_with_underscores.
function parseItem(x){
 if(!x||typeof x!=="object"||Array.isArray(x))return null;
 const {key,created_at,updated_at,...fields}=x;
 if(typeof key!=="string"||!key.trim()||key.length>200)return null;
 const entries=Object.entries(fields);
 if(entries.length>60)return null;
 for(const [name,v] of entries){
  if(!/^[a-z0-9_]{1,60}$/.test(name))return null;
  if(!["string","number","boolean"].includes(typeof v)||String(v).length>8000)return null;
 }
 return {key:key.trim(),fields};
}
// New fields merge over old ones, so a job can update just a status.
async function save(db,kind,{key,fields}){
 const {results=[]}=await db.prepare("SELECT data FROM practice_job_records WHERE kind=? AND key=?").bind(kind,key).all();
 const data=JSON.stringify({...(results[0]?JSON.parse(results[0].data):{}),...fields});
 await db.prepare("INSERT INTO practice_job_records(kind,key,data) VALUES(?,?,?) ON CONFLICT(kind,key) DO UPDATE SET data=excluded.data,updated_at=CURRENT_TIMESTAMP").bind(kind,key,data).run();
}
export async function recordsList(db,params){
 const kind=params.get("kind");
 if(!KINDS.includes(kind))return json(400,{error:"kind must be one of "+KINDS.join(", ")});
 await ensureRecordTables(db);
 const status=params.get("status"),key=params.get("key");
 const limit=Math.min(500,Math.max(1,Number(params.get("limit"))||100)),offset=Math.max(0,Math.floor(Number(params.get("offset"))||0));
 let items=await load(db,kind);
 if(status)items=items.filter(x=>x.status===status);
 if(key)items=items.filter(x=>x.key===key);
 return json(200,{items:items.slice(offset,offset+limit),total:items.length});
}
export async function recordsUpsert(db,{kind,action,items}){
 if(!KINDS.includes(kind))return json(400,{error:"kind must be one of "+KINDS.join(", ")});
 if(action!=="upsert"||!Array.isArray(items)||!items.length||items.length>25)return json(400,{error:"Send action upsert with 1-25 items"});
 const parsed=items.map(parseItem);
 const bad=parsed.flatMap((x,i)=>x?[]:[i+1]);
 if(bad.length)return json(400,{error:"Invalid fields",rows:bad});
 await ensureRecordTables(db);
 for(const item of parsed)await save(db,kind,item);
 return json(200,{ok:true,saved:parsed.length});
}

// ---------- owner pages ----------
const TABS=[["scripts","Scripts"],["hooks","Hooks","hook"],["videos","Videos","video"],["creators","Creators","creator"],["results","Results","performance"],["runs","Job log","run"],["brief","Brief","brief"],["settings","Settings","config"]];
const css=`<style>${pipelineStyles}
.rec-board{grid-template-columns:repeat(${SCRIPT_STAGES.length},minmax(230px,1fr))}
.rec-table td{font-size:.84rem;max-width:22rem}.rec-text{white-space:pre-wrap;font-size:.84rem}
.rec-card summary{cursor:pointer;font-weight:650;font-size:.85rem}.rec-card dt{font-weight:650;font-size:.75rem;margin-top:.5rem}.rec-card dd{margin:0}
.rec-link input{width:100%;font-size:.75rem}.rec-link button{font-size:.75rem;padding:.26rem .4rem}</style>`;
const label=name=>name.replace(/_/g," ").replace(/^./,c=>c.toUpperCase());
function show(v){
 const s=String(v??"");
 if(/^https:\/\/[^\s]+$/.test(s))return `<a href="${e(s)}" target="_blank" rel="noopener">Open</a>`;
 return e(s);
}
function table(rows,name,empty){
 if(!rows.length)return `<p class="pipe-empty">${e(empty)}</p>`;
 const cols=[...new Set(rows.flatMap(r=>Object.keys(r)))].filter(c=>!["key","created_at","updated_at"].includes(c));
 return `<div class="table-scroll" tabindex="0" aria-label="${e(name)}"><table class="rec-table"><thead><tr>${cols.map(c=>`<th scope="col">${e(label(c))}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${cols.map(c=>`<td>${show(r[c])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
const stageOf=r=>SCRIPT_STAGES.some(([k])=>k===r.status)?r.status:"DRAFT";
const MAIN=["title","spoken_hook","on_screen_hook","status","key","created_at","updated_at","published_url"];
async function scriptCard(req,r){
 const proof=await signAdminForm(req,{action:"record-script",key:r.key});
 const hidden=`<input type="hidden" name="proof" value="${e(proof)}">`;
 const details=Object.entries(r).filter(([k,v])=>!MAIN.includes(k)&&v!=="").map(([k,v])=>`<dt>${e(label(k))}</dt><dd class="rec-text">${show(v)}</dd>`).join("");
 return `<article class="pipe-card rec-card" data-lead-card draggable="true"><h3>${e(r.title||r.key)}</h3><p class="pipe-detail">${e(r.spoken_hook||"")}</p><details><summary>Full script</summary><dl>${details}</dl></details>
<form method="post" action="/admin/content" class="pipe-move">${hidden}<label><span class="pipe-sr">Status for ${e(r.title||r.key)}</span><select name="stage">${SCRIPT_STAGES.map(([k,l])=>`<option value="${k}"${k===stageOf(r)?" selected":""}>${l}</option>`).join("")}</select></label><button>Move</button></form>
${["FILMED","PUBLISHED"].includes(stageOf(r))?`<form method="post" action="/admin/content" class="rec-link">${hidden}<label>Posted video link<input type="url" name="published_url" value="${e(r.published_url||"")}" placeholder="https://"></label><button>Save link</button></form>`:""}</article>`;
}
export async function contentPage(req,env,origin,render){
 const db=env.PRACTICE_DB;
 if(!db)return render("<h1>Content</h1><p>Temporarily unavailable.</p>",503);
 await ensureRecordTables(db);
 const u=new URL(req.url);
 if(req.method==="POST"){
  if(!safeAdminPost(req,origin)||Number(req.headers.get("Content-Length")||0)>8000)return render("<h1>Content</h1><p>Form not available.</p>",403);
  const f=new URLSearchParams(await req.text());
  const p=await verifyAdminForm(req,f.get("proof"),"record-script");
  const stage=f.get("stage"),link=f.get("published_url");
  const fields=stage!==null&&SCRIPT_STAGES.some(([k])=>k===stage)?{status:stage}:link!==null&&(link===""||/^https:\/\/[^\s]{1,500}$/.test(link))?{published_url:link}:null;
  if(!p||!fields)return render('<h1>Content</h1><p>This form expired or was incomplete. <a href="/admin/content">Reload</a>.</p>',403);
  await save(db,"script",{key:p.key,fields});
  return new Response(null,{status:303,headers:{Location:"/admin/content","Cache-Control":"no-store"}});
 }
 if(!["GET","HEAD"].includes(req.method))return render("<h1>Method not allowed</h1>",405);
 const tab=TABS.find(([k])=>k===u.searchParams.get("tab"))||TABS[0];
 const nav=`<div class="pipe-toolbar"><nav class="pipe-tabs" aria-label="Content section">${TABS.map(([k,l])=>`<a ${k===tab[0]?'aria-current="page" ':""}href="/admin/content?tab=${k}">${l}</a>`).join("")}</nav></div>`;
 const head=`${css}<h1>Content</h1>${nav}`;
 if(tab[0]!=="scripts")return render(head+table(await load(db,tab[2]),tab[1],"Nothing saved yet."),200);
 const rows=await load(db,"script");
 const lanes=await Promise.all(SCRIPT_STAGES.map(async([key,name])=>{
  const column=rows.filter(r=>stageOf(r)===key);
  const cards=await Promise.all(column.map(r=>scriptCard(req,r)));
  return `<section class="pipe-lane" aria-label="${name}" data-drop-stage="${key}"><h2>${name} <span class="pipe-count">${column.length}</span></h2>${cards.join("")||'<p class="pipe-empty">No scripts</p>'}</section>`;
 }));
 return render(`${head}<p class="pipe-help">Drag a card, or choose a status and select Move.</p><div class="pipe-board rec-board" tabindex="0" aria-label="Script board">${lanes.join("")}</div>`,200,{script:pipelineScript});
}
export async function messagesPage(req,env,render){
 const db=env.PRACTICE_DB;
 if(!db)return render("<h1>Facebook messages</h1><p>Temporarily unavailable.</p>",503);
 if(!["GET","HEAD"].includes(req.method))return render("<h1>Method not allowed</h1>",405);
 await ensureRecordTables(db);
 const sections=[["Messages sent","outreach"],["Likes and comments to follow up","engaged"],["Daily counts","volume"]];
 const body=await Promise.all(sections.map(async([name,kind])=>`<h2>${name}</h2>${table(await load(db,kind),name,"Nothing saved yet.")}`));
 const views=`<style>${pipelineStyles}</style><div class="pipe-toolbar">${typeTabs("facebook","kanban")}<nav class="pipe-tabs" aria-label="Facebook view"><a href="${facebookUrl("list")}">List</a><a href="${facebookUrl()}">Kanban</a><a aria-current="page" href="/admin/leads/facebook/messages">Messages</a></nav></div>`;
 return render(`${css}<h1>Leads</h1>${views}${body.join("")}`,200);
}
