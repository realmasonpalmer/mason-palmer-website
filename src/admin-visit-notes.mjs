import {safeAdminPost} from "./admin-action-forms.mjs";

export const visitNotesPath="/admin/api/visit-notes";
const MAX=5000,ids={client:/^[A-Za-z0-9_-]{1,128}$/,visit:/^[0-9a-f]{32}$/};
const table=`CREATE TABLE IF NOT EXISTS practice_notes(
 kind TEXT NOT NULL CHECK(kind IN ('client','visit')),subject_id TEXT NOT NULL,body TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision>=1),updated_at TEXT NOT NULL,PRIMARY KEY(kind,subject_id))`;
const missing=e=>/no such table: (?:\w+\.)?practice_notes\b/i.test(String(e));
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);

export async function readVisitNotes(db,clientId,visitId){
 let rows=[];
 try{rows=(await db.prepare("SELECT kind,body,revision FROM practice_notes WHERE (kind='client' AND subject_id=?) OR (kind='visit' AND subject_id=?)").bind(clientId,visitId).all()).results||[];}
 catch(e){if(!missing(e))throw e;}
 const of=kind=>rows.find(r=>r.kind===kind)||{body:"",revision:0};
 return {client:of("client"),visit:of("visit")};
}
// Called only after the owner's Cloudflare Access identity is verified.
export async function saveVisitNote(req,db,origin){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
 if(!safeAdminPost(req,origin))return reply({error:"Not saved. Reload this page."},403);
 const raw=await req.text();
 if(raw.length>MAX*9+1000)return reply({error:"This note is too long."},413);
 const f=new URLSearchParams(raw),kind=f.get("kind"),client=f.get("client")||"",visit=f.get("visit")||"",revision=Number(f.get("revision"));
 const body=(f.get("body")??"").replace(/\r\n?/g,"\n").trim();
 if(!["client","visit"].includes(kind)||!ids.client.test(client)||!ids.visit.test(visit)||!/^\d{1,12}$/.test(f.get("revision")||""))return reply({error:"Not saved. Reload this page."},400);
 if(body.length>MAX)return reply({error:"This note is too long. Keep it under "+MAX.toLocaleString("en-US")+" characters."},413);
 const owns=kind==="client"?await db.prepare("SELECT 1 AS ok FROM clients WHERE id=?").bind(client).first()
  :await db.prepare("SELECT 1 AS ok FROM practice_bookings WHERE id=?1 AND client_id=?2").bind(visit,client).first()
   ||await db.prepare("SELECT 1 AS ok FROM practice_manual_visits WHERE id=?1 AND client_id=?2").bind(visit,client).first().catch(()=>null);
 if(!owns)return reply({error:"Appointment not found."},404);
 await db.prepare(table).run();
 const subject=kind==="client"?client:visit,now=new Date().toISOString();
 const r=revision===0
  ?await db.prepare("INSERT INTO practice_notes(kind,subject_id,body,revision,updated_at) VALUES(?,?,?,1,?) ON CONFLICT DO NOTHING").bind(kind,subject,body,now).run()
  :await db.prepare("UPDATE practice_notes SET body=?,revision=revision+1,updated_at=? WHERE kind=? AND subject_id=? AND revision=?").bind(body,now,kind,subject,revision).run();
 if(r.meta?.changes!==1)return reply({error:"Not saved. This note changed in another tab. Copy your text, then reopen the appointment."},409);
 return reply({revision:revision+1});
}
export function visitNotesView(clientId,visitId,notes){
 const field=(kind,label,placeholder)=>'<div class="visit-note-field"><label for="note-'+kind+'">'+label+'</label><textarea id="note-'+kind+'" data-visit-note="'+kind+'" data-client="'+esc(clientId)+'" data-visit="'+esc(visitId)+
  '" data-revision="'+notes[kind].revision+'" maxlength="'+MAX+'" rows="2" placeholder="'+placeholder+'">\n'+esc(notes[kind].body)+'</textarea><small role="status"></small></div>';
 return field("visit","Notes about this appointment","Add a note")+field("client","Notes about this client","Shows on all of their appointments");
}
export const visitNotesCss=`
.visit-note-field{margin-top:1.1rem}.visit-note-field label{display:block;margin-bottom:.35rem;color:#655d51;font-size:.76rem;font-weight:600;letter-spacing:.07em;text-transform:uppercase}
.visit-note-field textarea{display:block;width:100%;min-height:76px;padding:.6rem .7rem;border:1px solid #d8cbb9;border-radius:7px;background:#fff;color:inherit;font:inherit;line-height:1.45;resize:vertical;field-sizing:content}
.visit-note-field textarea:focus-visible{outline:2px solid #755134;outline-offset:1px}
.visit-note-field small{display:block;min-height:1.3em;margin-top:.2rem;color:#655d51}.visit-note-field small[data-error]{color:#9b2c1d}
`;
// Saves shortly after typing stops. data-note-unsaved keeps the drawer open until it has.
export const visitNotesScript=`
(()=>{
 for(const box of document.querySelectorAll("[data-visit-note]")){
  const note=box.parentElement.querySelector("small");let timer,saving=false,saved=box.value;
  const say=(text,error)=>{note.textContent=text;note.toggleAttribute("data-error",Boolean(error));};
  const save=async()=>{
   clearTimeout(timer);if(saving)return;
   const text=box.value;if(text===saved){box.removeAttribute("data-note-unsaved");return;}
   saving=true;say("Saving…");let ok=false;
   try{
    const r=await fetch("${visitNotesPath}",{method:"POST",keepalive:text.length<5000,headers:{Accept:"application/json"},body:new URLSearchParams({kind:box.dataset.visitNote,client:box.dataset.client,visit:box.dataset.visit,revision:box.dataset.revision,body:text})});
    const d=await r.json();
    if(r.ok){box.dataset.revision=d.revision;saved=text;ok=true;say("Saved");}else say(d.error||"Not saved. Change the note to try again.",true);
   }catch{say("Not saved. Check your connection, then change the note to try again.",true);}
   saving=false;
   if(ok&&box.value!==saved)save();else box.removeAttribute("data-note-unsaved");
  };
  box.addEventListener("input",()=>{box.setAttribute("data-note-unsaved","");say("");clearTimeout(timer);timer=setTimeout(save,700);});
  box.addEventListener("change",save);
  addEventListener("pagehide",save);
 }
})();
`;
