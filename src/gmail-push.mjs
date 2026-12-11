export const gmailPushPath="/api/google/gmail/push";
const mailbox="hello@masonpalmer.co";
const audience="https://masonpalmer.co"+gmailPushPath;
const keysUrl="https://www.googleapis.com/oauth2/v3/certs";
const cleanId=x=>typeof x==="string"&&/^[0-9]{1,30}$/.test(x);
const notificationId=x=>cleanId(x)?x:Number.isSafeInteger(x)&&x>0?String(x):null;
const topicPattern=/^projects\/[a-z][a-z0-9-]{4,62}\/topics\/[A-Za-z][A-Za-z0-9._~-]{2,254}$/;
export const gmailPushConfigured=e=>e.PRACTICE_GMAIL_PUSH==="enabled"&&topicPattern.test(e.GMAIL_PUSH_TOPIC||"")&&
 /^[a-z0-9-]+@[a-z0-9-]+\.iam\.gserviceaccount\.com$/.test(e.GMAIL_PUSH_SERVICE_ACCOUNT||"")&&cleanId(e.GMAIL_PUSH_SERVICE_ACCOUNT_ID);
const b64=value=>Uint8Array.from(atob(value.replaceAll("-","+").replaceAll("_","/")),c=>c.charCodeAt(0));
const decode=value=>JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(b64(value)));
class PushVerificationError extends Error {}
let keyCache=null;
async function signingKey(kid,fetcher,now){
 const hit=keyCache?.until>now&&keyCache.keys.find(k=>k.kid===kid);
 if(hit)return hit;
 // While cached, avoid making network requests based on attacker-chosen key IDs.
 if(keyCache?.until>now)return null;
 let response;
 try{response=await fetcher(keysUrl,{method:"GET",headers:{Accept:"application/json"},redirect:"manual"});}
 catch{throw new PushVerificationError("keys-network");}
 if(!response.ok)throw new PushVerificationError("keys-http-"+response.status);
 let value;
 try{value=await response.json();}catch{throw new PushVerificationError("keys-json");}
 const keys=Array.isArray(value?.keys)?value.keys.filter(k=>k?.kty==="RSA"&&k.use==="sig"&&k.alg==="RS256"&&typeof k.n==="string"&&typeof k.e==="string"):[];
 if(!keys.length)throw new PushVerificationError("keys-empty");
 const seconds=Number(response.headers.get("Cache-Control")?.match(/max-age=(\d+)/i)?.[1]||60);
 keyCache={keys,until:now+Math.min(3600,Math.max(15,seconds))*1000};
 return keys.find(k=>k.kid===kid);
}
export async function verifyGmailPush(header,e,fetcher,now=Date.now()){
 if(typeof header!=="string"||header.length>5500)return false;
 const m=header.match(/^Bearer ([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/);
 if(!m)return false;
 const [,h,p,s]=m;
 let jwt,claims;
 try{jwt=decode(h);claims=decode(p);}catch{return false;}
 const t=Math.floor(now/1000);
 if(jwt?.alg!=="RS256"||typeof jwt?.kid!=="string"||!/^[a-zA-Z0-9_-]{1,100}$/.test(jwt.kid)||
 !["https://accounts.google.com","accounts.google.com"].includes(claims?.iss)||claims.aud!==audience||
 claims.email!==e.GMAIL_PUSH_SERVICE_ACCOUNT||claims.sub!==e.GMAIL_PUSH_SERVICE_ACCOUNT_ID||claims.email_verified!==true||
 !Number.isInteger(claims.iat)||!Number.isInteger(claims.exp)||claims.iat>t+60||claims.exp<=t||claims.exp-claims.iat>3700)return false;
 const jwk=await signingKey(jwt.kid,fetcher,now);
 if(!jwk)return false;
 let key;
 try{key=await crypto.subtle.importKey("jwk",{kty:"RSA",n:jwk.n,e:jwk.e},{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);}
 catch{throw new PushVerificationError("keys-import");}
 try{return await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,b64(s),new TextEncoder().encode(h+"."+p));}
 catch{throw new PushVerificationError("signature-check");}
}
export async function gmailPush(req,e,sync,fetcher=(...args)=>globalThis.fetch(...args),verify=verifyGmailPush){
 const respond=(status,code)=>{
  if(code)console.warn("Gmail push: "+code);
  return new Response(null,{status,headers:{"Cache-Control":"no-store"}});
 };
 if(!gmailPushConfigured(e)||new URL(req.url).origin!=="https://masonpalmer.co")return respond(404);
 if(req.method!=="POST")return respond(405);
 try{if(!await verify(req.headers.get("Authorization"),e,fetcher))return respond(403,"token-rejected");}catch(error){return respond(503,error instanceof PushVerificationError?error.message:"token-verification-unavailable");}
 let data;
 try{
  if(!req.body||Number(req.headers.get("Content-Length")||0)>8192)return respond(413);
  const reader=req.body.getReader(), out=new Uint8Array(8192);let n=0;
  for(;;){const {value,done}=await reader.read();if(done)break;if(n+value.length>out.length){await reader.cancel();return respond(413);}out.set(value,n);n+=value.length;}
  const envelope=JSON.parse(new TextDecoder().decode(out.subarray(0,n)));
  if(typeof envelope?.message?.data!=="string")return respond(400);
  data=decode(envelope.message.data);
 }catch{return respond(400);}
 const targetHistory=notificationId(data?.historyId);
 if(data?.emailAddress!==mailbox||!targetHistory)return respond(400,"notification-invalid");
 // Only sync from the durable, previously confirmed checkpoint, never from the notification.
 try{const result=await sync(e,fetcher,Date.now(),{targetHistory});return ["ready","off","disconnected"].includes(result.state)?respond(204):respond(503,["idle","backlog","retry","checkpoint_expired"].includes(result.state)?result.state:"sync-unavailable");}
 catch{return respond(503,"sync-exception");}
}
export async function renewGmailWatch(accessToken,topic,fetcher){
 const r=await fetcher("https://gmail.googleapis.com/gmail/v1/users/me/watch",{
  method:"POST",headers:{Authorization:"Bearer "+accessToken,"Content-Type":"application/json"},
  body:JSON.stringify({topicName:topic,labelIds:["INBOX"],labelFilterBehavior:"include"}),redirect:"manual"});
 if(!r.ok)throw new Error("Gmail push registration failed");
 const data=await r.json(),expiration=Number(data.expiration);
 if(!cleanId(data.historyId)||!Number.isSafeInteger(expiration)||expiration<=Date.now())throw new Error("Invalid Gmail push registration");
 return expiration;
}
