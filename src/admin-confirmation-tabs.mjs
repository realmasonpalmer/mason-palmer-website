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
.confirmation-tabs a[aria-selected=true]{background:#28241f;color:#fffdf8;font-weight:650}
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
