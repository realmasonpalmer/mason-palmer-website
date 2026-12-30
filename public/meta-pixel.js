"use strict";
// Meta Pixel. Marketing pages load Meta's own script. Pages with a form never do:
// they only send a plain event ping with the site domain (as Meta does for health sites), so nothing a
// visitor types, and no private link code, can reach Meta.
(()=>{
  const PIXEL_ID="1698043515306703";
  const path=location.pathname;
  const live=location.hostname==="masonpalmer.co"&&/^\d{10,20}$/.test(PIXEL_ID)&&navigator.globalPrivacyControl!==true;
  const formPage=path.startsWith("/book/");
  const allowed=new Set(["PageView","Lead","Schedule","Contact"]);
  const cookie=name=>document.cookie.split("; ").find(c=>c.startsWith(name+"="))?.slice(name.length+1)||"";
  function ping(event){
    const u=new URL("https://www.facebook.com/tr/");
    u.search=new URLSearchParams({id:PIXEL_ID,ev:event,dl:location.origin,rl:"",if:"false",ts:String(Date.now()),noscript:"1"});
    for(const [key,name] of [["fbp","_fbp"],["fbc","_fbc"]])if(cookie(name))u.searchParams.set(key,cookie(name));
    // keepalive lets the ping finish when the page moves on to the thank-you step.
    fetch(u,{mode:"no-cors",credentials:"include",keepalive:true,referrerPolicy:"origin"}).catch(()=>{});
  }
  window.metaEvent=event=>{
    if(!live||!allowed.has(event))return;
    try{formPage?ping(event):window.fbq("track",event);}catch{}
  };
  if(!live)return;
  if(!formPage){
    const f=window.fbq=function(){f.callMethod?f.callMethod.apply(f,arguments):f.queue.push(arguments);};
    window._fbq||=f;f.push=f;f.loaded=true;f.version="2.0";f.queue=[];
    const s=document.createElement("script");s.async=true;s.src="https://connect.facebook.net/en_US/fbevents.js";document.head.append(s);
    f("set","autoConfig",false,PIXEL_ID);
    f("init",PIXEL_ID);
  }
  window.metaEvent("PageView");
})();
