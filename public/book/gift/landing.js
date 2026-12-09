fetch("/api/gift-card",{cache:"no-store"}).then(r=>r.json()).then(data=>{
  if(!data.enabled)return;
  const intro=document.querySelector("#gift-buy-intro");
  if(intro)intro.textContent="Choose a gift card for a private, in-person massage in Portland. The digital card is emailed after payment.";
  document.querySelectorAll("[data-buy-gift]").forEach(link=>{
    const amount=link.dataset.buyGift;
    if(!["250","500","750"].includes(amount))return;
    link.href="/book/gift/?amount="+amount;
    link.textContent="Choose";
    link.setAttribute("aria-label","Choose $"+amount+" gift card");
  });
}).catch(()=>{});
