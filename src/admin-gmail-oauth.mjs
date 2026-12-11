import {gmailPushConfigured,renewGmailWatch} from "./gmail-push.mjs";
import {createGmailReader,syncGmailPage,GmailProfileError} from "./gmail-sync.mjs";
import {gmailCrmStore,readResendMessageId} from "./gmail-crm-store.mjs";

export const gmailAdminPath="/admin/integrations/gmail";
const origin="https://masonpalmer.co", callback=origin+gmailAdminPath+"/callback";
const scope="https://www.googleapis.com/auth/gmail.readonly", mailbox="hello@masonpalmer.co";
const cookie="__Host-mason-gmail-connect", enc=new TextEncoder(), decode=new TextDecoder();
const base64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
const bytes=value=>Uint8Array.from(atob(value.replaceAll("-","+").replaceAll("_","/")),c=>c.charCodeAt(0));
const random=(n=32)=>base64(crypto.getRandomValues(new Uint8Array(n)));
const sha=async value=>base64(await crypto.subtle.digest("SHA-256",enc.encode(value)));
const first=(db,q,...p)=>db.prepare(q).bind(...p).first();
const run=(db,q,...p)=>db.prepare(q).bind(...p).run();
const workerFetch=(input,init)=>globalThis.fetch(input,init);
const headers={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"};
const valid=value=>typeof value==="string"&&/^[A-Za-z0-9_-]{43}$/.test(value);
const clear=cookie+"=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
const back=(note="")=>new Response(null,{status:303,headers:{...headers,Location:gmailAdminPath+note,"Set-Cookie":clear}});
const diagnostics={
 "browser-session":"The browser did not return the one-time connection data.",
 "expired-request":"The connection request expired or was already used.",
 "consent-denied":"Google did not return an authorization code.",
 "client-credentials":"Google rejected the OAuth client credentials.",
 "code-exchange":"Google rejected the one-time authorization code.",
 "token-service":"Google could not issue an access token.",
 "scope-mismatch":"Google did not return the requested read-only permission.",
 "refresh-missing":"Google did not issue a refresh credential.",
 "mailbox-check":"The connected account could not be verified as hello@masonpalmer.co.",
 "gmail-api-network":"The connection reached Google OAuth, but the Gmail API request did not complete.",
 "gmail-api-token":"The Gmail API rejected the access token.",
 "gmail-api-forbidden":"Google OAuth succeeded, but the Gmail API denied this mailbox request.",
 "gmail-api-response":"The Gmail API returned an unexpected response when checking the account.",
 "gmail-mailbox-mismatch":"Google returned a mailbox other than hello@masonpalmer.co.",
 "gmail-history-missing":"Google confirmed the mailbox but did not provide a sync checkpoint.",
 "state-storage":"The CRM could not validate the saved one-time authorization.",
 "token-network":"The CRM could not reach Google’s authorization service.",
 "token-redirect":"Google’s token service returned an unexpected redirect.",
 "encryption":"The CRM could not encrypt the Gmail connection.",
 "credential-db":"The CRM database could not save the encrypted Gmail connection.",
 "storage":"The CRM could not save the connection."
};
class GmailConnectionError extends Error{}
const retry=code=>back("?result=retry&reason="+code);
const fail=(status=503)=>new Response("Gmail inbox connection is not available.",{status,headers});
export const gmailConfigured=e=>e.PRACTICE_GMAIL_READONLY==="enabled"&&!!e.PRACTICE_DB&&/^[A-Za-z0-9.-]+\.apps\.googleusercontent\.com$/.test(e.GMAIL_OAUTH_CLIENT_ID||"")&&typeof e.GMAIL_OAUTH_CLIENT_SECRET==="string"&&e.GMAIL_OAUTH_CLIENT_SECRET.length>=16;
async function encryptionKey(e){
 const secret=await crypto.subtle.importKey("raw",enc.encode(e.GMAIL_OAUTH_CLIENT_SECRET),"HKDF",false,["deriveKey"]);
 return crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",salt:enc.encode(origin),info:enc.encode("crm Gmail refresh credential v1")},secret,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
async function seal(e,token){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 return base64(iv)+"."+base64(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(mailbox)},await encryptionKey(e),enc.encode(token)));
}
async function open(e,stored){
 const [iv,cipher]=stored.split(".");
 return decode.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes(iv),additionalData:enc.encode(mailbox)},await encryptionKey(e),bytes(cipher)));
}
async function token(e,params,fetcher){
 const body=new URLSearchParams({...params,client_id:e.GMAIL_OAUTH_CLIENT_ID,client_secret:e.GMAIL_OAUTH_CLIENT_SECRET});
 let r;
 try{
  r=await fetcher("https://oauth2.googleapis.com/token",{
   method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:body.toString(),redirect:"manual"
  });
 }catch{throw new GmailConnectionError("token-network");}
 if(r.status>=300&&r.status<400)throw new GmailConnectionError("token-redirect");
 if(!r.ok){
  const reason=(await r.json().catch(()=>({})))?.error;
  throw new GmailConnectionError(reason==="invalid_client"?"client-credentials":reason==="invalid_grant"?"code-exchange":"token-service");
 }
 const data=await r.json();
 if(typeof data.access_token!=="string"||data.access_token.length>4096)throw new GmailConnectionError("token-service");
 if(typeof data.scope==="string"&&data.scope.trim()!==scope)throw new GmailConnectionError("scope-mismatch");
 return data;
}
const ownerPost=req=>req.method==="POST"&&req.headers.get("Origin")===origin&&(!req.headers.get("Sec-Fetch-Site")||req.headers.get("Sec-Fetch-Site")==="same-origin");
export async function gmailOwnerPage(req,e,render,fetcher=workerFetch){
 const url=new URL(req.url),path=url.pathname,db=e.PRACTICE_DB;
 if(!gmailConfigured(e))return fail(404);
 try{
  if(path===gmailAdminPath&&req.method==="GET"){
   const existing=await first(db,"SELECT state,last_sync_at FROM practice_gmail_connection WHERE id=1");
   const why=url.searchParams.get("reason");
   const note=!existing&&url.searchParams.get("result")==="retry"?'<p role="alert">Gmail wasn’t connected. '+(Object.hasOwn(diagnostics,why)?diagnostics[why]:"Try again with the business inbox.")+'</p>':"";
   const status=!existing?"Not connected":existing.state==="ready"?"Connected":"Connected · Sync needs attention";
   return render('<h1>Gmail</h1><p><strong>'+status+'</strong> · hello@masonpalmer.co</p>'+note+
    '<p>Read-only inbox access. Resend still sends email. New matched replies appear in the contact’s conversation.</p>'+
    (existing?'<form action="'+gmailAdminPath+'/sync" method="post"><button type="submit">Sync now</button></form>':"")+
    (!existing?'<form action="'+gmailAdminPath+'/connect" method="post"><button type="submit">Connect Gmail</button></form>':
    '<form action="'+gmailAdminPath+'/disconnect" method="post"><button type="submit">Disconnect Gmail</button></form>'));
  }
  if(path===gmailAdminPath+"/connect"){
   if(!ownerPost(req))return fail(403);
   if(await first(db,"SELECT id FROM practice_gmail_connection WHERE id=1"))return back();
   const state=random(), browser=random(), verifier=random(), now=Date.now();
   await run(db,"DELETE FROM practice_gmail_oauth_pending WHERE expires_at<?",now);
   await run(db,"INSERT INTO practice_gmail_oauth_pending VALUES(?,?,?,?)",await sha(state),await sha(browser),verifier,now+600000);
   const target=new URL("https://accounts.google.com/o/oauth2/v2/auth");
   target.search=new URLSearchParams({response_type:"code",client_id:e.GMAIL_OAUTH_CLIENT_ID,redirect_uri:callback,scope,state,
    code_challenge:await sha(verifier),code_challenge_method:"S256",access_type:"offline",prompt:"consent",login_hint:mailbox,hd:"masonpalmer.co"}).toString();
   // The admin form is restricted to same-origin form actions. End the POST
   // with a same-site page, then make a normal navigation to Google's consent.
   const nonce=random(18),href=target.href.replaceAll("&","&amp;");
   return new Response('<!doctype html><meta charset="utf-8"><title>Continue to Google</title><h1>Continue to Google</h1><p><a rel="noreferrer" href="'+href+'">Continue to Google</a></p><script nonce="'+nonce+'">location.replace('+JSON.stringify(target.href)+');</script>',
    {status:200,headers:{...headers,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'; script-src 'nonce-"+nonce+"'","Set-Cookie":cookie+"="+browser+"; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600"}});
  }
  if(path===gmailAdminPath+"/callback"&&req.method==="GET"){
   const state=url.searchParams.get("state"),code=url.searchParams.get("code");
   const browser=req.headers.get("Cookie")?.split(";").map(s=>s.trim()).find(s=>s.startsWith(cookie+"="))?.slice(cookie.length+1);
   if(!valid(state)||!valid(browser))return retry("browser-session");
   const stateHash=await sha(state),browserHash=await sha(browser),now=Date.now();
   const key=[stateHash,browserHash,now];
   // Check and claim without DELETE RETURNING, which can fail on remote D1.
   let row;
   try{
    row=await first(db,"SELECT verifier FROM practice_gmail_oauth_pending WHERE state_hash=? AND browser_hash=? AND expires_at>?",...key);
    if(!row)return retry("expired-request");
    const claim=await run(db,"DELETE FROM practice_gmail_oauth_pending WHERE state_hash=? AND browser_hash=? AND expires_at>?",...key);
    if(Number(claim.meta?.changes)!==1)return retry("expired-request");
   }catch{return retry("state-storage");}
   if(!code||code.length>4096||url.searchParams.has("error"))return retry("consent-denied");
   const data=await token(e,{code,redirect_uri:callback,code_verifier:row.verifier,grant_type:"authorization_code"},fetcher);
   if(!data||typeof data.refresh_token!=="string"||data.refresh_token.length>4096)return retry("refresh-missing");
   let gmail;
   try{gmail=await createGmailReader(data.access_token,fetcher);}
   catch(error){return retry(error instanceof GmailProfileError?error.code:"mailbox-check");}
   const sealed=await seal(e,data.refresh_token).catch(()=>null);
   if(!sealed)return retry("encryption");
   try{
    await run(db,`INSERT INTO practice_gmail_connection(id,generation,sealed_refresh,history_id)
      VALUES(1,?,?,?) ON CONFLICT(id) DO NOTHING`,random(16),sealed,gmail.historyId);
   }catch{return retry("credential-db");}
   return back();
  }
  if(path===gmailAdminPath+"/sync"){
   if(!ownerPost(req))return fail(403);
   const result=await syncBusinessGmail(e,fetcher);
   return render('<h1>Gmail sync</h1><p>'+({ready:"Sync completed.",idle:"A sync is already running or Gmail is not connected."}[result.state]||"Sync needs attention.")+'</p><p><a href="'+gmailAdminPath+'">Back to Gmail</a></p>');
  }
  if(path===gmailAdminPath+"/disconnect"){
   if(!ownerPost(req))return fail(403);
   const existing=await first(db,"DELETE FROM practice_gmail_connection WHERE id=1 RETURNING sealed_refresh");
   await run(db,"DELETE FROM practice_gmail_oauth_pending");
   if(existing)try{
    await fetcher("https://oauth2.googleapis.com/revoke",{method:"POST",body:new URLSearchParams({token:await open(e,existing.sealed_refresh)}),redirect:"error"});
   }catch{} // Local removal prevents any further sync even if Google is unavailable.
   return back();
  }
 }catch(error){return path.endsWith("/callback")?retry(error instanceof GmailConnectionError?error.message:"storage"):fail();}
 return fail(404);
}
export async function syncBusinessGmail(e,fetcher=workerFetch,now=Date.now(),{targetHistory=null}={}){
 if(!gmailConfigured(e))return {state:"off"};
 const db=e.PRACTICE_DB;
 const lease=now+240000;
 const row=await first(db,`SELECT generation,sealed_refresh,history_id FROM practice_gmail_connection WHERE id=1 AND lease_until<=?`,now);
 if(!row){
  if(targetHistory&&!await first(db,"SELECT id FROM practice_gmail_connection WHERE id=1"))return {state:"disconnected"};
  return {state:"idle"};
 }
 if(targetHistory&&BigInt(targetHistory)<=BigInt(row.history_id))return {state:"ready"};
 const claimed=await run(db,"UPDATE practice_gmail_connection SET lease_until=? WHERE id=1 AND generation=? AND lease_until<=?",lease,row.generation,now);
 if(Number(claimed.meta?.changes)!==1)return {state:"idle"};
 let state="ready",checkpoint=row.history_id;
 try{
  const data=await token(e,{refresh_token:await open(e,row.sealed_refresh),grant_type:"refresh_token"},fetcher);
  if(!data)throw new Error("Gmail token refresh failed");
  const gmail=await createGmailReader(data.access_token,fetcher), store=gmailCrmStore(db);
  if(e.RESEND_API_KEY){
   const outgoing=(await db.prepare(`SELECT c.id,c.provider_id FROM practice_communications c
    LEFT JOIN practice_gmail_outbound_id x ON x.communication_id=c.id WHERE c.channel='email' AND
    c.status IN ('accepted','sent','delivered') AND c.provider_id IS NOT NULL AND x.communication_id IS NULL
    AND c.created_at>? ORDER BY c.created_at DESC LIMIT 12`).bind(now-86400000*14).all()).results||[];
   for(const mail of outgoing)try{const id=await readResendMessageId(e.RESEND_API_KEY,mail.provider_id,fetcher);if(id)await store.saveOutgoingId(mail.id,id);}catch{}
  }
  const guarded={...store,insertMatched:async item=>{
   const still=await first(db,"SELECT id FROM practice_gmail_connection WHERE id=1 AND generation=?",row.generation);
   if(!still)throw new Error("Gmail disconnected");
   return store.insertMatched(item,row.generation);
  }};
  let next=null;
  for(let i=0;i<5;i++){
   const page=await syncGmailPage(gmail,row.history_id,next,guarded);
   if(page.expired){state="checkpoint_expired";break;}
   if(!page.nextPage){if(page.checkpoint)checkpoint=page.checkpoint;break;}
   next=page.nextPage;
   if(i===4)state="backlog";
  }
  if(!targetHistory&&gmailPushConfigured(e)){
   try{
    const watch=await first(db,"SELECT watch_expires_at FROM practice_gmail_connection WHERE id=1 AND generation=?",row.generation);
    if(watch&&watch.watch_expires_at<now+3*86400000){
     const expiration=await renewGmailWatch(data.access_token,e.GMAIL_PUSH_TOPIC,fetcher);
     await run(db,"UPDATE practice_gmail_connection SET watch_expires_at=? WHERE id=1 AND generation=? AND lease_until=?",expiration,row.generation,lease);
    }
   }catch{console.error("Gmail push registration unavailable");}
  }
  if(targetHistory&&state==="ready"&&BigInt(checkpoint)<BigInt(targetHistory))state="backlog";
 }catch{state="retry";}
 await run(db,`UPDATE practice_gmail_connection SET history_id=?,last_sync_at=?,state=?,lease_until=0
   WHERE id=1 AND generation=? AND lease_until=?`,checkpoint,now,state,row.generation,lease);
 return {state};
}
