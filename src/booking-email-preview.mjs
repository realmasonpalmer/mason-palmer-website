// Sent copies only. Preserve the first accepted payload, including on retries.
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const table="practice_booking_email_copies";
const schema=`CREATE TABLE IF NOT EXISTS ${table} (id TEXT PRIMARY KEY,subject TEXT NOT NULL,body TEXT NOT NULL,provider_id TEXT NOT NULL)`;
const ready=new WeakMap();
export async function saveBookingEmailCopy(db,id,{subject,text},providerId){
 if(!db||!id||typeof subject!=="string"||typeof text!=="string"||!text.trim()||text.length>50000||subject.length>1000)return;
 if(!ready.has(db))ready.set(db,db.prepare(schema).bind().run().catch(error=>{ready.delete(db);throw error;}));
 await ready.get(db);
 await db.prepare(`INSERT INTO ${table}(id,subject,body,provider_id) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING`).bind(id,subject,text,providerId).run();
}
export function bookingEmailCopyId(key){
 let m=/^quick-booking\/([a-z0-9_-]{1,128})$/i.exec(key);
 if(m)return "visit-email:"+m[1];
 m=/^live-booking\/([a-z0-9_-]{1,128})\/clientSent$/i.exec(key);
 return m?"booking-email:"+m[1]+":clientSent":null;
}
// Legacy paid receipts can identify an exact Resend message. Never infer a
// body from the current template or search through unrelated sent messages.
export async function readBookingEmailCopy(db,c,id,apiKey,fetcher=fetch){
 if(c.kind!=="client"||!c.email||!apiKey||!/^booking-email:[a-z0-9_-]{1,128}:clientSent$/i.test(id))return null;
 const row=await db.prepare(`SELECT e.provider_message_id AS receipt FROM email_attempts e JOIN practice_bookings b ON b.id=e.booking_id
  WHERE b.client_id=? AND e.id=? AND e.template_id='booking_confirmation' AND e.status='accepted'`).bind(c.id,id.slice("booking-email:".length)).first();
 if(!uuid.test(row?.receipt||""))return null;
 try{
  const r=await fetcher("https://api.resend.com/emails/"+row.receipt,{headers:{Authorization:"Bearer "+apiKey},redirect:"error",signal:AbortSignal.timeout(4000)});
  if(!r.ok)return null;
  const m=await r.json();
  if(m.id!==row.receipt||!Array.isArray(m.to)||m.to.length!==1||String(m.to[0]).trim().toLowerCase()!==c.email.trim().toLowerCase()
   ||typeof m.subject!=="string"||m.subject.length>1000||typeof m.text!=="string"||m.text.length>50000||!m.text.trim())return null;
  await saveBookingEmailCopy(db,id,m,m.id).catch(()=>{});
  return {subject:m.subject,body:m.text};
 }catch{return null;}
}
export async function attachBookingEmailCopies(db,entries){
 if(!entries.length)return entries;
 const exists=await db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").bind(table).first();
 if(!exists)return entries;
 const copies=new Map();
 for(let i=0;i<entries.length;i+=80){
  const ids=entries.slice(i,i+80).map(x=>x.id);
  const {results=[]}=await db.prepare(`SELECT id,subject,body FROM ${table} WHERE id IN (${ids.map(()=>"?").join(",")})`).bind(...ids).all();
  for(const row of results)copies.set(row.id,row);
 }
 return entries.map(e=>({...e,...(e.status==="accepted"&&copies.get(e.id)||{})}));
}
