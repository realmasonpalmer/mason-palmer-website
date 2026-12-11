export const leadTableStyles=`
.lead-table-wrap{border:1px solid #ded5c9;border-radius:14px;background:#fffdf8}
.lead-table-wrap table{margin:0;border-collapse:separate;border-spacing:0;width:100%}
.lead-table-wrap thead th{background:#eee7dc;color:#554536;white-space:nowrap;padding:0.75rem}
.lead-table-wrap td{padding:0.75rem}
.lead-table-wrap th,.lead-table-wrap td:not(:first-child){white-space:nowrap}
.lead-table-wrap tr:last-child td{border-bottom:0}
.lead-table-wrap th button[data-lead-sort]{font:inherit;font-weight:700;color:inherit;background:none;border:0;box-shadow:none;padding:0;min-height:28px;cursor:pointer}
.lead-table-wrap [aria-sort] button{color:#734a30}
.lead-table-wrap [hidden]{display:none!important}
.lead-stage-control summary{cursor:pointer}.lead-stage-control .pipe-move{margin-top:.5rem}
.lead-columns{position:relative;margin:0 0 0.75rem;display:flex;justify-content:flex-end}
.lead-columns summary{cursor:pointer;background:#654530;color:#fffdf8;padding:.65rem .95rem;border-radius:10px;font-weight:700;width:max-content}
.lead-columns-options{position:absolute;right:0;top:calc(100% + .4rem);z-index:3;border:1px solid #ded5c9;border-radius:14px;background:#fffdf8;padding:.85rem 1rem;min-width:min(16rem,90vw);box-shadow:0 8px 26px #30241d20}
.lead-columns-options strong{display:block;margin-bottom:.45rem}
.lead-columns-options label{display:flex;align-items:center;gap:.65rem;padding:.3rem 0;margin:0;font-weight:normal;cursor:pointer}
.lead-columns-options input{accent-color:#654530}
`;

export function compareLeadValues(a,b,direction){
 a=String(a??"").trim(); b=String(b??"").trim();
 if(!a||!b)return a? -1:b?1:0;
 return direction*a.localeCompare(b,"en",{numeric:true,sensitivity:"base"});
}

export const leadTableScript=`(()=>{
 const table=document.querySelector("[data-all-lead-table]"),picker=document.querySelector("[data-lead-columns]");
 if(!table||!picker)return;
 const key="practice.allLeadColumns.v1", choices=[...picker.querySelectorAll("input[data-lead-col-choice]")];
 const body=table.tBodies[0], rows=[...body.querySelectorAll("tr[data-task]")];
 const buttons=[...table.querySelectorAll("[data-lead-sort]")];
 const compare=${compareLeadValues.toString()};
 let sortKey="",direction=1;
 const cells=col=>table.querySelectorAll('[data-lead-col="'+col+'"]');
 const show=(col,on)=>{cells(col).forEach(el=>el.hidden=!on);};
 let saved;try{saved=JSON.parse(localStorage.getItem(key));}catch{}
 for(const input of choices){
  const col=input.dataset.leadColChoice;
  if(typeof saved?.[col]==="boolean")input.checked=saved[col];
  show(col,input.checked);
 }
 const sortStorage="practice.allLeadsSort.v1";
 const storeSort=()=>{try{if(sortKey)sessionStorage.setItem(sortStorage,JSON.stringify({column:sortKey,direction}));else sessionStorage.removeItem(sortStorage);}catch{}};
 const resetSort=()=>{
  sortKey="";direction=1;
  for(const button of buttons){button.parentElement.removeAttribute("aria-sort");button.lastElementChild.textContent="↕";}
  body.append(...rows);storeSort();
 };
 picker.addEventListener("change",ev=>{
  const input=ev.target;
  if(!input.matches("input[data-lead-col-choice]"))return;
  const col=input.dataset.leadColChoice;
  show(col,input.checked);
  if(!input.checked&&col===sortKey)resetSort();
  try{localStorage.setItem(key,JSON.stringify(Object.fromEntries(choices.map(x=>[x.dataset.leadColChoice,x.checked]))));}catch{}
 });
 document.addEventListener("click",ev=>{if(picker.open&&!picker.contains(ev.target))picker.open=false;});
 picker.addEventListener("keydown",ev=>{if(ev.key==="Escape"&&picker.open){picker.open=false;picker.querySelector("summary")?.focus();}});
 const applySort=(button,dir)=>{
  const col=button.dataset.leadSort;direction=dir;sortKey=col;
  for(const other of buttons){
   if(other===button)other.parentElement.setAttribute("aria-sort",direction===1?"ascending":"descending");
   else other.parentElement.removeAttribute("aria-sort");
   other.lastElementChild.textContent=other===button?(direction===1?"↑":"↓"):"↕";
  }
  const values=new Map(rows.map(row=>[row,row.querySelector('[data-lead-col="'+col+'"]')?.dataset.sortValue||""]));
  body.append(...rows.slice().sort((a,b)=>compare(values.get(a),values.get(b),direction)));
 };
 const restoreSort=()=>{
  try{
   const saved=JSON.parse(sessionStorage.getItem(sortStorage));
   const match=buttons.find(b=>b.dataset.leadSort===saved?.column&&!b.parentElement.hidden);
   if(match&&(saved.direction===1||saved.direction===-1))applySort(match,saved.direction);
   else if(sortKey)resetSort();
  }catch{}
 };
 for(const button of buttons)button.addEventListener("click",()=>{applySort(button,sortKey===button.dataset.leadSort?-direction:1);storeSort();});
 restoreSort();
 if(typeof window!=="undefined")window.addEventListener?.("pageshow",ev=>{if(ev.persisted)restoreSort();});
})();`;
