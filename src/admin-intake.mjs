import {clientsWithFullIntake,readFullIntakes,readMatchedIntakes,renderFullIntakes,saveClientFullIntake} from "./public-full-intake.mjs";
import {planOfCarePage} from "./plan-of-care-page.mjs";
import {fullIntakeBlank} from "./admin-full-intake.mjs";
import {findQuickClients} from "./admin-quick-booking.mjs";
import {intakeMatchCss,intakeMatchMarkup,intakeMatchScript} from "./admin-intake-match.mjs";
import {intakeReady} from "./booking-intake.mjs";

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
// Client ids are UUIDs with dashes; same pattern as the client profile route.
const clientId=/^[A-Za-z0-9_-]{1,128}$/;
const fullId=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const clientDeck=r=>"/admin/clients/"+encodeURIComponent(r.client_id)+"/plan-of-care/"+encodeURIComponent(r.id);
const clientIntake=id=>"/admin/clients/"+encodeURIComponent(id)+"?tab=intake";
const json=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"}});
// One owner-only endpoint: `q` searches clients, `intake` + `client` saves the
// match the owner confirmed. The owner may match any client, whatever its email.
async function matchFullIntakeAction(req,db){
 if(req.headers.get("Origin")!==new URL(req.url).origin||
   ["cross-site","same-site"].includes(req.headers.get("Sec-Fetch-Site"))||
   !/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers.get("Content-Type")||""))return json({error:"Request not allowed."},403);
 if(!db)return json({error:"Intakes are temporarily unavailable."},503);
 if(Number(req.headers.get("Content-Length"))>2048)return json({error:"Invalid request."},400);
 const body=await req.text();
 if(body.length>2048)return json({error:"Invalid request."},400);
 const values=new URLSearchParams(body);
 try{
  if(values.has("q")){
   const clients=(await findQuickClients(db,values.get("q"))).filter(c=>clientId.test(c.id));
   return json({clients:clients.slice(0,8).map(c=>({id:c.id,name:c.name||"Unnamed client",email:c.email||""}))});
  }
  const intake=values.get("intake"),client=values.get("client");
  if(!fullId.test(intake||"")||!clientId.test(client||""))return json({error:"Invalid request."},400);
  const result=await db.prepare(`UPDATE practice_full_intakes SET client_id=?
    WHERE id=? AND client_id IS NULL AND EXISTS (SELECT 1 FROM clients c WHERE c.id=?)`).bind(client,intake,client).run();
  if(result.meta?.changes!==1)return json({error:"Not matched. This intake may already be matched to a client. Reload to check."},409);
  return json({ok:true});
 }catch{return json({error:values.has("q")?"Search is temporarily unavailable.":"The match couldn’t be confirmed. Reload this page to check before trying again."},503);}
}
// Authorized by the owner-only /admin router.
export async function adminIntake(req,env,{render,when,loadContact,phone,now=Date.now()}){
 const url=new URL(req.url);
 if(url.pathname===adminIntakePath&&!url.search&&req.method==="POST")return matchFullIntakeAction(req,env.PRACTICE_DB);
 const planId=url.pathname===adminIntakePath&&url.searchParams.get("plan");
 if(!["GET","HEAD",...(planId||url.pathname===openPath?["POST"]:[])].includes(req.method))return render("<h1>Method not allowed</h1>",405);
 if(url.pathname===adminIntakePath&&url.searchParams.get("form")==="full")return fullIntakeBlank(req);
 const db=env.PRACTICE_DB;
 if(planId&&db){
  try{
   const row=(await readFullIntakes(db)).find(r=>r.id===planId);
   // Matched since this page loaded: the deck now lives on the client's record.
   const matched=!row&&fullId.test(planId)&&(await readMatchedIntakes(db)).find(r=>r.id===planId);
   if(matched&&req.method==="POST")return json({error:"Not saved. This intake was just matched to a client. Copy your text, then reload."},409);
   if(matched)return new Response(null,{status:303,headers:{Location:clientDeck(matched),"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
   const page=row&&await planOfCarePage(req,db,row,{origin:url.origin,back:adminIntakePath});
   return page||render("<h1>Slide deck not found</h1><p><a href='/admin/intake-form'>Back to intake</a></p>",404);
  }catch{return render("<h1>Slide deck</h1><p>Temporarily unavailable. Try again.</p>",503);}
 }
 let review="";
 if(url.pathname===adminIntakePath&&db){
  const submitted=t=>when(t.includes(" ")?t.replace(" ","T")+"Z":t);
  try{
   const copies=renderFullIntakes(await readFullIntakes(db),{esc,when:submitted,planHref:r=>adminIntakePath+"?plan="+encodeURIComponent(r.id),matchControl:intakeMatchMarkup});
   if(copies)review='<section><h2>Intakes to review</h2><p>These did not match a client by name, email, and phone.</p><ul class="record-list">'+copies+'</ul></section>';
  }catch{}
  try{
   const decks=await readMatchedIntakes(db);
   if(decks.length)review+='<section><h2>Intake forms and slide decks</h2><ul class="record-list intake-queue">'+decks.map(r=>'<li><div><a data-client-name="'+esc(r.name||"Unnamed client")+'" href="'+esc(clientIntake(r.client_id))+'"><strong>'+esc(r.name||"Unnamed client")+'</strong></a><br><span class="muted">'+esc(submitted(r.submitted_at))+'</span></div><div class="intake-actions"><a class="primary" data-client-name="'+esc(r.name||"Unnamed client")+'" aria-label="View intake form for '+esc(r.name||"unnamed client")+'" href="'+esc(clientIntake(r.client_id))+'">View intake form</a> <a class="primary" target="_blank" rel="noopener" aria-label="Open slide deck for '+esc(r.name||"unnamed client")+'" href="'+esc(clientDeck(r))+'">Open slide deck</a></div></li>').join("")+'</ul></section>';
  }catch{}
 }
 if(!intakeReady(env))return render(pageHeading+review+"<p>Appointment-linked intake isn’t available right now.</p>",503);
 try{
  const kinds=await availableKinds(db), since=new Date(now-90*60_000).toISOString();
  if(url.pathname===openPath){
   const kind=url.searchParams.get("type"),id=url.searchParams.get("appointment");
   if(!kinds.includes(kind)||!idPattern.test(id||""))return render("<h1>Intake unavailable</h1><p>Choose a pending appointment from the <a href='/admin/intake-form'>intake list</a>.</p>",404);
   const from="SELECT a.client_id FROM "+sqlFor[kind]+" WHERE a.id=? AND "+stateFor[kind]+" AND a.cancelled_at IS NULL";
   // A form opened in time can still be submitted once the visit is under way.
   if(req.method==="POST"){
    const visit=await db.prepare(from).bind(id).first();
    if(!visit)return json({error:"This appointment is no longer active. Your answers are still here."},409);
    return saveClientFullIntake(req,db,{origin:url.origin,phone,clientId:visit.client_id});
   }
   const row=await db.prepare(from+" AND i.schema_version IS NULL AND datetime(a.starts_at)>=datetime(?)").bind(id,since).first();
   if(!row)return render("<h1>Intake unavailable</h1><p>This appointment is no longer pending intake. <a href='/admin/intake-form'>Back to intake</a></p>",409);
   if((await clientsWithFullIntake(db)).has(row.client_id))return new Response(null,{status:303,headers:{Location:clientIntake(row.client_id),"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
   const client=await loadContact(db,"client",row.client_id);
   if(!client)return render("<h1>Intake unavailable</h1>",503);
   return fullIntakeBlank(req,{client});
  }
  const results=await Promise.all(kinds.map(async kind=>{
   const rows=await db.prepare("SELECT DISTINCT a.id,a.client_id,a.starts_at,c.name FROM "+sqlFor[kind]+" JOIN clients c ON c.id=a.client_id WHERE "+stateFor[kind]+" AND a.cancelled_at IS NULL AND i.schema_version IS NULL AND datetime(a.starts_at)>=datetime(?) ORDER BY a.starts_at,a.id LIMIT 60").bind(since).run();
   return (rows.results||[]).filter(r=>idPattern.test(r.id)).map(r=>({...r,kind}));
  }));
  const rows=results.flat().sort((a,b)=>a.starts_at.localeCompare(b.starts_at)||a.id.localeCompare(b.id)).slice(0,60);
  const done=await clientsWithFullIntake(db);
  const items=(rows,action)=>'<ul class="record-list intake-queue">'+rows.map(r=>'<li><div><strong>'+esc(r.name)+'</strong><br><span class="muted">'+esc(when(r.starts_at))+'</span></div>'+action(r)+'</li>').join("")+'</ul>';
  const waiting=rows.filter(r=>!done.has(r.client_id)),received=rows.filter(r=>done.has(r.client_id));
  const list=waiting.length?items(waiting,r=>'<a class="primary" target="_blank" rel="noopener noreferrer" href="'+openPath+'?type='+r.kind+'&amp;appointment='+r.id+'">Open form</a>'):"<p>No upcoming appointments are waiting for intake.</p>";
  const receivedList=received.length?'<section><h2>Intake received</h2>'+items(received,r=>'<a class="primary" data-client-name="'+esc(r.name)+'" href="'+esc(clientIntake(r.client_id))+'">View intake form</a>')+'</section>':"";
  if(!kinds.length)return render(pageHeading+review+"<p>Intake storage isn’t available right now.</p>",503);
  return render(pageHeading+review+'<p>Choose an appointment to open the full intake form and save it to that client’s record, or open a blank form to print.</p><section><h2>Waiting for intake</h2>'+list+'</section>'+receivedList,200);
 }catch{return render(pageHeading+review+"<p>Appointments couldn’t be loaded. Try again.</p>",503);}
}
export const adminIntakeScript=intakeMatchScript(adminIntakePath);
export const adminIntakeCss=intakeMatchCss+".intake-heading{display:flex;align-items:center;justify-content:space-between;gap:.75rem;flex-wrap:wrap}.intake-heading .primary{margin:0}.intake-queue li{display:flex;gap:.75rem;justify-content:space-between;align-items:center}.intake-queue .primary{flex:none;margin:0}.intake-actions{display:flex;flex-wrap:wrap;gap:.5rem}@media(max-width:480px){.intake-queue li{align-items:start;flex-wrap:wrap}}";
