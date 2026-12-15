(() => {
  let loading;
  function stripeJs(){
    if(typeof window.Stripe==="function")return Promise.resolve(window.Stripe);
    if(!loading)loading=new Promise((resolve,reject)=>{
      const script=document.createElement("script");
      script.src="https://js.stripe.com/v3/";
      script.onload=()=>typeof window.Stripe==="function"?resolve(window.Stripe):reject(Error("Stripe unavailable"));
      script.onerror=()=>reject(Error("Stripe unavailable"));
      document.head.append(script);
    }).catch(error=>{loading=null;throw error;});
    return loading;
  }
  window.mountPracticeCheckout=async(data, root)=>{
    if(!root||!/^pk_live_[A-Za-z0-9_]+$/.test(data?.publishableKey||"")||
       typeof data?.clientSecret!=="string"||data.clientSecret.length>2048||
       !/^cs_live_[A-Za-z0-9]+_secret_(?:[A-Za-z0-9_]|%[0-9a-fA-F]{2})+$/.test(data.clientSecret))throw Error("Invalid payment setup");
    const Stripe=await stripeJs();
    const checkout=await Stripe(data.publishableKey).initEmbeddedCheckout({fetchClientSecret:async()=>data.clientSecret});
    try{checkout.mount(root);}catch(error){checkout.destroy();throw error;}
    return ()=>checkout.destroy();
  };
})();
