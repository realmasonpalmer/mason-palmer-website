// Optional Facebook / Instagram profile links on manually added leads.
// Returns "" for blank, null for invalid, otherwise a clean https URL.
const HOSTS={facebook:/^(?:[a-z0-9-]+\.)?(?:facebook\.com|fb\.com)$/i,instagram:/^(?:[a-z0-9-]+\.)?instagram\.com$/i};
export function socialUrl(value,kind){
 if(value==null||value==="")return "";
 if(typeof value!=="string"||value.length>200||/[\u0000-\u001f\u007f\s]/u.test(value.trim()))return null;
 let v=value.trim();
 if(!v)return "";
 if(!/^https?:\/\//i.test(v))v="https://"+v;
 try{
  const u=new URL(v);
  if(u.protocol!=="https:"&&u.protocol!=="http:")return null;
  if(!HOSTS[kind].test(u.hostname)||u.username||u.password)return null;
  return "https://"+u.hostname.toLowerCase()+(u.pathname==="/"?"":u.pathname)+u.search;
 }catch{return null;}
}
