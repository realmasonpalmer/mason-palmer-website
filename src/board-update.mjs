// Applies a move, archive or drawer change to the open Kanban board without
// reloading the page. Cards that did not change keep their existing elements.
export const boardUpdateScript=String.raw`
(()=>{
 const board=document.querySelector?.("[data-crm-lead-board]");
 if(!board||typeof window==="undefined")return;
 const lanesOf=root=>Array.from(root.querySelectorAll(".pipe-lane"));
 const cardsOf=root=>Array.from(root.querySelectorAll("article[data-lead-card]"));
 const keyOf=card=>{try{const t=JSON.parse(card.dataset.task);return t.kind+":"+t.id;}catch{return "";}};
 // The signed proofs differ on every response, so compare what the card shows and its stage reference.
 const faceOf=card=>{
  const ref=card.querySelector("[data-kanban-content]")?.content.querySelector("form[data-lead-move-ref]")?.dataset.leadMoveRef||"";
  return [card.dataset.task,card.querySelector(".pipe-detail")?.textContent||"",ref].join("\n");
 };
 function apply(view){
  const next=view.querySelector("[data-crm-lead-board]"),lanes=lanesOf(board),nextLanes=next?lanesOf(next):[];
  if(!next||nextLanes.length!==lanes.length||nextLanes.some((lane,i)=>lane.getAttribute("aria-label")!==lanes[i].getAttribute("aria-label")))return false;
  const current=new Map(cardsOf(board).map(card=>[keyOf(card),card]));
  nextLanes.forEach((lane,i)=>{
   const list=cardsOf(lane).map(card=>{
    const old=current.get(keyOf(card));
    return old&&faceOf(old)===faceOf(card)?old:document.importNode(card,true);
   });
   const shown=cardsOf(lanes[i]);
   if(list.length!==shown.length||list.some((card,n)=>card!==shown[n])){
    const heading=lanes[i].querySelector("h2");
    const empty=lane.querySelector(".pipe-empty");
    lanes[i].replaceChildren(heading,...list,...(empty?[document.importNode(empty,true)]:[]));
   }
   const badge=lanes[i].querySelector(".pipe-count");if(badge)badge.textContent=String(list.length);
  });
  const total=document.querySelector(".pipe-head p"),nextTotal=view.querySelector(".pipe-head p");
  if(total&&nextTotal)total.textContent=nextTotal.textContent;
  window.dispatchEvent(new Event("crm-board-updated"));
  return true;
 }
 const parse=async response=>new DOMParser().parseFromString(await response.text(),"text/html");
 async function refresh(){
  try{
   const response=await fetch(location.pathname+location.search,{cache:"no-store",credentials:"same-origin",redirect:"error"});
   if(response.ok&&apply(await parse(response)))return;
  }catch{}
  location.reload();
 }
 // Returns a message only when the change was not confirmed.
 async function submit(form){
  let response,view;
  try{
   response=await fetch(form.getAttribute("action"),{method:"POST",body:new URLSearchParams(new FormData(form)),cache:"no-store",credentials:"same-origin"});
   view=await parse(response);
  }catch{return "Couldn’t confirm the change. Reload this view before trying again.";}
  if(!response.ok)return "This lead may have changed. Reload this view before trying again.";
  const drawer=form.closest("dialog[open]");
  if(drawer)(drawer.querySelector("button[aria-label='Close lead drawer']")||{click:()=>drawer.close()}).click();
  else form.remove();
  if(!apply(view))location.reload();
  window.dispatchEvent(new Event("crm-revenue-action"));
  return "";
 }
 window.crmBoard={refresh,submit};
})();
`;
