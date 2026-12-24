// /portal/, where a client signs in and follows their program.
// Sign-in is a single-use link sent to the address on the owner's list. The page never says
// whether an address is on that list. Every request reads access again, so pausing or removing
// someone takes effect on their next tap.
import {ensureRecordTables} from "./job-record-store.mjs";
import {readPhoto,readFile,fileReply,playerFor,isId} from "./course-media.mjs";
import {loadLive,filesOf} from "./course-publish.mjs";
import {accessFor} from "./portal-rules.mjs";
import {ensurePortalTables,clientByEmail,cleanEmail,isEmail,makeKey,dropKey,spendLink,sessionClient,underLimit,clearLimits,readMarks,setMark,clearMark,hashOf} from "./portal-store.mjs";
import {clientScreen,clientFrame,clientCss,canOpen,playScript,HELP_EMAIL} from "./portal-view.mjs";

export const programPortalPath="/portal/";
export const isProgramPortal=path=>["/portal","/portal/","/portal/enter"].includes(path);
const COOKIE="__Host-mp_portal",MINUTE=60000,DAY=86400000,LINK_MS=20*MINUTE,INVITE_MS=3*DAY,SESSION_MS=30*DAY;
const e=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const link=(params={})=>{const q=new URLSearchParams(Object.entries(params).map(([k,v])=>[k,String(v)])).toString();return programPortalPath+(q?"?"+q:"");};
const cookieOf=req=>(req.headers.get("Cookie")||"").split(/;\s*/).find(c=>c.startsWith(COOKIE+"="))?.slice(COOKIE.length+1)||"";
const cookie=(value,age)=>`${COOKIE}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
const base={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow","Referrer-Policy":"same-origin"};
const go=(to,headers={})=>new Response(null,{status:303,headers:{...base,Location:to,...headers}});
const json=(status,body)=>Response.json(body,{status,headers:base});

function page(req,title,body,{status=200,script="",headers={}}={}){
 const nonce=crypto.randomUUID().replaceAll("-","");
 const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${e(title)} | Mason Palmer</title><link rel="stylesheet" href="/practice-type.css"><style nonce="${nonce}">html{background:#f5efe6}body{margin:0;font-family:var(--practice-text,system-ui,sans-serif);color:#29251f}.skip{position:absolute;left:-999px}.skip:focus{left:1rem;top:1rem;background:#fff;padding:.7rem;z-index:2}main{padding:clamp(0rem,3vw,2rem) clamp(0rem,3vw,1rem) 3rem}${clientCss}.mp-field{display:block;font-weight:600;margin:1.2rem 0 .8rem}.mp-field input{display:block;width:100%;min-height:50px;margin-top:.35rem;padding:.5rem .8rem;border:1px solid #bba890;border-radius:6px;background:#fff;color:inherit;font:inherit;font-size:16px}@media(max-width:600px){html{background:#fffdf8}.mp{border:0;border-radius:0}}</style></head><body><a class="skip" href="#main">Skip to content</a><main id="main">${body}</main>${script?`<script nonce="${nonce}">${script}</script>`:""}</body></html>`;
 return new Response(req.method==="HEAD"?null:html,{status,headers:{...base,"Content-Type":"text/html; charset=utf-8",
  "Content-Security-Policy":`default-src 'none'; style-src 'self' 'nonce-${nonce}'; script-src 'nonce-${nonce}'; font-src 'self'; img-src 'self' https://i.ytimg.com https://*.cloudflarestream.com; frame-src https://www.youtube-nocookie.com https://*.cloudflarestream.com; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,...headers}});
}
const card=body=>`<div class="mp"><header class="mp-bar"><a href="${programPortalPath}">Mason Palmer</a></header><div class="mp-main">${body}</div></div>`;
const signIn=(req,{note="",status=200,headers}={})=>page(req,"Sign in",card(`<h1 class="mp-title">Your program</h1>${note?`<p role="alert"><b>${e(note)}</b></p>`:""}<p>Enter your email and Mason’s site will send you a link to get in. No password needed.</p><form method="post" action="${programPortalPath}"><input type="hidden" name="op" value="link"><label class="mp-field">Email<input type="email" name="email" maxlength="254" autocomplete="email" required></label><button class="mp-button">Email me a link</button></form><p class="mp-soon">Trouble getting in? <a href="mailto:${HELP_EMAIL}">Email Mason</a>.</p>`),{status,headers});

// The email says nothing about a program or a person's body. An inbox is not a private place.
export async function sendSignIn(db,client,{origin,sendMail,env,now,invite=false}){
 const key=await makeKey(db,client.id,"link",invite?INVITE_MS:LINK_MS,now),first=client.name.split(/\s+/)[0];
 const text=`Hi ${first},\n\n${invite?"Your online portal is ready. Open it here:":"Here is your link to get in:"}\n${origin}/portal/enter#${key}\n\nIt works once, for ${invite?"3 days":"20 minutes"}. You can always get a new one at ${origin}${programPortalPath}\n\n${invite?"Questions? Just reply to this email.":"If you didn’t ask for this, you can ignore it."}\n\nMason`;
 try{await sendMail(env,"portal-link/"+(await hashOf(key)).slice(0,40),{to:client.email,subject:invite?"Your portal is ready":"Your sign-in link",text});}
 catch(err){await dropKey(db,key);throw err;}
}
async function requestLink(db,env,email,{origin,sendMail,now}){
 const client=isEmail(email)?await clientByEmail(db,email):null;
 if(!client||!await underLimit(db,"client:"+client.id,3,10*MINUTE,now))return;
 await sendSignIn(db,client,{origin,sendMail,env,now});
}

export async function programPortal(req,env,ctx,{origin,sendMail,now=Date.now()}){
 const u=new URL(req.url),db=env.PRACTICE_DB;
 if(u.protocol==="http:"&&"https://"+u.host===origin&&["GET","HEAD"].includes(req.method))return new Response(null,{status:301,headers:{...base,Location:origin+u.pathname+u.search}});
 if(u.origin!==origin||env.PRACTICE_CONTENT_CURRICULUM!=="enabled"||!db)return new Response("Not found",{status:404,headers:base});
 if(u.pathname==="/portal"&&["GET","HEAD"].includes(req.method))return go(programPortalPath+u.search);
 try{
  await Promise.all([ensurePortalTables(db),ensureRecordTables(db)]);
  if(req.method==="POST")return await post(req,env,ctx,db,u,{origin,sendMail,now});
  if(!["GET","HEAD"].includes(req.method))return new Response("Method not allowed",{status:405,headers:{...base,Allow:"GET, HEAD, POST"}});
  if(u.pathname==="/portal/enter")return enter(req);
  return await show(req,env,ctx,db,u,now);
 }catch(err){
  console.error("Client portal unavailable",err?.name||"");
  if(u.searchParams.has("play"))return json(503,{ok:false});
  return page(req,"Try again",card(`<h1 class="mp-title">Something went wrong</h1><p>This is on our side, and your progress is safe. Try again in a minute.</p><p><a class="mp-button" href="${programPortalPath}">Try again</a></p><p class="mp-soon">Still stuck? <a href="mailto:${HELP_EMAIL}">Email Mason</a>.</p>`),{status:503});
 }
}
// The key sits after the #, which browsers never send, so it stays out of logs. A tap is needed
// because mail scanners open links on their own and would use it up.
const enter=req=>page(req,"Open your program",card(`<h1 class="mp-title">Welcome</h1><div data-ready hidden><p>You’re one tap away.</p><form method="post" action="${programPortalPath}"><input type="hidden" name="op" value="enter"><input type="hidden" name="key"><button class="mp-button">Open my program</button></form></div><div data-missing><p>This link looks incomplete. Get a new one and open it from your email.</p><p><a class="mp-button" href="${programPortalPath}">Get a new link</a></p></div>`),
 {script:`const k=location.hash.slice(1);if(/^[A-Za-z0-9_-]{43}$/.test(k)){document.querySelector("[name=key]").value=k;document.querySelector("[data-ready]").hidden=false;document.querySelector("[data-missing]").hidden=true;history.replaceState(null,"",location.pathname);}`});

async function show(req,env,ctx,db,u,now){
 const q=u.searchParams,client=await sessionClient(db,cookieOf(req),now),media=q.has("play")||q.has("photo")||q.has("file");
 if(!client)return q.has("play")?json(401,{ok:false}):media?new Response("Sign in first",{status:401,headers:base}):signIn(req,cookieOf(req)?{note:"Please sign in again.",headers:{"Set-Cookie":cookie("",0)}}:{});
 const [{items,texts},marks]=await Promise.all([loadLive(db),readMarks(db,client.id)]);
 const m={client,a:accessFor(client,now),items,texts,marks,preview:false,to:link,photo:x=>link({photo:x.key}),file:(x,f)=>link({item:x.key,file:f.id})};
 if(media){
  const id=q.get("play")||q.get("photo")||q.get("item"),x=items.find(x=>x.key===id),no=()=>q.has("play")?json(404,{ok:false}):new Response("Not available",{status:404,headers:base});
  if(!x||!canOpen(m,x))return no();
  if(q.has("play")){if(x.media!=="video"||!x.youtube&&!env.STREAM)return no();const {player,poster}=await playerFor(env,x);return json(200,{ok:true,player,poster});}
  if(q.has("photo")){const bytes=x.media==="photo"?await readPhoto(db,x.media_id):null;return bytes?new Response(bytes,{headers:{...base,"Content-Type":"image/jpeg"}}):no();}
  const file=filesOf(x).find(f=>f.id===q.get("file")),found=file?await readFile(db,file.id):null;
  return found?fileReply(found,file):no();
 }
 const out=clientScreen(m,q);
 if(out.item&&req.method==="GET")ctx?.waitUntil?.(setMark(db,client.id,"seen:"+out.item.key,now).catch(()=>{}));
 return page(req,"Your program",clientFrame(m,out),{status:out.status,script:playScript(programPortalPath)});
}
async function post(req,env,ctx,db,u,{origin,sendMail,now}){
 if(req.headers.get("Origin")!==origin||!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers.get("Content-Type")||"")||Number(req.headers.get("Content-Length")||0)>4000)return signIn(req,{note:"That didn’t go through. Try again.",status:403});
 const text=await req.text();if(text.length>4000)return signIn(req,{note:"That didn’t go through. Try again.",status:413});
 const f=new URLSearchParams(text),op=f.get("op");
 if(op==="link"||op==="enter"){
  const ip=await hashOf("portal:"+(req.headers.get("CF-Connecting-IP")||"unknown"));
  if(!await underLimit(db,op+":"+ip,op==="link"?8:30,10*MINUTE,now)||!await underLimit(db,op,120,MINUTE,now))return signIn(req,{note:"Too many tries. Wait a few minutes, then try again.",status:429});
 }
 if(op==="link"){
  const email=cleanEmail(f.get("email"));
  // Done after the reply, so the wait is the same whether or not the address is on the list.
  ctx.waitUntil(requestLink(db,env,email,{origin,sendMail,now}).then(()=>clearLimits(db,now)).catch(err=>console.error("Portal link not sent",err?.message||"")));
  return page(req,"Check your email",card(`<h1 class="mp-title">Check your email</h1><p>If that address is on Mason’s client list, a link is on its way. It works once, for 20 minutes.</p><p class="mp-soon">Nothing after a few minutes? Check spam, then try the address you gave Mason or <a href="mailto:${HELP_EMAIL}">email him</a>.</p><p><a class="mp-back" href="${programPortalPath}">Use another email</a></p>`));
 }
 if(op==="enter"){
  const client=await spendLink(db,f.get("key"),now);
  if(!client)return signIn(req,{note:"That link has expired or was already used. Get a new one below.",status:400});
  await dropKey(db,cookieOf(req));
  return go(programPortalPath,{"Set-Cookie":cookie(await makeKey(db,client.id,"session",SESSION_MS,now),SESSION_MS/1000)});
 }
 const key=cookieOf(req),client=await sessionClient(db,key,now);
 if(op==="signout"){await dropKey(db,key);return go(programPortalPath,{"Set-Cookie":cookie("",0)});}
 if(!client)return signIn(req,{note:"Please sign in again.",status:401});
 const a=accessFor(client,now),back=/^\/portal\/(\?[\w=&%.+-]*)?$/.test(f.get("back")||"")?f.get("back"):programPortalPath;
 if(a.state!=="open")return go(programPortalPath);
 const mark=async name=>f.get("on")==="1"?setMark(db,client.id,name,now):clearMark(db,client.id,name);
 if(op==="day"){await mark("day:"+a.today);return go(back+"#movements");}
 if(op==="done"&&isId(f.get("id"))){
  const {items,texts}=await loadLive(db),x=items.find(x=>x.key===f.get("id"));
  if(x&&canOpen({client,a,items,texts},x))await mark("done:"+x.key);
  return go(back);
 }
 return go(programPortalPath);
}
