// Tap or click outside an open dialog to close it. Sends the same cancel event as
// Escape, so a dialog that is busy (on a call, sending, saving) can still refuse.
(()=>{
 const confirmClose=document.currentScript?.dataset.confirmClose!==undefined;
 const outside=e=>{
  const d=e.target;
  if(!(d instanceof HTMLDialogElement)||!d.open||d.dataset.outsideClose==="off")return null;
  const r=d.getBoundingClientRect();
  return e.clientX<r.left||e.clientX>=r.right||e.clientY<r.top||e.clientY>=r.bottom?d:null;
 };
 // Typed text is marked so a stray tap asks first. Drafts the CRM filled in don't count.
 const typed='[data-user-typed]';
 document.addEventListener("input",e=>{
  if(e.isTrusted&&e.target.matches?.("textarea,input:not([type]),input[type=text],input[type=email],input[type=tel]"))e.target.dataset.userTyped="";
 },true);
 const unsaved=d=>{
  if(!confirmClose)return false;
  const roots=[d];
  for(const frame of d.querySelectorAll("iframe"))try{if(frame.contentDocument)roots.push(frame.contentDocument);}catch{}
  return roots.some(root=>[...root.querySelectorAll(typed)].some(x=>x.value.trim()));
 };
 // Both press and release must be outside, so selecting text past the edge never closes it.
 // The click listener sits on the dialog itself because iOS skips clicks it thinks nobody handles.
 document.addEventListener("pointerdown",e=>{
  const d=e.button===0&&outside(e);
  if(d)d.addEventListener("click",up=>{
   if(outside(up)!==d)return;
   if(unsaved(d)&&!window.confirm("Close this and lose what you typed?"))return;
   if(d.dispatchEvent(new Event("cancel",{cancelable:true}))&&d.open)d.close();
  },{once:true});
 },true);
})();
