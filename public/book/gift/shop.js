const $=selector=>document.querySelector(selector);
const amounts={250:"One private, 90-minute massage",500:"Two private, 90-minute massages",750:"Three private, 90-minute massages"};
const query=new URLSearchParams(location.search),amount=$("#gift-amount"),status=$("#gift-status");
const show=()=>{
  $("#gift-preview-value").textContent="$"+amount.value;
  $("#gift-preview-sessions").textContent=amounts[amount.value];
};
if(Object.hasOwn(amounts,query.get("amount")))amount.value=query.get("amount");
let attempt=null;
amount.onchange=()=>{attempt=null;show();};
show();
const purchase=$("#gift-store-form button");
const unavailable=()=>{status.textContent="Gift card checkout isn’t available right now. Please try again shortly.";};
fetch("/api/gift-card",{cache:"no-store"}).then(async r=>{
  if(!r.ok||!(await r.json()).enabled){unavailable();return;}
  purchase.disabled=false;
  if(query.has("paid"))status.textContent="If your payment completed, your digital gift card will arrive by email.";
}).catch(unavailable);
$("#gift-store-form").onsubmit=async event=>{
  event.preventDefault();
  const button=event.currentTarget.querySelector("button");
  if(button.disabled||!Object.hasOwn(amounts,amount.value))return;
  button.disabled=true;amount.disabled=true;status.textContent="";
  try{
    const response=await fetch("/api/gift-card",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({sku:amount.value,attempt:attempt||=crypto.randomUUID()})});
    const data=await response.json();
    if(!response.ok||typeof data.url!=="string"||!data.url.startsWith("https://checkout.stripe.com/"))throw Error();
    location.assign(data.url);
  }catch{status.textContent="We couldn’t open checkout. Please try again.";}
  finally{button.disabled=false;amount.disabled=false;}
};
