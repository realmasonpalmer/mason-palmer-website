// A short-lived courtesy marker, not authority to read or submit any client data.
export const paidBookingThanksPath="/book/thank-you";
const name="__Secure-mp-booking-thanks", duration=900, enc=new TextEncoder();
const bytesToHex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,"0")).join("");
const hexToBytes=hex=>Uint8Array.from(hex.match(/.{2}/g),n=>parseInt(n,16));
const key=secret=>crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const validSecret=secret=>typeof secret==="string"&&secret.length>=16;
export async function paidBookingIntakeCookie(secret,now=Date.now()){
 if(!validSecret(secret))return null;
 const claim="v1."+Math.floor(now/1000+duration)+"."+bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
 const hash=bytesToHex(await crypto.subtle.sign("HMAC",await key(secret),enc.encode("post-booking-intake:"+claim)));
 return name+"="+claim+"."+hash+"; Max-Age="+duration+"; Path="+paidBookingThanksPath+"; Secure; HttpOnly; SameSite=Lax";
}
export async function hasPaidBookingIntakeCookie(req,secret,now=Date.now()){
 if(!validSecret(secret))return false;
 const cookies=req.headers.get("Cookie")?.split(";").map(x=>x.trim()).filter(x=>x.startsWith(name+"="))||[];
 if(cookies.length!==1)return false;
 const value=cookies[0].slice(name.length+1);
 const match=/^(v1\.(\d{10})\.[a-f0-9]{32})\.([a-f0-9]{64})$/.exec(value);
 if(!match||Number(match[2])<=Math.floor(now/1000)||Number(match[2])>Math.floor(now/1000)+duration)return false;
 return crypto.subtle.verify("HMAC",await key(secret),hexToBytes(match[3]),enc.encode("post-booking-intake:"+match[1]));
}


const thanksHtml=`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Thank you | Mason Palmer</title><style>
:root{color-scheme:light;font:16px/1.6 system-ui,sans-serif;color:#31281f;background:#f6f1e8}
*{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 50% 0,#fffaf2 0,#f6f1e8 78%);min-height:100vh}
main{max-width:46rem;margin:0 auto;padding:clamp(2.4rem,10vh,7rem) clamp(1rem,5vw,2.5rem)}
.receipt{text-align:center;background:#fffaf3;border:1px solid #dfd0bc;border-radius:clamp(1rem,4vw,2.25rem);padding:clamp(2rem,8vw,4.5rem) clamp(1.2rem,6vw,3.8rem);box-shadow:0 24px 65px #593d1810}
.mark{width:3.2rem;height:3.2rem;border-radius:50%;display:grid;place-items:center;margin:0 auto 1.25rem;background:#eaddc9;color:#523925;font-size:1.45rem}
.kicker{color:#705237;font-size:.77rem;font-weight:750;letter-spacing:.14em;text-transform:uppercase;margin:0}
h1{font:600 clamp(2.3rem,7vw,4rem)/1.05 Georgia,serif;letter-spacing:-.035em;margin:.75rem auto 1rem;max-width:9em}
.lede{margin:0 auto 1.55rem;max-width:28rem;color:#5e4c3b}.cta{min-height:48px;display:inline-flex;align-items:center;justify-content:center;gap:.55rem;background:#3c2c21;color:#fffaf3;padding:.7rem 1.3rem;border-radius:999px;text-decoration:none;font-weight:650}
.cta:hover{background:#584032}.cta:focus-visible{outline:3px solid #946239;outline-offset:4px}
.signature{font:italic 1.25rem Georgia,serif;color:#705237;margin:1.6rem 0 0}
</style></head><body><main><section class="receipt" aria-labelledby="thanks">
<div class="mark" aria-hidden="true">✓</div><p class="kicker">Appointment confirmed</p>
<h1 id="thanks">Thank you. You’re booked.</h1>
<p class="lede">I’m looking forward to seeing you. Before your massage, please take a moment to fill out your intake form.</p>
<a class="cta" href="/intake">Complete intake form <span aria-hidden="true">→</span></a>
<p class="signature">Mason</p></section></main></body></html>`;
const thanksHeaders={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow"};
export async function paidBookingThanks(req,env,origin){
 const url=new URL(req.url);
 if(url.origin!==origin)return new Response(null,{status:404,headers:thanksHeaders});
 if(!["GET","HEAD"].includes(req.method))return new Response(null,{status:405,headers:{...thanksHeaders,Allow:"GET, HEAD"}});
 if(!await hasPaidBookingIntakeCookie(req,env.STRIPE_WEBHOOK_SECRET).catch(()=>false))
  return new Response(null,{status:303,headers:{...thanksHeaders,Location:"/book/"}});
 if(url.search)return new Response(null,{status:303,headers:{...thanksHeaders,Location:paidBookingThanksPath}});
 return new Response(req.method==="HEAD"?null:thanksHtml,{headers:{...thanksHeaders,"Content-Type":"text/html; charset=utf-8",
  "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"}});
}
