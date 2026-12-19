const $=selector=>document.querySelector(selector),$$=selector=>document.querySelectorAll(selector);
const query=new URLSearchParams(location.search),status=$("#gift-status"),buttons=$$("[data-buy]");
const money=cents=>"$"+(cents/100).toLocaleString("en-US");
let prices=null,attempt=null;

// Draw each green circle as its card comes into view.
const cards=$$("[data-gift]");
if(typeof IntersectionObserver==="undefined")cards.forEach(card=>card.classList.add("is-drawn"));
else{
  const seen=new IntersectionObserver(entries=>entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add("is-drawn");seen.unobserve(entry.target);}}),{threshold:.4});
  cards.forEach(card=>seen.observe(card));
}
const chosen=$('[data-gift="'+(["250","500","750"].includes(query.get("amount"))?query.get("amount"):"none")+'"]');
if(chosen){chosen.classList.add("is-chosen");if(!location.hash)chosen.scrollIntoView({block:"center"});}

// The server owns the price. When the holiday price ends, the page returns to regular prices.
function showPrices(data){
  prices=data.prices;
  $$("[data-holiday]").forEach(el=>{el.hidden=!data.holiday;});
  cards.forEach(card=>{
    const price=prices[card.dataset.gift],off=price<Number(card.dataset.gift)*100;
    card.querySelector("[data-price]").textContent=money(price);
    for(const part of ["regular","now","deal"])card.querySelector("[data-"+part+"]").hidden=!off;
  });
}
const unavailable=()=>{status.textContent="Gift card checkout isn’t available right now. Please try again shortly.";};
fetch("/api/gift-card",{cache:"no-store"}).then(async response=>{
  const data=response.ok?await response.json():null;
  if(!data?.enabled||!data.prices){unavailable();return;}
  showPrices(data);
  buttons.forEach(button=>{button.disabled=false;});
  if(query.has("paid")){status.textContent="Thank you. Once your payment goes through, your gift card will arrive by email.";status.scrollIntoView({block:"center"});}
}).catch(unavailable);
buttons.forEach(button=>button.addEventListener("click",async()=>{
  const sku=button.dataset.buy,label=button.textContent;
  if(attempt?.sku!==sku)attempt={sku,id:crypto.randomUUID()};
  buttons.forEach(other=>{other.disabled=true;});button.textContent="Opening checkout…";status.textContent="";
  try{
    const response=await fetch("/api/gift-card",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({sku,attempt:attempt.id,priceCents:prices[sku]})});
    const data=await response.json();
    if(response.status===409)throw Error(data.error);
    if(!response.ok||typeof data.url!=="string"||!data.url.startsWith("https://checkout.stripe.com/"))throw Error("We couldn’t open checkout. Please try again.");
    location.assign(data.url);
  }catch(error){
    status.textContent=error instanceof TypeError?"We couldn’t open checkout. Please try again.":error.message;
    status.scrollIntoView({block:"center"});
  }finally{buttons.forEach(other=>{other.disabled=false;});button.textContent=label;}
}));
