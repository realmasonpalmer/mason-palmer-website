const confirmationPath = "/admin/automations/confirmations";
export const confirmationTabs = Object.freeze([
  ["booking_confirmation","Booking"],
  ["reschedule_confirmation","Reschedule"],
  ["refund_confirmation","Refund"],
  ["gift_card_confirmation","Gift Card"],
]);
export const confirmationTab = value => confirmationTabs.some(([id])=>id===value)?value:confirmationTabs[0][0];
export const confirmationTabUrl = id=>confirmationPath+"?template="+confirmationTab(id);
const draftKey = "practice-confirmation-drafts-v1";
export const clearConfirmationDraftScript = id => `try{const s=JSON.parse(sessionStorage.getItem(${JSON.stringify(draftKey)})||"{}");delete s[${JSON.stringify(confirmationTab(id))}];sessionStorage.setItem(${JSON.stringify(draftKey)},JSON.stringify(s));}catch{}`;
export const confirmationTabsCss = `
.confirmation-tabs{display:flex;gap:.25rem;overflow-x:auto;border-bottom:1px solid #ded5c9;margin:1rem 0}
.confirmation-tabs a{flex:0 0 auto;display:block;padding:.7rem .85rem;border-radius:8px 8px 0 0;text-decoration:none}
.confirmation-tabs a[aria-selected=true],.confirmation-tabs a[aria-current=page]{background:#28241f;color:#fffdf8;font-weight:650}
.confirmation-tabs a:focus-visible{outline:2px solid #986a4e;outline-offset:-3px}
.confirmation-editor{max-width:62rem}
.confirmation-editor [data-confirmation-preview] button{background:#28241f;color:#fffdf8;font-weight:650;border:1px solid #28241f;padding:.55rem .9rem}
`;
export const confirmationTabsScript = `(()=>{
 const group=document.querySelector("[data-confirmation-tabs]");
 if(!group)return;
 const list=[...group.querySelectorAll("[role=tab]")];
 const panels=list.map(tab=>document.getElementById(tab.getAttribute("aria-controls")));
 const key=${JSON.stringify(draftKey)}, age=30*60*1000;
 const fields=panels.map(panel=>{
  const form=panel.querySelector("[data-confirmation-preview]"), inputs=form?.querySelectorAll("[name=subject],[name=body]");
  return inputs?.length===2?[...inputs]:[];
 });
 const base=fields.map(pair=>pair.map(input=>input.defaultValue));
 let stored={};
 try{stored=JSON.parse(sessionStorage.getItem(key)||"{}")||{};}catch{}
 fields.forEach((pair,i)=>{
  const value=stored[list[i].dataset.template];
  if(value&&Date.now()-value.saved<age&&pair.length===2&&Array.isArray(value.base)&&Array.isArray(value.draft)
     &&base[i].every((item,j)=>item===value.base[j])&&typeof value.draft[0]==="string"&&typeof value.draft[1]==="string"){
    pair.forEach((input,j)=>{input.value=value.draft[j];});
  }
 });
 const remember=()=>{
  const records={};
  fields.forEach((pair,i)=>{
   const draft=pair.map(input=>input.value);
   if(draft.some((value,j)=>value!==base[i][j]))records[list[i].dataset.template]={base:base[i],draft,saved:Date.now()};
  });
  try{sessionStorage.setItem(key,JSON.stringify(records));}catch{}
 };
 // Changes stay in the live fields as tabs switch; keep a session-only copy
 // for Preview/Back navigation. Never store a proof or a credential.
 group.closest("main")?.addEventListener("input",event=>{
  if(fields.some(pair=>pair.includes(event.target)))remember();
 });
 panels.forEach(panel=>panel.addEventListener("submit",remember));
 function show(index,focus){
  if(index<0)return;
  list.forEach((tab,i)=>{
   const selected=i===index;
   tab.setAttribute("aria-selected",String(selected));
   tab.tabIndex=selected?0:-1;
   panels[i].hidden=!selected;
  });
  if(focus)list[index].focus();
 }
 list.forEach((tab,i)=>{
  tab.addEventListener("click",event=>{
   if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
   event.preventDefault(); show(i,true); history.replaceState(null,"",tab.href);
  });
  tab.addEventListener("keydown",event=>{
   const next=event.key==="Home"?0:event.key==="End"?list.length-1:
    event.key==="ArrowLeft"?(i+list.length-1)%list.length:event.key==="ArrowRight"?(i+1)%list.length:-1;
   if(next<0)return;
   event.preventDefault();show(next,true);history.replaceState(null,"",list[next].href);
  });
 });
})();`;

export const bookingTextUrl=confirmationPath+"?template=booking_confirmation&channel=sms";
export const confirmationChannelCss=`
.confirmation-channel{display:inline-flex;gap:.25rem;padding:.25rem;background:#f3ece0;border:1px solid #e4d9c9;border-radius:11px;margin:.2rem 0 1rem}
.confirmation-channel a{padding:.56rem .9rem;border-radius:8px;line-height:1.25;text-decoration:none}
.confirmation-channel [aria-current=page]{background:#fffdf8;color:#292622;font-weight:700;box-shadow:0 1px 3px #29262223}
.confirmation-help{margin:.5rem 0 1rem}.confirmation-help summary,.confirmation-history>summary{cursor:pointer;font-weight:650}
.confirmation-history{padding:.95rem 1.1rem;margin:1rem 0;border:1px solid #e4d9c9;border-radius:10px;background:#fffdf8}
.confirmation-history section{border:0;padding:0}.confirmation-history section h2{font-size:1rem}
.confirmation-editor .confirmation-message{display:grid;gap:.35rem;font-weight:650}
.confirmation-editor .confirmation-message textarea{width:100%;min-height:8rem;resize:vertical}
.confirmation-text-example{white-space:pre-wrap;overflow-wrap:anywhere;background:#f3ece0;padding:.85rem 1rem;border-radius:12px;max-width:42ch}
.confirmation-ready{color:#544431;font-size:.9rem;margin:0 0 1rem}
.confirmation-editor .confirmation-primary{background:#28241f;color:#fffdf8;font-weight:650;border:1px solid #28241f;padding:.55rem .9rem}
`;
export const bookingTextPreviewScript=`(()=>{
 const input=document.getElementById("booking-sms-body"), preview=document.getElementById("booking-sms-preview");
 if(!input||!preview)return;
 const checkbox=input.form.elements.namedItem("enabled"), key="practice-booking-sms-draft-v1";
 const base=[input.defaultValue,checkbox.defaultChecked];
 try{
  if(new URL(location.href).searchParams.get("saved")==="1"){
   sessionStorage.removeItem(key);history.replaceState(null,"",${JSON.stringify(bookingTextUrl)});
  }else{
   const draft=JSON.parse(sessionStorage.getItem(key)||"null");
   if(draft&&Date.now()-draft.at<30*60*1000&&draft.base[0]===base[0]&&draft.base[1]===base[1]&&typeof draft.body==="string"){
    input.value=draft.body;if(!checkbox.disabled)checkbox.checked=draft.enabled===true;
   }
  }
 }catch{}
 function paint(){
  const text=input.value.trim().replaceAll("{{appointment_date}}","Tue, Jan 5 at 10:00 AM PT").replaceAll("{{location}}","Your appointment address");
  const url="https://masonpalmer.co/intake";
  const body=text.includes(url)?text:text+"\\nIntake: "+url;
  preview.textContent=/\\bReply STOP to opt out\\.?(?=\\s|$)/i.test(body)?body:body+"\\nReply STOP to opt out.";
 }
 function changed(){
  paint();try{sessionStorage.setItem(key,JSON.stringify({base,body:input.value,enabled:checkbox.checked,at:Date.now()}));}catch{}
 }
 input.addEventListener("input",changed);checkbox.addEventListener("change",changed);paint();
})();`;
