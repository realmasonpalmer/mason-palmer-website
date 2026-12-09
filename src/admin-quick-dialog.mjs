// The modal enhances only the existing signed, owner-only booking forms.
// Standard form navigation remains available if dialog or fetch is unsupported.
export const quickDialogMarkup='<dialog id="quick-picker" aria-labelledby="quick-picker-title"><span id="quick-picker-title" class="quick-sr-only" tabindex="-1">Choose a client</span><p id="quick-picker-status" role="status" hidden></p><div id="quick-picker-body"></div></dialog>';
export const quickDialogScript=String.raw`
(() => {
  const dialog=document.getElementById("quick-picker");
  if(!dialog||typeof dialog.showModal!=="function"||typeof fetch!=="function")return;
  const panel=document.getElementById("quick-picker-body"), notice=document.getElementById("quick-picker-status"), title=document.getElementById("quick-picker-title");
  const allowed=new Set(["/admin/actions/quick-client","/admin/actions/quick-review","/admin/actions/quick-pay","/admin/actions/quick-confirm","/admin/actions/quick-retry"]);
  let opener=null,busy=false,confirmed=false,timer=0,lookup=null,generation=0;
  const announce=text=>{notice.textContent=text;notice.hidden=!text};
  const formsData=(form,submitter)=>new URLSearchParams(new FormData(form,submitter||undefined));
  const load=async(form,submitter,signal)=>{
    const path=new URL(form.action,location.href);
    if(path.origin!==location.origin||!allowed.has(path.pathname))throw Error("bad route");
    const res=await fetch(path,{method:"POST",body:formsData(form,submitter),credentials:"same-origin",cache:"no-store",redirect:"error",signal});
    if(!res.headers.get("content-type")?.includes("text/html"))throw Error("Unexpected response");
    const body=new DOMParser().parseFromString(await res.text(),"text/html").getElementById("admin-content");
    if(!body)throw Error("Not authorized");
    body.querySelectorAll("script").forEach(x=>x.remove());
    return body;
  };
  function stopLookup(){clearTimeout(timer);lookup?.abort();lookup=null;generation++;}
  document.addEventListener("submit",async e=>{
    const form=e.target;
    if(!(form instanceof HTMLFormElement))return;
    const initial=form.matches("#quick-booking form[action='/admin/actions/quick-client']");
    if(!initial&&!panel.contains(form))return;
    const path=new URL(form.action,location.href);
    if(path.origin!==location.origin||!allowed.has(path.pathname))return;
    e.preventDefault();
    if(busy)return;
    stopLookup();
    if(initial){opener=e.submitter;confirmed=false;panel.replaceChildren();dialog.showModal();}
    busy=true;
    const btn=e.submitter;
    announce(initial?"Opening client search…":path.pathname.endsWith("quick-confirm")?"Booking appointment…":"Loading…");
    try{
      const requested=await load(form,btn,AbortSignal.timeout(18000));
      if(!dialog.open)return;
      const heading=requested.querySelector("h1");
      if(heading?.textContent.trim()==="Appointment confirmed")confirmed=true;
      if(heading?.textContent.trim()==="Choose a client")heading.remove();
      panel.replaceChildren(...requested.childNodes);
      announce("");
      const first=panel.querySelector("#quick-search")||panel.querySelector("h1,h2")||title;
      if(first.matches("h1,h2"))first.tabIndex=-1;
      first.focus();
    }catch{
      announce(initial?"Couldn’t open client search. Close this box and try the slot again.":path.pathname.endsWith("quick-confirm")?
        "Couldn’t verify the result. Check the calendar before starting a new booking; retrying this review won’t duplicate it.":
        "Couldn’t load that step. Your selection is still here; try again.");
    }finally{busy=false;}
  });
  panel.addEventListener("input",e=>{
    const input=e.target;
    if(!(input instanceof HTMLInputElement)||input.id!=="quick-search"||busy)return;
    const form=input.form,results=panel.querySelector("#quick-client-results");
    if(!form||!results)return;
    stopLookup();
    const my=generation;
    results.replaceChildren();
    if(input.value.trim().length<2){announce("");return;}
    timer=setTimeout(async()=>{
      lookup=new AbortController();announce("Searching…");
      try{
        const next=await load(form,null,AbortSignal.any([lookup.signal,AbortSignal.timeout(10000)]));
        const matches=next.querySelector("#quick-client-results");
        if(!matches)throw Error("No results section");
        if(my!==generation||!dialog.open)return;
        results.replaceChildren(...matches.childNodes);announce("");
      }catch(e){if(my===generation&&e.name!=="AbortError")announce("Search couldn’t load. Try Search again.");}
    },220);
  });
  dialog.addEventListener("cancel",e=>{if(busy)e.preventDefault();});
  const outside=e=>{
    const r=dialog.getBoundingClientRect();
    return e.target===dialog&&(e.clientX<r.left||e.clientX>=r.right||e.clientY<r.top||e.clientY>=r.bottom);
  };
  let downOutside=false;
  dialog.addEventListener("pointerdown",e=>{downOutside=outside(e);});
  dialog.addEventListener("click",e=>{if(downOutside&&outside(e)&&!busy)dialog.close();downOutside=false;});
  panel.addEventListener("click",e=>{
    const link=e.target.closest?.("a");
    if(!link)return;
    const to=new URL(link.href,location.href);
    if(to.origin===location.origin&&to.pathname==="/admin"&&to.hash==="#quick-booking"){
      e.preventDefault();if(!busy)dialog.close();
    }
  });
  dialog.addEventListener("close",async()=>{
    stopLookup();panel.replaceChildren();announce("");
    opener?.focus();
    if(!confirmed)return;
    confirmed=false;
    try{
      const response=await fetch(location.href,{credentials:"same-origin",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12000)});
      if(!response.ok)return;
      const html=new DOMParser().parseFromString(await response.text(),"text/html");
      for(const id of ["quick-booking","today"]){
        const next=html.getElementById(id), current=document.getElementById(id);
        if(next&&current)current.replaceWith(next);
      }
    }catch{}
  });
})();
`;
