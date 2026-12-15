// A short-lived courtesy marker, not authority to read or submit any client data.
const name="__Secure-mp-booking-thanks", duration=900, enc=new TextEncoder();
const bytesToHex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,"0")).join("");
const hexToBytes=hex=>Uint8Array.from(hex.match(/.{2}/g),n=>parseInt(n,16));
const key=secret=>crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const validSecret=secret=>typeof secret==="string"&&secret.length>=16;
export async function paidBookingIntakeCookie(secret,now=Date.now()){
 if(!validSecret(secret))return null;
 const claim="v1."+Math.floor(now/1000+duration)+"."+bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
 const hash=bytesToHex(await crypto.subtle.sign("HMAC",await key(secret),enc.encode("post-booking-intake:"+claim)));
 return name+"="+claim+"."+hash+"; Max-Age="+duration+"; Path=/intake; Secure; HttpOnly; SameSite=Lax";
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
