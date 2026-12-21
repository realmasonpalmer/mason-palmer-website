import {readFullIntakes,renderFullIntakes} from "./public-full-intake.mjs";
import {renderPlanOfCare,planOfCareHeaders} from "./plan-of-care.mjs";
import {fullIntakeBlank} from "./admin-full-intake.mjs";
import {intakeReady,createIntakeToken} from "./booking-intake.mjs";

export const adminIntakePath="/admin/intake-form";
const openPath=adminIntakePath+"/open";
const pageHeading='<div class="intake-heading"><h1>Intake form</h1><a class="primary" target="_blank" rel="noopener noreferrer" href="/admin/intake-form?form=full">Open blank form</a></div><p><a href="/intake" target="_blank" rel="noopener noreferrer">Open public intake form</a></p>';
const idPattern=/^[0-9a-f]{32}$/;
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const sqlFor={
 paid:"practice_bookings a JOIN practice_payments p ON p.booking_id=a.id LEFT JOIN practice_booking_intake i ON i.booking_id=a.id",
 manual:"practice_manual_visits a LEFT JOIN practice_manual_visit_intake i ON i.visit_id=a.id"
};
const stateFor={paid:"a.calendar_status='confirmed'",manual:"a.state='confirmed'"};
async function availableKinds(db){
 const {results}=await db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name IN ('practice_bookings','practice_payments','practice_booking_intake','practice_manual_visits','practice_manual_visit_intake')").bind().run();
 const has=new Set((results||[]).map(r=>r.name));
 return [
  ...(["practice_bookings","practice_payments","practice_booking_intake"].every(n=>has.has(n))?["paid"]:[]),
  ...(["practice_manual_visits","practice_manual_visit_intake"].every(n=>has.has(n))?["manual"]:[]),
 ];
}
const fullId=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const backToIntake='<p><a href="/admin/intake-form">Back to intakes</a></p>';
async function linkFullIntake(req,db,render,id){
 const url=new URL(req.url);
 if(req.method==="POST"&&(
   req.headers.get("Origin")!==url.origin||
   ["cross-site","same-site"].includes(req.headers.get("Sec-Fetch-Site"))||
   !/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers.get("Content-Type")||"")
 ))return render("<h1>Intake not linked</h1>"+backToIntake,403);
 if(!db)return render("<h1>Intakes temporarily unavailable</h1>"+backToIntake,503);
 try{
  if(req.method==="POST"){
   if(Number(req.headers.get("Content-Length"))>2048)return render("<h1>Invalid intake link</h1>"+backToIntake,400);
   const body=await req.text();
   if(body.length>2048)return render("<h1>Invalid intake link</h1>"+backToIntake,400);
   const values=new URLSearchParams(body),client=values.get("client");
   id=values.get("intake");
   if(!fullId.test(id||"")||!idPattern.test(client||""))return render("<h1>Invalid intake link</h1>"+backToIntake,400);
   const result=await db.prepare(`UPDATE practice_full_intakes SET client_id=?
    WHERE id=? AND client_id IS NULL AND trim(email)<>''
      AND EXISTS (SELECT 1 FROM clients c WHERE c.id=? AND lower(trim(c.email))=lower(trim(practice_full_intakes.email)))
      AND 1=(SELECT count(*) FROM clients c WHERE lower(trim(c.email))=lower(trim(practice_full_intakes.email)))`)
    .bind(client,id,client).run();
   if(result.meta?.changes!==1)return render("<h1>Intake not linked</h1><p>It may already be linked, or the email no longer has one matching client. No changes were made.</p>"+backToIntake,409);
   return new Response(null,{status:303,headers:{Location:"/admin/clients/"+encodeURIComponent(client)+"?tab=intake","Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
  }
  if(!fullId.test(id||""))return render("<h1>Intake not found</h1>"+backToIntake,404);
  const intake=await db.prepare("SELECT name,email FROM practice_full_intakes WHERE id=? AND client_id IS NULL").bind(id).first();
  if(!intake)return render("<h1>Intake not found or already linked</h1>"+backToIntake,404);
  const {results=[]}=await db.prepare("SELECT id,name,email FROM clients WHERE lower(trim(email))=lower(trim(?)) AND trim(email)<>'' LIMIT 2").bind(intake.email).all();
  const header="<h1>Link intake to client</h1><p>Submitted as <strong>"+esc(intake.name)+"</strong> · "+esc(intake.email)+"</p>";
  if(results.length!==1||!idPattern.test(results[0].id))return render(header+
   (results.length>1?"<p>More than one client has this email. Resolve the duplicate client records before linking this intake.</p>":"<p>No single client profile matches this email. Verify the email on the client profile and try again.</p>")+backToIntake,409);
  const c=results[0];
  return render(header+"<p>Matching client: <strong>"+esc(c.name)+"</strong> · "+esc(c.email)+"</p><p>Confirm these are the same person before linking their intake.</p>"+
   '<form method="post" action="'+adminIntakePath+'"><input type="hidden" name="intake" value="'+esc(id)+'"><input type="hidden" name="client" value="'+esc(c.id)+'"><button type="submit">Link to this client</button></form>'+backToIntake,200);
 }catch{return render("<h1>Intake linking temporarily unavailable</h1><p>Check the client’s Intake tab before trying again.</p>"+backToIntake,503);}
}
// Authorized by the owner-only /admin router. Only the separate browser tab
// receives the short-lived fragment; no answers or access tokens in the index.
export async function adminIntake(req,env,{render,when,now=Date.now()}){
 const url=new URL(req.url);
 if(url.pathname===adminIntakePath&&!url.search&&req.method==="POST")return linkFullIntake(req,env.PRACTICE_DB,render);
 if(!["GET","HEAD"].includes(req.method))return render("<h1>Method not allowed</h1>",405);
 if(url.pathname===adminIntakePath&&url.searchParams.has("match"))return linkFullIntake(req,env.PRACTICE_DB,render,url.searchParams.get("match"));
 if(url.pathname===adminIntakePath&&url.searchParams.get("form")==="full")return fullIntakeBlank(req);
 const db=env.PRACTICE_DB;
 const planId=url.pathname===adminIntakePath&&url.searchParams.get("plan");
 if(planId&&db){
  try{
   const row=(await readFullIntakes(db)).find(r=>r.id===planId),page=row&&renderPlanOfCare(row,{back:adminIntakePath});
   return page?new Response(req.method==="HEAD"?null:page,{headers:planOfCareHeaders}):render("<h1>Slide deck not found</h1><p><a href='/admin/intake-form'>Back to intake</a></p>",404);
  }catch{return render("<h1>Slide deck</h1><p>Temporarily unavailable. Try again.</p>",503);}
 }
 let review="";
 if(url.pathname===adminIntakePath&&db){
  try{
   const copies=renderFullIntakes(await readFullIntakes(db),{esc,when:t=>when(t.includes(" ")?t.replace(" ","T")+"Z":t),planHref:r=>adminIntakePath+"?plan="+encodeURIComponent(r.id),matchHref:r=>adminIntakePath+"?match="+encodeURIComponent(r.id)});
   if(copies)review='<section><h2>Intakes to review</h2><p>These did not match a client by name, email, and phone.</p><ul class="record-list">'+copies+'</ul></section>';
  }catch{}
 }
 if(!intakeReady(env))return render(pageHeading+review+"<p>Appointment-linked intake isn’t available right now.</p>",503);
 try{
  const kinds=await availableKinds(db), since=new Date(now-90*60_000).toISOString();
  if(url.pathname===openPath){
   const kind=url.searchParams.get("type"),id=url.searchParams.get("appointment");
   if(!kinds.includes(kind)||!idPattern.test(id||""))return render("<h1>Intake unavailable</h1><p>Choose a pending appointment from the <a href='/admin/intake-form'>intake list</a>.</p>",404);
   const row=await db.prepare("SELECT a.id FROM "+sqlFor[kind]+" WHERE a.id=? AND "+stateFor[kind]+" AND a.cancelled_at IS NULL AND i.schema_version IS NULL AND datetime(a.starts_at)>=datetime(?)").bind(id,since).first();
   if(!row)return render("<h1>Intake unavailable</h1><p>This appointment is no longer pending intake. <a href='/admin/intake-form'>Back to intake</a></p>",409);
   const proof=await createIntakeToken(env,id,now,now,kind==="manual"?"staff-manual-intake":"staff-intake");
   if(!proof)return render("<h1>Intake unavailable</h1>",503);
   return new Response(null,{status:302,headers:{Location:"/book/intake/#"+proof,"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
  }
  const results=await Promise.all(kinds.map(async kind=>{
   const rows=await db.prepare("SELECT DISTINCT a.id,a.starts_at,c.name FROM "+sqlFor[kind]+" JOIN clients c ON c.id=a.client_id WHERE "+stateFor[kind]+" AND a.cancelled_at IS NULL AND i.schema_version IS NULL AND datetime(a.starts_at)>=datetime(?) ORDER BY a.starts_at,a.id LIMIT 60").bind(since).run();
   return (rows.results||[]).filter(r=>idPattern.test(r.id)).map(r=>({...r,kind}));
  }));
  const rows=results.flat().sort((a,b)=>a.starts_at.localeCompare(b.starts_at)||a.id.localeCompare(b.id)).slice(0,60);
  const list=rows.length?'<ul class="record-list intake-queue">'+rows.map(r=>'<li><div><strong>'+esc(r.name)+'</strong><br><span class="muted">'+esc(when(r.starts_at))+'</span></div><a class="primary" target="_blank" rel="noopener noreferrer" href="'+openPath+'?type='+r.kind+'&amp;appointment='+r.id+'">Open form</a></li>').join("")+'</ul>':"<p>No upcoming appointments are waiting for intake.</p>";
  if(!kinds.length)return render(pageHeading+review+"<p>Intake storage isn’t available right now.</p>",503);
  return render(pageHeading+review+'<p>Open the blank form for the full intake, or choose an appointment to save the shorter preferences form to that client’s record.</p><section><h2>Waiting for intake</h2>'+list+'</section>',200);
 }catch{return render(pageHeading+review+"<p>Appointments couldn’t be loaded. Try again.</p>",503);}
}
export const adminIntakeCss=".intake-heading{display:flex;align-items:center;justify-content:space-between;gap:.75rem;flex-wrap:wrap}.intake-heading .primary{margin:0}.intake-queue li{display:flex;gap:.75rem;justify-content:space-between;align-items:center}.intake-queue .primary{flex:none;margin:0}@media(max-width:480px){.intake-queue li{align-items:start;flex-wrap:wrap}}";
