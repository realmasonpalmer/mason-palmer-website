import {safeAdminPost,signAdminForm,verifyAdminForm} from "./admin-action-forms.mjs";

export const leadMagnetsPath="/admin/automations/lead-magnets";
export const publicMagnetPrefix="/lead-magnets/";
const id=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const slugFormat=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const slugOk=s=>typeof s==="string"&&s.length>=2&&s.length<=64&&slugFormat.test(s);
const publicRoutes=new Set(["/","/book","/promo","/refer","/apply","/info","/massage-therapy-portland-oregon","/music-production-portland-oregon","/business-consulting-portland-oregon"]);
const escape=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const pathFor=slug=>publicMagnetPrefix+slug;
const adminFor=(key,val)=>leadMagnetsPath+"?"+key+"="+encodeURIComponent(val);
const trimmed=(v,len)=>typeof v==="string"&&v.trim().length<=len?v.trim():"";
const run=(db,q,...args)=>db.prepare(q).bind(...args).run();
const first=async(db,q,...args)=>(await run(db,q,...args)).results?.[0]||null;
const changed=r=>Number(r?.meta?.changes)===1;
const live=env=>env.PRACTICE_LEAD_MAGNETS_PUBLIC!=="disabled";
const localDay=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"});

// Only known public pages/first-party static download paths. In particular,
// never treat a URL, query string, nav token, protocol-relative path, or encoded
// slash as a destination; allow no admin or state-changing service routes.
export function magnetDestination(path){
 if(typeof path!=="string"||path.length>180||!/^\/[a-zA-Z0-9/_\-.]*$/.test(path)||path.includes("//")||path.split("/").some(part=>part==="."||part===".."))return null;
 if(publicRoutes.has(path.replace(/\/$/,"")||"/"))return path;
 return /^\/downloads\/[A-Za-z0-9_-]+\.(?:pdf|zip|txt|docx|xlsx)$/i.test(path)?path:null;
}
export function parseLeadMagnet(input){
 const slug=trimmed(input?.slug,64), title=trimmed(input?.title,100),description=trimmed(input?.description,2000),
   cta=trimmed(input?.cta,50),destination=magnetDestination(trimmed(input?.destination,180));
 if(!slugOk(slug)||!title||!description||!cta||!destination||/[\r\n]/.test(title+cta))return null;
 return {slug,title,description,cta,destination};
}
const dates=(at=Date.now())=>localDay.format(at);
async function count(db,magnetId,what,now){
 const views=what==="view"?1:0,clicks=what==="click"?1:0;
 await run(db,`INSERT INTO practice_lead_magnet_days(magnet_id,day,views,clicks) VALUES(?,?,?,?)
  ON CONFLICT(magnet_id,day) DO UPDATE SET views=views+excluded.views,clicks=clicks+excluded.clicks`,
  magnetId,dates(now),views,clicks);
}
const readMagnet=(db,magicId)=>first(db,`SELECT m.*, 
  COALESCE((SELECT SUM(d.views) FROM practice_lead_magnet_days d WHERE d.magnet_id=m.id),0) AS views,
  COALESCE((SELECT SUM(d.clicks) FROM practice_lead_magnet_days d WHERE d.magnet_id=m.id),0) AS clicks
  FROM practice_lead_magnets m WHERE m.id=?`,magicId);
const lookupPublic=(db,slug)=>first(db,`SELECT id,slug,title,description,cta,destination FROM practice_lead_magnets WHERE slug=? AND status='published'`,slug);
const listMagnets=async db=>(await run(db,`SELECT m.*,
  COALESCE((SELECT SUM(d.views) FROM practice_lead_magnet_days d WHERE d.magnet_id=m.id),0) AS views,
  COALESCE((SELECT SUM(d.clicks) FROM practice_lead_magnet_days d WHERE d.magnet_id=m.id),0) AS clicks
  FROM practice_lead_magnets m ORDER BY m.updated_at DESC,m.id DESC LIMIT 100`)).results||[];
const adminReply=(location,status=303)=>new Response(null,{status,headers:{Location:location,"Cache-Control":"private, no-store"}});
const proofFields=(proof,action)=>`<input type="hidden" name="proof" value="${escape(proof)}"><input type="hidden" name="action" value="${escape(action)}">`;
const post=(proof,action,fields)=>`<form action="${leadMagnetsPath}" method="post">${proofFields(proof,action)}${fields}</form>`;
const notice=text=>text?`<p class="magnet-notice" role="status">${escape(text)}</p>`:"";
const openLabel=s=>s==="published"?"Published":"Draft";

export const leadMagnetsCss=`
.magnet-admin{max-width:59rem;margin:0 auto}.magnet-admin h1,.magnet-admin h2{margin:.2rem 0 .45rem}
.magnet-heading{display:flex;justify-content:space-between;align-items:center;gap:.6rem;flex-wrap:wrap;margin:.6rem 0 1rem}
.magnet-admin .magnet-panel,.magnet-landing{border:1px solid #ded3c3;background:#fffdf8;border-radius:13px;margin:.7rem 0;padding:1.05rem}
.magnet-admin label:not(.magnet-confirm){display:grid;gap:.25rem;margin:.65rem 0;font-weight:650}
.magnet-admin input:not([type=hidden],[type=checkbox]),.magnet-admin textarea{width:100%;background:#fffdfa;border:1px solid #c9bba9;border-radius:7px;font:inherit;padding:.45rem .58rem;min-height:42px}
.magnet-admin textarea{min-height:7.5rem;resize:vertical}.magnet-admin button{font:inherit;padding:.45rem .75rem;min-height:42px;border:1px solid #b7a795;border-radius:8px;cursor:pointer;background:#fffdf8;color:#302921}
.magnet-admin .magnet-primary,.magnet-landing button{background:#292622;color:#fffdfa;border:1px solid #292622;border-radius:8px;padding:.55rem .8rem;min-height:44px;cursor:pointer;font:inherit}
.magnet-admin .magnet-primary{text-decoration:none;display:inline-flex;align-items:center}
.magnet-confirm{display:flex;align-items:start;gap:.45rem;margin:.45rem 0 .7rem}.magnet-confirm input{margin-top:.35em}
.magnet-metrics{display:grid;grid-template-columns:repeat(2,minmax(6rem,12rem));gap:.62rem;margin:.8rem 0}.magnet-metrics div{border:1px solid #e5dacb;border-radius:8px;padding:.55rem .7rem}
.magnet-metrics dt{font-size:.85rem;color:#65594d}.magnet-metrics dd{font-weight:650;font-size:1.35rem;margin:0}.magnet-notice{padding:.55rem .75rem;background:#f1e7d8;border-radius:8px}
.magnet-admin .magnet-label{background:#eee5d7;padding:.2rem .5rem;border-radius:9px;color:#544631;font-size:.8rem}.magnet-admin table{min-width:430px}
.magnet-landing .magnet-copy{white-space:pre-wrap;color:#56483a}.magnet-admin summary{cursor:pointer;color:#604831}.magnet-admin .magnet-tiny{font-size:.85rem;color:#65594d}
@media(max-width:600px){.magnet-admin .magnet-panel{padding:.8rem}.magnet-admin h1{font-size:1.65rem}}
`;
const listPage=(rows,msg)=>`<div class="magnet-admin">
 <header class="magnet-heading"><h1>Lead magnets</h1><a class="magnet-primary" href="${adminFor("new","1")}">New lead magnet</a></header>${notice(msg)}
 ${rows.length?`<div class="table-scroll" tabindex="0"><table aria-label="Lead magnets"><thead><tr><th scope="col">Landing page</th><th scope="col">Status</th><th scope="col">Views</th><th scope="col">CTA clicks</th></tr></thead><tbody>${rows.map(r=>`<tr><th scope="row"><a href="${adminFor("id",r.id)}">${escape(r.title)}</a></th><td><span class="magnet-label">${openLabel(r.status)}</span></td><td>${escape(r.views)}</td><td>${escape(r.clicks)}</td></tr>`).join("")}</tbody></table></div><p class="magnet-tiny">Counts reflect landing requests and button submissions, not unique people.</p>`:'<p class="magnet-panel">Create a landing page with one tracked link.</p>'}
 </div>`;
const landing=(r,preview=false)=>`<div class="magnet-landing">
 <h1>${escape(r.title)}</h1><p class="magnet-copy">${escape(r.description)}</p>
 ${preview?`<button type="button" disabled>${escape(r.cta)}</button>`:`<form method="post" action="${escape(pathFor(r.slug))}/open"><button type="submit">${escape(r.cta)}</button></form>`}
 </div>`;
function adminEditor(r,{proof,transitionProof,canPublish,msg}){
 const titled=`<p><a href="${leadMagnetsPath}">‹ Lead magnets</a></p><header class="magnet-heading"><h1>${escape(r.title||"New lead magnet")}</h1><span class="magnet-label">${openLabel(r.status)}</span></header>`;
 let body;
 if(r.status==="published"){
  body=`<section class="magnet-panel"><p>Public link: <a href="${escape(pathFor(r.slug))}">${escape(pathFor(r.slug))}</a></p>
  <p>Redirects to <code>${escape(r.destination)}</code>.</p><p class="magnet-tiny">Unpublish before editing the landing page or redirect.</p>
  ${post(transitionProof,"unpublish",'<button type="submit">Unpublish</button>')}</section>`;
 }else{
  const fields=`<label>Title<input name="title" required maxlength="100" autocomplete="off" value="${escape(r.title)}"></label>
  <label>Landing page path<input name="slug" required maxlength="64" pattern="[a-z0-9]+(?:-[a-z0-9]+)*" placeholder="your-guide" autocomplete="off" value="${escape(r.slug)}"></label>
  <label>Short description<textarea name="description" required maxlength="2000">${escape(r.description)}</textarea></label>
  <label>Button label<input name="cta" required maxlength="50" autocomplete="off" value="${escape(r.cta)}"></label>
  <label>Redirect path<input name="destination" required maxlength="180" placeholder="/book/ or /downloads/guide.pdf" value="${escape(r.destination)}"></label>
  <p class="magnet-tiny">Use a public page on this site or a file in <code>/downloads/</code>. An existing URL is not changed.</p>
  <button type="submit" class="magnet-primary">Save draft</button>`;
  body=`<section class="magnet-panel">${post(proof,"save",fields)}</section>`;
  if(r.revision>0&&canPublish)body+=`<section class="magnet-panel"><h2>Publish</h2><p>This makes <code>${escape(pathFor(r.slug))}</code> public. Its button redirects to <code>${escape(r.destination)}</code>.</p>
  ${post(transitionProof,"publish",'<label class="magnet-confirm"><input type="checkbox" name="confirm" value="yes" required> Make this landing page public.</label><button type="submit">Publish landing page</button>')}</section>`;
 }
 const history=r.revision>0?`<dl class="magnet-metrics"><div><dt>Views</dt><dd>${escape(r.views||0)}</dd></div><div><dt>CTA clicks</dt><dd>${escape(r.clicks||0)}</dd></div></dl>
 <details class="magnet-panel"><summary>Preview landing page</summary>${landing(r,true)}</details>`:"";
 return `<div class="magnet-admin">${titled}${notice(msg)}${history}${body}</div>`;
}
const withStyle=html=>"<style>"+leadMagnetsCss+"</style>"+html;
const errView=(render,copy,status)=>render(withStyle(`<div class="magnet-admin"><h1>Lead magnets</h1><p>${escape(copy)}</p><a href="${leadMagnetsPath}">Back to lead magnets</a></div>`),status);

// Worker must call this only after authenticating the Practice Admin owner.
export async function leadMagnetsAdmin(req,env,{origin,render}){
 const db=env.PRACTICE_DB,u=new URL(req.url);
 if(u.origin!==origin||u.pathname!==leadMagnetsPath)return errView(render,"This page isn’t available.",404);
 if(!db)return errView(render,"Lead magnet storage is unavailable.",503);
 try{
  async function edit(r,msg="",status=200){
   const proof=r.status==="published"?"":await signAdminForm(req,{action:"magnet-save",id:r.id,revision:r.revision});
   const transitionProof=r.revision>0?await signAdminForm(req,{action:r.status==="published"?"magnet-unpublish":"magnet-publish",id:r.id,revision:r.revision}):"";
   return render(withStyle(adminEditor(r,{proof,transitionProof,canPublish:live(env)&&status===200,msg})),status);
  }
  if(["GET","HEAD"].includes(req.method)){
   const key=u.searchParams.get("id");
   if(key){
    const row=id.test(key)?await readMagnet(db,key):null;
    return row?edit(row,u.searchParams.get("saved")==="1"?"Saved.":""):errView(render,"Lead magnet not found.",404);
   }
   if(u.searchParams.get("new")==="1")return edit({id:crypto.randomUUID(),revision:0,status:"draft",cta:"Get the guide"});
   return render(withStyle(listPage(await listMagnets(db),u.searchParams.get("unpublished")==="1"?"Landing page unpublished.":"")),200);
  }
  if(!safeAdminPost(req,origin))return errView(render,"That action isn’t available.",403);
  if(Number(req.headers.get("Content-Length")||0)>16000)return errView(render,"That draft is too large.",413);
  const raw=await req.text();if(new TextEncoder().encode(raw).byteLength>16000)return errView(render,"That draft is too large.",413);
  const f=new URLSearchParams(raw),action=f.get("action")||"";
  if(!["save","publish","unpublish"].includes(action))return errView(render,"That action isn’t available.",403);
  const p=await verifyAdminForm(req,f.get("proof"),"magnet-"+action);
  if(!p||!id.test(p.id||"")||!Number.isSafeInteger(p.revision)||p.revision<0)return errView(render,"That form expired. Reopen the draft first.",403);
  let result;
  if(action==="save"){
   const form=Object.fromEntries(["slug","title","description","cta","destination"].map(k=>[k,f.get(k)])),valid=parseLeadMagnet(form);
   if(!valid)return edit({...form,id:p.id,revision:p.revision,status:"draft"},"Check the title, URL, description, button and redirect.",400);
   const v=[valid.slug,valid.title,valid.description,valid.cta,valid.destination];
   if(p.revision===0)result=await run(db,`INSERT INTO practice_lead_magnets(id,slug,title,description,cta,destination) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING`,p.id,...v);
   else{
    const taken=await first(db,"SELECT id FROM practice_lead_magnets WHERE slug=? AND id!=?",valid.slug,p.id);
    if(taken)return edit({...valid,id:p.id,revision:p.revision,status:"draft"},"That landing page path is already in use.",409);
    result=await run(db,`UPDATE OR IGNORE practice_lead_magnets SET slug=?,title=?,description=?,cta=?,destination=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP
     WHERE id=? AND revision=? AND status='draft'`,...v,p.id,p.revision);
   }
  }else{
   if(p.revision===0||action==="publish"&&(!live(env)||f.get("confirm")!=="yes"))return errView(render,"Publishing isn’t enabled or confirmed.",403);
   const row=await readMagnet(db,p.id);
   if(!row||row.revision!==p.revision||action==="publish"&&!parseLeadMagnet(row))return errView(render,"The draft changed. Reopen it first.",409);
   result=await run(db,`UPDATE practice_lead_magnets SET status=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=? AND revision=? AND status=?`,
    action==="publish"?"published":"draft",p.id,p.revision,action==="publish"?"draft":"published");
  }
  if(!changed(result))return errView(render,"Nothing was changed. That path may already exist, or the draft changed in another tab.",409);
  return adminReply(action==="unpublish"?adminFor("unpublished","1"):adminFor("id",p.id)+"&saved=1");
 }catch{
  return errView(render,"Lead magnet storage is temporarily unavailable.",503);
 }
}

const publicHeaders={
 "Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Referrer-Policy":"same-origin",
 "Permissions-Policy":"camera=(), microphone=(), geolocation=()","X-Content-Type-Options":"nosniff",
 "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
};
const publicError=(status=404)=>new Response("Lead magnet not available.",{status,headers:{"Cache-Control":"no-store","Content-Type":"text/plain; charset=utf-8"}});
export async function leadMagnetPublic(req,env,{origin,now=Date.now()}={}){
 const u=new URL(req.url), tail=u.pathname.startsWith(publicMagnetPrefix)?u.pathname.slice(publicMagnetPrefix.length):"";
 const parts=tail.split("/"), slug=parts[0], open=parts.length===2&&parts[1]==="open";
 const db=env.PRACTICE_DB;
 if(u.origin!==origin||!slugOk(slug)||!db||!live(env)||parts.length>1&&!open)return publicError();
 if(open){
  if(req.method!=="POST")return publicError(405);
  if(req.headers.get("Origin")!==origin||["cross-site","same-site"].includes(req.headers.get("Sec-Fetch-Site"))||
    !/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers.get("Content-Type")||""))return publicError(403);
 }else if(!["GET","HEAD"].includes(req.method))return publicError(405);
 let r;
 try{r=await lookupPublic(db,slug);}catch{return publicError(503);}
 if(!r||!parseLeadMagnet(r))return publicError();
 const speculative=[req.headers.get("Sec-Purpose"),req.headers.get("Purpose"),req.headers.get("X-Moz")].some(v=>/prefetch|prerender/i.test(v||""));
 if(open||req.method==="GET"&&!speculative){
  try{await count(db,r.id,open?"click":"view",now);}catch{/* Metrics must not interrupt an otherwise valid destination. */}
 }
 if(open)return new Response(null,{status:303,headers:{Location:magnetDestination(r.destination),"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
 const theme="body{margin:0;padding:clamp(22px,8vw,72px);background:#f7f1e7;font:17px/1.6 system-ui;color:#292622}main{width:min(100%,46rem);margin:auto}.magnet-landing{padding:clamp(16px,5vw,38px)}h1{font:600 clamp(2rem,6vw,3.2rem)/1.13 Georgia,serif;margin:0 0 .65rem}button:focus-visible{outline:2px solid #895622;outline-offset:3px}";
 return new Response(req.method==="HEAD"?null:`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(r.title)}</title><style>${leadMagnetsCss}${theme}</style><main>${landing(r)}</main></html>`,{headers:publicHeaders});
}
