// B2C leads added by hand in Admin. Facebook and Instagram leads often have
// no email or phone yet, so those sources only need a first and last name.
const ID=/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
export const ADMIN_LEAD_SOURCES=Object.freeze([
 ["admin-manual","Added in Admin"],
 ["admin-facebook","Facebook"],
 ["admin-instagram","Instagram"],
 ["admin-facebook-engaged","Facebook engagement"],
 ["admin-instagram-engaged","Instagram engagement"],
 ["admin-past-client","Past client"],
]);
export const SOCIAL_LEAD_SOURCES=Object.freeze(["admin-facebook","admin-instagram","admin-facebook-engaged","admin-instagram-engaged"]);
// Set only by the list importer, so it is not offered on the Add lead form.
export const IMPORT_SOURCE="admin-import";
export const adminSourceLabel=key=>key===IMPORT_SOURCE?"Imported list":ADMIN_LEAD_SOURCES.find(x=>x[0]===key)?.[1]||null;
import {socialUrl} from "./social-url.mjs";
const trim=(v,max)=>typeof v==="string"&&v.length<=max?v.trim().replace(/\s+/g," "):"";
const EMAIL=/^([^\s@<>,;]+)@([^\s@<>,;]+)\.([^\s@<>,;]+)$/;
export function parseAdminLead(input,phoneParser){
 if(!input||!ID.test(input.id||"")||!adminSourceLabel(input.source))return null;
 const social=SOCIAL_LEAD_SOURCES.includes(input.source);
 const first=trim(input.first,39),last=trim(input.last,39),email=trim(input.email??"",120).toLowerCase(),rawPhone=trim(input.phone??"",30);
 if(!first||!last||/[^\p{L}\p{M} .’'\-]/u.test(first+last))return null;
 if(email&&!EMAIL.test(email))return null;
 const phone=rawPhone?phoneParser(rawPhone):"";
 if(phone===null)return null;
 if(!social&&(!email||!phone))return null;
 const facebook_url=socialUrl(input.facebook_url,"facebook"),instagram_url=socialUrl(input.instagram_url,"instagram");
 if(facebook_url===null||instagram_url===null)return null;
 return {id:input.id.toLowerCase(),source:input.source,first,last,email,phone,plan:"browse",facebook_url,instagram_url};
}
