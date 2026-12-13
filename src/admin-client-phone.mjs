import {safeAdminPost,signAdminForm,verifyAdminForm} from "./admin-action-forms.mjs";

export const clientPhonePath="/admin/clients/phone";
const action="save-client-phone";
const idPattern=/^[A-Za-z0-9_-]{1,128}$/;
const first=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const max=2048;
const response=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
const error=(message,status)=>response({error:message},status);
const changed="This number changed in another tab. Reload the client list before editing it again.";

export const clientPhoneTable=`CREATE TABLE IF NOT EXISTS practice_client_phones (
  client_id TEXT PRIMARY KEY REFERENCES clients(id) ON DELETE CASCADE,
  phone TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>=1)
)`;
export const hasClientPhones=async db=>Boolean(await first(db,"SELECT 1 AS present FROM sqlite_schema WHERE type='table' AND name='practice_client_phones'"));
export const clientPhoneIndex="CREATE INDEX IF NOT EXISTS practice_client_phones_number ON practice_client_phones(phone)";
export async function clientPhoneOverride(db,id){
  try{return await first(db,"SELECT phone,revision FROM practice_client_phones WHERE client_id=?",id);}
  catch(e){if(/no such table: (?:\w+\.)?practice_client_phones\b/i.test(String(e)))return null;throw e;}
}

async function readForm(req){
  if(!req.body||Number(req.headers.get("Content-Length")||0)>max)return null;
  const reader=req.body.getReader(),decode=new TextDecoder("utf-8",{fatal:true});
  let size=0,text="";
  try{
    for(;;){
      const {value,done}=await reader.read();if(done)break;
      size+=value.length;if(size>max){await reader.cancel();return null;}
      text+=decode.decode(value,{stream:true});
    }
    return new URLSearchParams(text+decode.decode());
  }catch{return null;}
}

// Routed only after the Worker verifies the owner’s Cloudflare Access identity.
export async function clientPhoneAdmin(req,db,{origin,normalizePhone}){
  const url=new URL(req.url);
  if(url.origin!==origin||req.headers.get("Sec-Fetch-Site")==="cross-site"||req.headers.get("Sec-Fetch-Site")==="same-site")
    return error("Form not available.",403);
  if(!db)return error("Client records are temporarily unavailable.",503);
  if(req.method==="GET"){
    const id=url.searchParams.get("client")||"",raw=url.searchParams.get("revision");
    if(!idPattern.test(id)||!/^\d{1,12}$/.test(raw||""))return error("Invalid client.",400);
    if(!await first(db,"SELECT id FROM clients WHERE id=?",id))return error("Client not found.",404);
    const current=await clientPhoneOverride(db,id),revision=current?.revision??0;
    if(revision!==Number(raw))return error(changed,409);
    return response({proof:await signAdminForm(req,{action,id,revision})});
  }
  if(req.method!=="POST")return error("Method not allowed.",405);
  if(!safeAdminPost(req,origin))return error("Form not available.",403);
  const fields=await readForm(req);
  if(!fields||fields.getAll("proof").length!==1||fields.getAll("phone").length!==1)return error("Check the phone number and try again.",400);
  const proof=await verifyAdminForm(req,fields.get("proof"),action);
  if(!proof||!idPattern.test(proof.id||"")||!Number.isSafeInteger(proof.revision)||proof.revision<0)return error("This edit expired. Try Save again.",403);
  const phone=normalizePhone(fields.get("phone"));
  if(!phone)return error("Enter a valid US or Canadian phone number.",400);
  if(!await hasClientPhones(db)){
    await db.prepare(clientPhoneTable).run();
    await db.prepare(clientPhoneIndex).run();
  }
  const r=await db.prepare(`INSERT INTO practice_client_phones(client_id,phone,revision)
    SELECT c.id,?,1 FROM clients c WHERE c.id=? AND (?=0 OR EXISTS(
      SELECT 1 FROM practice_client_phones p WHERE p.client_id=c.id AND p.revision=?))
    ON CONFLICT(client_id) DO UPDATE SET phone=excluded.phone,revision=practice_client_phones.revision+1
      WHERE practice_client_phones.revision=?`).bind(phone,proof.id,proof.revision,proof.revision,proof.revision).run();
  if(r.meta?.changes!==1)return error(changed,409);
  return response({phone,revision:proof.revision+1});
}

export const formatEditablePhone=phone=>/^\+1\d{10}$/.test(phone||"")?`(${phone.slice(2,5)}) ${phone.slice(5,8)}-${phone.slice(8)}`:phone;
export function renderPhoneEditor(client,escape,callLink=""){
  if(!idPattern.test(client.id||""))return escape(formatEditablePhone(client.phone)||"—");
  const name=escape(client.name||"client"), phone=formatEditablePhone(client.phone);
  return `<div class="client-phone-edit" data-client-phone="${escape(client.id)}" data-client-name="${name}" data-revision="${escape(client.phone_revision??0)}">
    <div class="client-phone-view"><button type="button" class="client-phone-trigger" aria-label="${phone?"Edit "+escape(phone):"Add phone"} for ${name}">${escape(phone||"Add phone")}</button>${callLink}</div>
    <form class="client-phone-form" action="${clientPhonePath}" method="post" hidden><input type="tel" name="phone" value="${escape(phone||"")}" maxlength="30" autocomplete="off" aria-label="Phone for ${name}" required><button type="submit" class="client-phone-save">Save</button><button type="button" class="client-phone-cancel" aria-label="Cancel phone edit">×</button></form>
    <small class="client-phone-note" role="status" aria-live="polite" hidden></small>
  </div>`;
}

export const clientPhoneCss=`
.client-phone-view,.client-phone-form{display:flex;align-items:center;gap:.35rem;white-space:nowrap}
.client-phone-form[hidden],.client-phone-view[hidden],.client-phone-note[hidden],.client-phone-call[hidden]{display:none}
.client-phone-trigger{min-height:38px;border:0;padding:.15rem .1rem;background:none;font:inherit;color:#69452e;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.client-phone-call{font-size:.78rem;margin-left:.2rem}
.client-phone-form input{width:9.2rem;min-width:8.7rem;min-height:36px;padding:.35rem .45rem;font:inherit;background:#fffdf8;border:1px solid #ac9d8a;border-radius:6px}
.client-phone-save,.client-phone-cancel{min-height:36px;padding:.3rem .55rem;border:1px solid #69452e;border-radius:6px;font:inherit;cursor:pointer}
.client-phone-save{background:#69452e;color:#fffdf8}.client-phone-cancel{color:#69452e;background:transparent}.client-phone-save:disabled{opacity:.65;cursor:wait}
.client-phone-note{display:block;color:#655d51;margin-top:.1rem;white-space:normal}.client-phone-note[data-error]{color:#8c361f}
`;

export const clientPhoneScript=String.raw`
(()=>{
 function note(widget,message,error=false){
  const n=widget.querySelector(".client-phone-note");n.hidden=!message;n.textContent=message;n.toggleAttribute("data-error",error);
 }
 function close(widget){
  const form=widget.querySelector("form"),view=widget.querySelector(".client-phone-view");
  if(form.dataset.saving)return;
  form.hidden=true;view.hidden=false;view.querySelector("button").focus({preventScroll:true});
 }
 document.addEventListener("click",event=>{
  const b=event.target.closest?.(".client-phone-trigger,.client-phone-cancel");if(!b)return;
  const widget=b.closest("[data-client-phone]"),form=widget.querySelector("form"),input=form.elements.phone;
  note(widget,"");
  if(b.classList.contains("client-phone-cancel"))return close(widget);
  widget.querySelector(".client-phone-view").hidden=true;form.hidden=false;input.value=input.defaultValue;input.select();input.focus({preventScroll:true});
 });
 document.addEventListener("keydown",event=>{
  const form=event.target.closest?.(".client-phone-form");if(!form||event.key!=="Escape"||form.dataset.saving)return;
  event.preventDefault();const widget=form.closest("[data-client-phone]");note(widget,"");close(widget);
 });
 document.addEventListener("submit",async event=>{
  const form=event.target;if(!form.matches?.(".client-phone-form"))return;
  event.preventDefault();if(form.dataset.saving)return;
  const widget=form.closest("[data-client-phone]"),input=form.elements.phone,button=form.querySelector(".client-phone-save");
  const base=form.action,phone=input.value;
  form.dataset.saving="yes";button.disabled=true;input.readOnly=true;note(widget,"Saving…");
  async function result(r){const d=await r.json().catch(()=>null);if(!r.ok||!d)throw new Error(d?.error||"Couldn’t save the phone. Try again.",{cause:"phone-editor"});return d;}
  let saved=false;
  try{
   const params=new URLSearchParams({client:widget.dataset.clientPhone,revision:widget.dataset.revision});
   const {proof}=await result(await fetch(base+"?"+params,{cache:"no-store",redirect:"error",headers:{Accept:"application/json"}}));
   const d=await result(await fetch(base,{method:"POST",body:new URLSearchParams({proof,phone}),redirect:"error",headers:{Accept:"application/json"}}));
   if(!/^\+1\d{10}$/.test(d.phone||"")||!Number.isSafeInteger(d.revision))throw new Error("Couldn’t verify the saved phone. Reload before trying again.",{cause:"phone-editor"});
   const formatted="("+d.phone.slice(2,5)+") "+d.phone.slice(5,8)+"-"+d.phone.slice(8);
   widget.dataset.revision=String(d.revision);input.defaultValue=input.value=formatted;
   const trigger=widget.querySelector(".client-phone-trigger");
   trigger.textContent=formatted;trigger.setAttribute("aria-label","Edit "+formatted+" for "+widget.dataset.clientName);
   const call=widget.querySelector(".client-phone-call");if(call)call.hidden=false;
   note(widget,"Phone saved.");saved=true;
  }catch(e){note(widget,e.cause==="phone-editor"?e.message:"Couldn’t save the phone. Try again.",true);}
  finally{delete form.dataset.saving;button.disabled=false;input.readOnly=false;if(saved)close(widget);else input.focus({preventScroll:true});}
 });
})();
`;
