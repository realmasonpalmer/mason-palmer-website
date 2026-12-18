const $=s=>document.querySelector(s);
const params=new URLSearchParams(location.search);
const cents={6:135000,12:240000};
const read=k=>{try{return sessionStorage.getItem(k)}catch{return null}};
let buyer={};try{buyer=JSON.parse(read("portal-buyer")||"{}")||{}}catch{}
const ref=params.get("ref")||read("practice-referral")||"";
const pack=params.get("pack")==="12"?"12":"6";
let teardown=null,turn=0;
const attempts={};

const show=id=>{for(const x of ["pay-wait","pay-6","pay-12","pay-error"])$("#"+x).hidden=x!==id;};
async function checkout(size,embedded){
 // One attempt per package, so asking again reuses the same Stripe checkout.
 attempts[size+embedded]??=crypto.randomUUID();
 const r=await fetch("/api/client-portal",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
  action:"buy",pack:"p"+size,cents:cents[size],attempt:attempts[size+embedded],embedded,
  ...(buyer.email?{email:buyer.email}:{}),...(buyer.lead?{lead:buyer.lead}:{}),...(/^[0-9a-f]{32}$/.test(ref)?{referral:ref}:{})})});
 const d=await r.json();
 if(!r.ok)throw Object.assign(Error(d.error),{shown:d.error});
 return d;
}
async function open(size,embedded=true){
 const mine=++turn;
 // Stripe allows one embedded form at a time.
 teardown?.();teardown=null;show("pay-wait");
 try{
  let d=await checkout(size,embedded);
  if(mine!==turn)return;
  if(d.checkout){
   show("pay-"+size);
   try{
    const done=await window.mountPracticeCheckout(d.checkout,$("#pay-"+size));
    if(mine!==turn){done();return;}
    teardown=done;return;
   }catch{
    if(mine!==turn)return;
    // Blocked or failed card form: Stripe's own page still works.
    show("pay-wait");d=await checkout(size,false);if(mine!==turn)return;
   }
  }
  location.replace(d.url);
 }catch(e){
  if(mine!==turn)return;
  $("#pay-error-text").textContent=e.shown||"Checkout couldn’t open. You haven’t been charged. Please try again.";show("pay-error");
 }
}
$("#pay-retry").onclick=()=>{for(const k in attempts)delete attempts[k];open(pack);};
const back=$("#change-package");
back.href="/book/?plan="+pack+"&from=checkout"+(/^[0-9a-f]{32}$/.test(ref)?"&ref="+ref:"");
back.onclick=e=>{
 if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
 ++turn;teardown?.();teardown=null;
 // Reuse the prior booking form where possible, but never navigate to an unrelated referrer.
 let previous;try{previous=new URL(document.referrer)}catch{return;}
 if(previous.origin===location.origin&&(previous.pathname==="/book/"||previous.pathname==="/book")&&history.length>1){
  e.preventDefault();history.back();
 }
};
// Contact details come first, so a visit without a saved lead starts on the booking page.
if(!buyer.lead&&!params.has("direct"))location.replace("/book/?plan="+pack+"&from=checkout"+(/^[0-9a-f]{32}$/.test(ref)?"&ref="+ref:""));
else if(params.get("checkout")==="cancelled"){
 history.replaceState(null,"","?pack="+pack);
 $("#banner").textContent="Checkout closed. You haven’t been charged.";$("#banner").hidden=false;
 $("#pay-error-text").textContent="Ready when you are.";$("#pay-retry").textContent="Continue to checkout";show("pay-error");
}else open(pack);
