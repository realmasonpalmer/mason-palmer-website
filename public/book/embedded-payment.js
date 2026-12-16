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
    const mount=el("div","pc-element"),button=el("button","pc-pay","Pay"),error=el("p","pc-error"),secure=el("p","pc-secure","Encrypted by Stripe · Your card is never stored on our site");
    button.type="button";button.disabled=true;error.setAttribute("role","alert");
    root.append(...(data.detail?[el("p","pc-detail",data.detail)]:[]),mount,button,error,secure);
    const checkout=Stripe(data.publishableKey).initCheckout({clientSecret:data.clientSecret,elementsOptions:{appearance}});
    const payment=checkout.createPaymentElement({layout:{type:"tabs"},
      wallets:{applePay:"never",googlePay:"never",link:"auto"},fields:{billingDetails:{address:{country:"never",postalCode:"never"}}},terms:{card:"never"}});
    let busy=false,actions=null;
    const label=s=>{const total=s?.total?.total?.amount;button.textContent=total?"Pay "+total:"Pay";};
    checkout.on("change",s=>{label(s);button.disabled=busy||!s.canConfirm;});
    try{payment.mount(mount);}catch(e){payment.destroy?.();throw e;}
    button.onclick=async()=>{
      if(busy)return;busy=true;button.disabled=true;error.textContent="";
      button.classList.add("busy");
      try{
        const loaded=actions||(actions=(await checkout.loadActions()).actions);
        const r=await loaded.confirm();
        if(r?.type==="error"){error.textContent=r.error?.message||"Your card couldn’t be charged. Please try again.";}
      }catch(e){error.textContent="Something went wrong. Please try again.";}
      busy=false;button.classList.remove("busy");button.disabled=false;
    };
    return ()=>{try{payment.destroy?.();}catch{}root.replaceChildren();root.classList.remove("pc");};
  };
})();
