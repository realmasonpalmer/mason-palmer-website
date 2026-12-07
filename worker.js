const zone="America/Los_Angeles";
const calendar="c_a46c051f3318a9c412dc4146b015d7b554b7957708f9e76133aa2635244e87a1@group.calendar.google.com";
const b64=x=>btoa(String.fromCharCode(...new Uint8Array(x))).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
const enc=x=>b64(new TextEncoder().encode(JSON.stringify(x)));
async function token(env){
if(!env.GOOGLE_SERVICE_ACCOUNT_JSON)throw Error("missing_secret");let s;try{s=JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON)}catch{throw Error("invalid_secret_json")}if(!s.client_email||!s.private_key)throw Error("missing_service_account_fields");const now=Math.floor(Date.now()/1000);
const msg=enc({alg:"RS256",typ:"JWT"})+"."+enc({iss:s.client_email,scope:"https://www.googleapis.com/auth/calendar.readonly",aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+300});
const key=await crypto.subtle.importKey("pkcs8",Uint8Array.from(atob(s.private_key.replace(/-----[^-]+-----|\s/g,"")),c=>c.charCodeAt(0)),{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
const assertion=msg+"."+b64(await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,new TextEncoder().encode(msg)));
const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion})});if(!r.ok)throw Error("google_auth_"+r.status);return (await r.json()).access_token;
}
export default {async fetch(req,env){
const u=new URL(req.url);if(u.pathname!=="/api/booking/availability")return env.ASSETS.fetch(req);
const reply=(x,status=200)=>Response.json(x,{status,headers:{"Cache-Control":"no-store"}});
if(req.method!=="GET")return reply({error:"Method not allowed"},405);
try{
const now=Date.now(), end=now+30*86400000, id=env.GOOGLE_CALENDAR_ID||calendar;
const r=await fetch("https://www.googleapis.com/calendar/v3/freeBusy",{method:"POST",headers:{Authorization:"Bearer "+await token(env),"Content-Type":"application/json"},body:JSON.stringify({timeMin:new Date(now).toISOString(),timeMax:new Date(end).toISOString(),items:[{id}]})});
if(!r.ok)throw Error("calendar_http_"+r.status);const c=(await r.json()).calendars?.[id];if(!c||c.errors?.length||!Array.isArray(c.busy))throw Error("calendar_access_or_response");
const fmt=new Intl.DateTimeFormat("en-US",{timeZone:zone,weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const slots=[];for(let t=Math.ceil(now/1800000)*1800000;t+5400000<=end;t+=1800000){const p=Object.fromEntries(fmt.formatToParts(new Date(t)).map(x=>[x.type,x.value]));const m=Number(p.hour)*60+Number(p.minute);if(!["Mon","Tue","Wed"].includes(p.weekday)||m<540||m+90>1020||c.busy.some(b=>Date.parse(b.start)<t+5400000&&Date.parse(b.end)>t))continue;slots.push(new Date(t).toISOString());}return reply({slots,timeZone:zone,durationMinutes:90,bookingEnabled:false});
}catch(e){const reason=e instanceof Error?e.message:"";console.error("Booking availability failed",/^(missing_secret|invalid_secret_json|missing_service_account_fields|google_auth_\d+|calendar_http_\d+|calendar_access_or_response)$/.test(reason)?reason:"unexpected_error");return reply({error:"Availability temporarily unavailable"},503);}
}};