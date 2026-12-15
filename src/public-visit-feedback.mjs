const REVIEW_LINK = "https://maps.app.goo.gl/N6SCVha3LxzNRSy6A";
const CONTACT = "hello@masonpalmer.co";
const PATHS = new Set(["/feedback","/feedback/review","/feedback/contact"]);
const emailPattern = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const escape = (s) => String(s || "").replace(/[&<>"']/g,(c)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const reviewAction = `<a class="button" href="${REVIEW_LINK}" rel="noreferrer">Leave a Google review</a>`;
const privateAction = '<a class="button" href="/feedback/contact">Send private feedback</a>';
const back = '<a class="back" href="/feedback">Back to feedback</a>';

export function isVisitFeedbackPath(path) {
  return PATHS.has(path.replace(/\/$/,""));
}

function page(req, title, intro, content, status=200) {
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | Mason Palmer</title><link rel="stylesheet" href="/visit-feedback.css"><main><header><span>MASON PALMER</span><span>MASSAGE &amp; MOVEMENT</span></header><section aria-labelledby="title"><p class="eyebrow">AFTER YOUR VISIT</p><h1 id="title">${title}</h1><p class="intro">${intro}</p>${content}</section></main></html>`;
  return new Response(req.method==="HEAD"?null:html,{status,headers:{
    "Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow",
    "X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer",
    "Content-Security-Policy":"default-src 'none'; style-src 'self'; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"
  }});
}

function contact(req, {name="",email="",message="",token=crypto.randomUUID(),error="",status=200}={}) {
  return page(req,"Tell me how it went","I’d like to know what I could have done better. Your message goes directly to me.",
    `${error?`<p role="alert" class="notice">${error}</p>`:""}
    <form method="post" action="/feedback/contact" enctype="application/x-www-form-urlencoded">
      <input type="hidden" name="token" value="${escape(token)}">
      <div hidden><label>Leave this blank<input name="website" tabindex="-1" autocomplete="off"></label></div>
      <div class="row"><label>Name (optional)<input name="name" maxlength="100" autocomplete="name" value="${escape(name)}"></label>
      <label>Email if you’d like a reply<input type="email" name="email" maxlength="254" autocomplete="email" value="${escape(email)}"></label></div>
      <label>Your feedback<textarea name="message" rows="5" required maxlength="3000" aria-describedby="privacy-note">${escape(message)}</textarea></label>
      <small id="privacy-note">Please leave out medical or other sensitive details.</small>
      <button class="button primary" type="submit">Send feedback</button>
    </form><div class="options">${reviewAction}</div>${back}`,status);
}

function received(req) {
  return page(req,"Thank you for telling me","Your note was sent privately to Mason.",`<div class="options">${reviewAction}</div>${back}`);
}

async function boundedForm(req) {
  const limit=40000;
  if(Number(req.headers.get("Content-Length")||0)>limit||!req.body)throw new Error();
  const reader=req.body.getReader(), decoder=new TextDecoder("utf-8",{fatal:true});
  let received=0, body="";
  while(true){
    const {done,value}=await reader.read();
    if(done)break;
    received+=value.byteLength;
    if(received>limit){await reader.cancel();throw new Error();}
    body+=decoder.decode(value,{stream:true});
  }
  return new URLSearchParams(body+decoder.decode());
}

export async function visitFeedback(req,env,{origin,sendMail}) {
  const path=new URL(req.url).pathname.replace(/\/$/,"");
  if(req.method==="GET"||req.method==="HEAD"){
    if(path==="/feedback/contact")return contact(req);
    if(path==="/feedback/review")return page(req,"Thank you for coming in","If you’d like, share an honest review of your visit or send me a private note.",`<div class="options">${reviewAction}${privateAction}</div>${back}`);
    return page(req,"Did you enjoy your visit?","I’d love to hear how your massage went.",`<div class="options answers"><a class="button" href="/feedback/review">Yes, I enjoyed it</a><a class="button" href="/feedback/contact">No, not quite</a></div><div class="options alternate">${reviewAction}${privateAction}</div>`);
  }
  if(req.method!=="POST"||path!=="/feedback/contact")return new Response(null,{status:405,headers:{Allow:path==="/feedback/contact"?"GET, HEAD, POST":"GET, HEAD"}});
  if(new URL(req.url).origin!==origin||req.headers.get("Origin")!==origin)return new Response(null,{status:403});
  if(!/^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(req.headers.get("Content-Type")||""))return new Response(null,{status:415});
  let form;
  try{form=await boundedForm(req);}catch{return new Response(null,{status:413});}
  const field=(key)=>(form.get(key)||"").trim();
  if(field("website"))return received(req);
  const fields={name:field("name").slice(0,100),email:field("email").slice(0,254),message:field("message").slice(0,3000)};
  if(!fields.message||field("message").length>3000||field("name").length>100||field("email").length>254||(fields.email&&!emailPattern.test(fields.email))){
    return contact(req,{...fields,error:"Enter your feedback and check your email address if you included one.",status:400});
  }
  const token=field("token");
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token))return contact(req,{...fields,error:"This form expired. Try sending your message again.",status:400});
  try{
    const ip=req.headers.get("CF-Connecting-IP");
    if(!env.FULL_INTAKE_RATE||!ip)throw new Error();
    const rate=await env.FULL_INTAKE_RATE.limit({key:"visit-feedback:"+ip});
    if(!rate.success)return contact(req,{...fields,token,error:"Too many attempts. Wait a minute and try again.",status:429});
    const text=`Private visit feedback\n\nName: ${fields.name||"Not provided"}\nReply email: ${fields.email||"Not provided"}\n\n${fields.message}`;
    const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
    const hash=Array.from(new Uint8Array(bytes),(x)=>x.toString(16).padStart(2,"0")).join("");
    await sendMail(env,`visit-feedback/${token}/${hash}`,{to:CONTACT,subject:"Private visit feedback",text});
  }catch{
    return contact(req,{...fields,token,error:`Your message wasn’t sent. Try again or email ${CONTACT}.`,status:503});
  }
  return received(req);
}
