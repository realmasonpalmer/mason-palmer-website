// An outbound provider receipt is not the RFC Message-ID clients reply to.
const messageId = value => typeof value === "string" && value.length <= 256 && /^<[^<>\s@]+@[^<>\s@]+>$/.test(value);
const helpers=db=>({
 first:(q,...v)=>db.prepare(q).bind(...v).first(),
 all:async(q,...v)=>(await db.prepare(q).bind(...v).all()).results,
 run:(q,...v)=>db.prepare(q).bind(...v).run(),
});
export async function readResendMessageId(apiKey,providerId,fetcher=fetch){
 if(!apiKey||!(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(providerId)))return null;
 const r=await fetcher("https://api.resend.com/emails/"+providerId,{headers:{Authorization:"Bearer "+apiKey},redirect:"error"});
 if(!r.ok)return null;
 const item=await r.json();
 if(item.id!==providerId||!item.message_id)return null;
 const id=item.message_id.startsWith("<")?item.message_id:"<"+item.message_id+">";
 return messageId(id)?id:null;
}
export function gmailCrmStore(db){
 const {first,all,run}=helpers(db);
 return {
  async bySender(from){
   // Resolve only exact addresses. Keep separate lead types ambiguous rather than guessing.
   // A verified client and its own checkout records already share a timeline when phone/email match.
   return all(`SELECT 'client' AS kind,id,email,NULL phone FROM clients WHERE lower(email)=?
     UNION ALL SELECT 'b2c',id,email,phone FROM practice_checkout_leads WHERE lower(email)=?
     UNION ALL SELECT 'b2b',id,email,phone FROM practice_business_leads WHERE lower(email)=? LIMIT 25`,from,from,from);
  },
  async byMessageIds(ids){
   const safe=[...new Set(ids.filter(messageId))].slice(0,64);
   if(!safe.length)return [];
   return all(`SELECT DISTINCT c.kind,c.contact_id AS id,c.destination AS email
     FROM practice_gmail_outbound_id x JOIN practice_communications c ON c.id=x.communication_id
     WHERE c.channel='email' AND x.message_id IN (${safe.map(()=>"?").join(",")})`,...safe);
  },
  async byReplyTokens(tokens){
   const safe=[...new Set(tokens.filter(t=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(t)))].slice(0,4);
   if(!safe.length)return [];
   return all(`SELECT DISTINCT kind,contact_id AS id,destination AS email FROM practice_communications
     WHERE channel='email' AND lower(id) IN (${safe.map(()=>"?").join(",")})`,...safe);
  },
  async recentRecipients(from,before){
   const at=Number.isSafeInteger(before)?before:Date.now();
   return all(`SELECT DISTINCT kind,contact_id AS id,destination AS email FROM practice_communications
     WHERE channel='email' AND status IN ('accepted','sent','delivered') AND lower(destination)=? AND created_at BETWEEN ? AND ? LIMIT 25`,
     from,at-30*86400000,at);
  },
  async hasMessage(id){return Boolean(await first("SELECT id FROM practice_communications WHERE id=?","gmail-"+id));},
  async insertMatched({contact,envelope,body},generation=null){
   const r=await run(`INSERT INTO practice_communications(id,kind,contact_id,channel,destination,subject,body,status,provider_id,created_at)
    SELECT ?,?,?,'email',?,?,?,'received',?,? WHERE ${generation?"EXISTS (SELECT 1 FROM practice_gmail_connection WHERE id=1 AND generation=?)":"1"} ON CONFLICT(id) DO NOTHING`,
   "gmail-"+envelope.id,contact.kind,contact.id,envelope.from,envelope.subject,body,envelope.id,envelope.createdAt,...(generation?[generation]:[]));
   return Number(r.meta?.changes||0);
  },
  async saveOutgoingId(id,mailId){
   if(!messageId(mailId))return;
   await run("INSERT INTO practice_gmail_outbound_id(communication_id,message_id) VALUES (?,?) ON CONFLICT DO NOTHING",id,mailId);
  },
 };
}
