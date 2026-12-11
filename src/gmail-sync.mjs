const ROOT = "https://gmail.googleapis.com/gmail/v1/users/me/";
const MAILBOX = "hello@masonpalmer.co";
const HEADERS = ["From", "To", "Cc", "Subject", "Message-ID", "In-Reply-To", "References", "Auto-Submitted"];
const MAX_BODY_BYTES = 12000;
const safeId = value => typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
const historyId = value => typeof value === "string" && /^[0-9]{1,30}$/.test(value);
const email = value => typeof value === "string" && /^[^\s<>,@]+@[^\s<>,@]+\.[^\s<>,@]+$/.test(value) ? value.toLowerCase() : null;
function sender(raw){
 if(typeof raw!=="string"||/[\r\n]/.test(raw))return null;
 return email(raw.trim()) || email(raw.match(/^[^<>]*<([^<>]+)>\s*$/)?.[1]);
}
function refs(value){
 return (value?.match(/<[^<>\s@]+@[^<>\s@]+>/g)||[]).filter(s=>s.length<=256).slice(-32);
}
// Each CRM email carries its own reply address: hello+c-<communication UUID>@masonpalmer.co.
const REPLY_TOKEN=/(?:^|[\s<,])hello\+c-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})@masonpalmer\.co(?=$|[\s>,])/gi;
export const crmReplyAddress=id=>"hello+c-"+id+"@masonpalmer.co";
function replyTokens(...values){
 const found=new Set();
 for(const v of values)if(typeof v==="string"&&v.length<=4000)for(const m of v.matchAll(REPLY_TOKEN))found.add(m[1].toLowerCase());
 return [...found].slice(0,4);
}
function headerMap(payload){
 const map=new Map();
 for(const h of payload?.headers||[]){
  const k=h.name?.toLowerCase();
  if(typeof k==="string"&&typeof h.value==="string")map.set(k,map.has(k)?null:h.value);
 }
 return map;
}
export function gmailEnvelope(m){
 if(!safeId(m?.id)||!m.labelIds?.includes("INBOX")||
    m.labelIds.some(l=>["SENT","DRAFT","SPAM","TRASH"].includes(l)))return null;
 const h=headerMap(m.payload), from=sender(h.get("from"));
 const auto=h.get("auto-submitted");
 if(!from||[MAILBOX,"hello@bookings.masonpalmer.co"].includes(from)|| (auto&&auto.toLowerCase()!=="no"))return null;
 const createdAt=Number(m.internalDate);
 if(!Number.isSafeInteger(createdAt)||createdAt<=0)return null;
 return {id:m.id,threadId:safeId(m.threadId)?m.threadId:null,from,createdAt,subject:(h.get("subject")||"").slice(0,240),
   replyIds:refs(h.get("in-reply-to")),references:refs(h.get("references")),messageId:refs(h.get("message-id"))[0]||null,
   replyTokens:replyTokens(h.get("to"),h.get("cc"))};
}
function uniqueContact(rows,from){
 const matches=new Map();
 for(const c of rows||[])if(["client","b2c","b2b"].includes(c.kind)&&safeId(c.id)&&email(c.email)===from){
  matches.set(c.kind+":"+c.id,{kind:c.kind,id:c.id,phone:c.phone});
 }
 const entries=[...matches.values()];
 if(entries.length===1)return {kind:entries[0].kind,id:entries[0].id};
 const norm=value=>{
   if(typeof value!=="string"||!/^\+?[0-9(). -]+$/.test(value.trim()))return null;
   const digits=value.replace(/\D/g,"");
   return /^[2-9][0-9]{2}[2-9][0-9]{6}$/.test(digits)&&!value.trim().startsWith("+")?"1"+digits:/^1[2-9][0-9]{2}[2-9][0-9]{6}$/.test(digits)?digits:null;
 };
 const phone=norm(entries[0]?.phone);
 if(phone&&entries.every(c=>c.kind==="b2c"&&norm(c.phone)===phone)){
  return {kind:"b2c",id:entries.sort((x,y)=>x.id.localeCompare(y.id))[0].id};
 }
 return null;
}
export async function resolveGmailContact(envelope,{byMessageIds,bySender,recentRecipients,byReplyTokens}){
 if(envelope.replyTokens?.length&&byReplyTokens){
  const hits=await byReplyTokens(envelope.replyTokens);
  // The per-message reply address names its conversation. Attach only when the
  // sender is the exact address that message went to; never fall through.
  if(hits.length){
   if(hits.some(c=>email(c.email)!==envelope.from))return null;
   return uniqueContact(hits,envelope.from);
  }
 }
 const ids=[...new Set([...envelope.replyIds,...envelope.references])];
 if(ids.length){
  const hits=await byMessageIds(ids);
  // A known thread with an unexpected sender never falls through to another contact.
  if(hits.length){
   if(hits.some(c=>email(c.email)!==envelope.from))return null;
   return uniqueContact(hits,envelope.from);
  }
 }
 const rows=await bySender(envelope.from), direct=uniqueContact(rows,envelope.from);
 if(direct||!rows?.length||!recentRecipients)return direct;
 // Several records share this exact address: attach only if exactly one of them
 // was emailed at that address recently. Otherwise the reply stays unmatched.
 const known=new Set(rows.map(c=>c.kind+":"+c.id));
 return uniqueContact((await recentRecipients(envelope.from,envelope.createdAt)).filter(c=>known.has(c.kind+":"+c.id)),envelope.from);
}
export function gmailPlainBody(payload){
 function plain(part,depth=0){
  if(!part||depth>8||part.filename)return null;
  if(part.mimeType==="text/plain"&&typeof part.body?.data==="string"&&part.body.data.length<=MAX_BODY_BYTES*2){
   try{
    const d=part.body.data.replaceAll("-","+").replaceAll("_","/");
    const bytes=Uint8Array.from(atob(d),c=>c.charCodeAt(0));
    return new TextDecoder().decode(bytes.subarray(0,MAX_BODY_BYTES));
   }catch{return null;}
  }
  if(!["multipart/alternative","multipart/mixed","multipart/related"].includes(part.mimeType))return null;
  for(const child of (part.parts||[]).slice(0,20)){const body=plain(child,depth+1);if(body)return body;}
  return null;
 }
 return plain(payload);
}
export class GmailProfileError extends Error {
 constructor(code,message){super(message);this.code=code;}
}
export async function createGmailReader(accessToken,fetcher=(input,init)=>globalThis.fetch(input,init)){
 if(typeof accessToken!=="string"||!accessToken.trim())throw new Error("Gmail authorization is required.");
 const get=async (path,query)=>{
  const url=new URL(path,ROOT); for(const [k,v] of query||[])url.searchParams.append(k,v);
  let response;
  try { response=await fetcher(url.href,{headers:{Authorization:"Bearer "+accessToken,Accept:"application/json"},redirect:"manual"}); }
  catch { if(path==="profile")throw new GmailProfileError("gmail-api-network","The Gmail API request did not complete.");throw new Error("Gmail request did not complete."); }
  if(path==="profile"&&!response.ok){
   const code=response.status===401?"gmail-api-token":response.status===403?"gmail-api-forbidden":"gmail-api-response";
   throw new GmailProfileError(code,"The Gmail profile request was rejected.");
  }
  if(response.status===404)return null;
  if(!response.ok)throw new Error("Gmail request failed ("+response.status+").");
  return response.json();
 };
 const profile=await get("profile");
 if(email(profile?.emailAddress)!==MAILBOX)throw new GmailProfileError("gmail-mailbox-mismatch","The connected Gmail account is not the business mailbox.");
 const cursor=typeof profile.historyId==="number"&&Number.isSafeInteger(profile.historyId)?String(profile.historyId):profile.historyId;
 if(!historyId(cursor))throw new GmailProfileError("gmail-history-missing","Google did not provide a Gmail history checkpoint.");
 return {mailbox:MAILBOX,historyId:cursor,
  async history(start,pageToken){
   if(!historyId(start))throw new Error("Invalid Gmail checkpoint.");
   const q=[["startHistoryId",start],["historyTypes","messageAdded"],["labelId","INBOX"],["maxResults","100"]];
   if(pageToken)q.push(["pageToken",pageToken]);
   const r=await get("history",q);
   if(!r)return {expired:true};
   const ids=[...new Set((r.history||[]).flatMap(h=>(h.messagesAdded||[]).map(a=>a.message?.id)).filter(safeId))];
   return {ids,nextPage:r.nextPageToken||null,checkpoint:!r.nextPageToken&&historyId(r.historyId)?r.historyId:null};
  },
  async metadata(id){
   if(!safeId(id))throw new Error("Invalid Gmail message ID.");
   const raw=await get("messages/"+id,[["format","metadata"],...HEADERS.map(h=>["metadataHeaders",h])]);
   return raw?.id===id?gmailEnvelope(raw):null;
  },
  async body(id){
   if(!safeId(id))throw new Error("Invalid Gmail message ID.");
   const raw=await get("messages/"+id,[["format","full"]]);
   return raw?.id===id?gmailPlainBody(raw.payload):null;
  },
 };
}
export async function syncGmailPage(reader,checkpoint,pageToken,db){
 const page=await reader.history(checkpoint,pageToken);
 if(page.expired)return page;
 let imported=0,unmatched=0;
 for(const id of page.ids){
  if(await db.hasMessage(id))continue;
  const envelope=await reader.metadata(id);
  if(!envelope)continue;
  const contact=await resolveGmailContact(envelope,db);
  if(!contact){unmatched++;continue;}
  // Full content is requested only after a contact is unambiguously identified.
  const body=await reader.body(id);
  await db.insertMatched({contact,envelope,body}); imported++;
 }
 return {...page,imported,unmatched};
}
