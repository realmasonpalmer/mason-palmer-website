"use strict";
fetch("/api/booking/lead-entry",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(d=>{
  if(d?.shortAvailable===true)document.getElementById("short-offerings")?.removeAttribute("hidden");
}).catch(()=>{});
