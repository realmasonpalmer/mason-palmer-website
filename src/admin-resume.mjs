// Session-scoped navigation. Client search terms never enter URLs.
export function validCalendarPosition(date,view){
 if(!["day","week","month"].includes(view)||typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
 const parsed=new Date(date+"T12:00:00Z");
 if(!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==date)return null;
 return {date,view};
}

export const adminResumeScript=`(()=>{
 const get=k=>{try{return JSON.parse(sessionStorage.getItem("practice.nav."+k+".v1"));}catch{return null;}};
 const set=(k,v)=>{try{if(v)sessionStorage.setItem("practice.nav."+k+".v1",JSON.stringify(v));else sessionStorage.removeItem("practice.nav."+k+".v1");}catch{}};
 const position=${validCalendarPosition.toString()};
 const restore=()=>{
  const calendar=get("calendar");
  const selected=position(calendar?.date,calendar?.view);
  for(const link of document.querySelectorAll("aside a[data-resume-calendar]")){
   link.href=selected?"/admin?"+new URLSearchParams({quickDate:selected.date,quickView:selected.view})+"#quick-booking":"/admin";
  }
 };
 const calendar=document.querySelector("#quick-booking[data-calendar-date]");
 const current=position(calendar?.dataset.calendarDate,calendar?.dataset.calendarView);
 if(current)set("calendar",current);
 restore();
 window.addEventListener("pageshow",e=>{if(e.persisted){if(current)set("calendar",current);restore();}});
})();`;

export const clientResumeScript=`(()=>{
 const key="practice.nav.clients.v1";
 const get=()=>{try{return JSON.parse(sessionStorage.getItem(key));}catch{return null;}};
 const set=v=>{try{if(v)sessionStorage.setItem(key,JSON.stringify(v));else sessionStorage.removeItem(key);}catch{}};
 const directory=document.querySelector("[data-client-directory-page]");
 if(directory){
  const q=directory.querySelector("#client-query")?.defaultValue?.trim().slice(0,100)||"";
  const page=Number(directory.dataset.clientDirectoryPage);
  set(q||(Number.isInteger(page)&&page>1)?{q,page}:null);
 }
 document.addEventListener("click",e=>{
  const back=e.target.closest("main a[data-resume-clients]");
  if(!back||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  const saved=get(),q=typeof saved?.q==="string"?saved.q.slice(0,100):"";
  const page=Number.isInteger(saved?.page)&&saved.page>1&&saved.page<=999999?saved.page:1;
  if(!q&&page===1)return;
  e.preventDefault();
  const form=document.createElement("form");form.method="post";form.action="/admin/clients";form.hidden=true;
  for(const [name,value] of [["q",q],["page",String(page)]]){const input=document.createElement("input");input.type="hidden";input.name=name;input.value=value;form.append(input);}
  document.body.append(form);form.submit();
 });
})();`;
