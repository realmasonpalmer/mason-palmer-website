(() => {
  let loading;
  const SRC="https://js.stripe.com/clover/stripe.js";
  function stripeJs(){
    if(typeof window.Stripe==="function")return Promise.resolve(window.Stripe);
    if(!loading)loading=new Promise((resolve,reject)=>{
      const script=document.createElement("script");
      script.src=SRC;
      script.onload=()=>typeof window.Stripe==="function"?resolve(window.Stripe):reject(Error("Stripe unavailable"));
      script.onerror=()=>reject(Error("Stripe unavailable"));
      document.head.append(script);
    }).catch(error=>{loading=null;throw error;});
    return loading;
  }
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const appearance={
    theme:"flat",
    variables:{colorPrimary:"#8a6a4d",colorBackground:"#ffffff",colorText:"#26221d",colorTextSecondary:"#7a6e60",
      colorDanger:"#b3261e",fontFamily:"Inter, system-ui, sans-serif",fontSizeBase:"16px",borderRadius:"10px",spacingUnit:"4px"},
    rules:{
      ".Input":{border:"1px solid #dcd0bd",boxShadow:"none",padding:"14px"},
      ".Input:focus":{border:"1px solid #8a6a4d",boxShadow:"0 0 0 4px rgba(138,106,77,.15)"},
      ".Label":{fontWeight:"600",fontSize:"12px",color:"#5b5044"},
      ".Tab, .Block":{border:"1px solid #dcd0bd",boxShadow:"none"}
    }
  };
  // Test keys work only so the sandbox harness can run. The server only creates live sessions.
  window.mountPracticeCheckout=async(data, root)=>{
    if(!root||!/^pk_(?:live|test)_[A-Za-z0-9_]+$/.test(data?.publishableKey||"")||
       typeof data?.clientSecret!=="string"||data.clientSecret.length>2048||
       !/^cs_(?:live|test)_[A-Za-z0-9]+_secret_(?:[A-Za-z0-9_]|%[0-9a-fA-F]{2})+$/.test(data.clientSecret))throw Error("Invalid payment setup");
    const Stripe=await stripeJs();
    root.replaceChildren();
    root.classList.add("pc");
    const title=el("h3","pc-title","Select a payment method"),express=el("div","pc-express"),
      cardRow=el("button","pc-method","Credit or debit card"),panel=el("div","pc-panel"),
      mount=el("div","pc-element"),button=el("button","pc-pay","Pay"),error=el("p","pc-error"),
      secure=el("p","pc-secure","Encrypted by Stripe · Your card is never stored on our site");
    cardRow.type="button";cardRow.setAttribute("aria-expanded","false");panel.hidden=true;
    button.type="button";button.disabled=true;error.setAttribute("role","alert");
    panel.append(mount,button);
    root.append(...(data.detail?[el("p","pc-detail",data.detail)]:[]),title,express,cardRow,panel,error,secure);
    const checkout=Stripe(data.publishableKey).initCheckout({clientSecret:data.clientSecret,elementsOptions:{appearance}});
    let busy=false,actions=null,payment=null,ece=null,card=false;
    const getActions=async()=>actions||(actions=(await checkout.loadActions()).actions);
    const label=s=>{const total=s?.total?.total?.amount;button.textContent=total?"Pay "+total:"Pay";};
    checkout.on("change",s=>{label(s);button.disabled=busy||!s.canConfirm;});
    try{
      ece=checkout.createExpressCheckoutElement({paymentMethods:{link:"auto",applePay:"never",googlePay:"never",amazonPay:"never",paypal:"never",klarna:"never"},buttonHeight:52});
      ece.on("ready",e=>{if(!e?.availablePaymentMethods)express.hidden=true;});
      ece.on("confirm",async e=>{
        error.textContent="";
        const r=await (await getActions()).confirm({expressPaymentType:e.expressPaymentType});
        if(r?.type==="error")error.textContent=r.error?.message||"Payment didn’t go through. Please try again.";
      });
      ece.mount(express);
    }catch{express.hidden=true;}
    cardRow.onclick=()=>{
      card=!card;panel.hidden=!card;cardRow.setAttribute("aria-expanded",String(card));cardRow.classList.toggle("open",card);
      if(card&&!payment){
        payment=checkout.createPaymentElement({layout:{type:"tabs"},wallets:{applePay:"never",googlePay:"never",link:"never"},
          fields:{billingDetails:{address:"if_required"}},terms:{card:"never"}});
        payment.mount(mount);
      }
    };
    button.onclick=async()=>{
      if(busy)return;busy=true;button.disabled=true;error.textContent="";
      button.classList.add("busy");
      try{
        const r=await (await getActions()).confirm();
        if(r?.type==="error"){error.textContent=r.error?.message||"Your card couldn’t be charged. Please try again.";}
      }catch{error.textContent="Something went wrong. Please try again.";}
      busy=false;button.classList.remove("busy");button.disabled=false;
    };
    return ()=>{try{payment?.destroy?.();ece?.destroy?.();}catch{}root.replaceChildren();root.classList.remove("pc");};
  };
})();
