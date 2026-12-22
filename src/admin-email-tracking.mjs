// Minimal engagement ledger. Correlation is by Resend's exact email_id,
// never email address, SMTP Message-ID, recipient, IP, or clicked URL.
const emailId=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const svixId=/^[A-Za-z0-9_-]{6,128}$/;
const eventKinds=new Map([["email.opened","open"],["email.clicked","click"]]);
const recentDays=new Set([7,30,90]);
const maxBody=32*1024, maxSkew=300, retentionDays=120;
const encoder=new TextEncoder();
const utf8=new TextDecoder("utf-8",{fatal:true});
const schema=[
 `CREATE TABLE IF NOT EXISTS practice_email_engagement(
    event_id TEXT PRIMARY KEY NOT NULL,
    email_id TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('open','click')),
    event_at INTEGER NOT NULL
  )`,
 "CREATE INDEX IF NOT EXISTS practice_email_engagement_email ON practice_email_engagement(email_id,event_at)",
 "CREATE INDEX IF NOT EXISTS practice_email_engagement_expiry ON practice_email_engagement(event_at)",
];
const pendingSchema=new WeakMap();
function ensure(db){
 if(!pendingSchema.has(db))pendingSchema.set(db,db.batch(schema.map(s=>db.prepare(s))).catch(error=>{
   pendingSchema.delete(db);throw error;
 }));
 return pendingSchema.get(db);
}
const query=(db,sql,...values)=>db.prepare(sql).bind(...values).all();
const json=(body,status)=>Response.json(body,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
function base64(raw){
 if(typeof raw!=="string"||!/^[A-Za-z0-9+/]+={0,2}$/.test(raw))return null;
 try{return Uint8Array.from(atob(raw),c=>c.charCodeAt(0));}catch{return null;}
}
function trackingKey(secret){
 if(typeof secret!=="string"||!secret.startsWith("whsec_")||secret.length>200)return null;
 const key=base64(secret.slice(6));
 return key?.length>=16?key:null;
}
export const emailTrackingConfigured=env=>Boolean(trackingKey(env.RESEND_TRACKING_WEBHOOK_SECRET));

async function boundedBody(req){
 if(!req.body)return null;
 const reader=req.body.getReader(), chunks=[];
 let total=0;
 try{
  for(;;){
   const {value,done}=await reader.read();
   if(done)break;
   total+=value.length;
   if(total>maxBody){await reader.cancel();return null;}
   chunks.push(value);
  }
 }finally{reader.releaseLock();}
 const bytes=new Uint8Array(total);
 let offset=0;
 for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 return bytes;
}

// Svix documents HMAC-SHA256 over id.timestamp.raw_bytes. Web Crypto's
// verify compares the provided MAC without comparing it in JS.
// https://docs.svix.com/receiving/verifying-payloads/how-manual
async function verifyWebhook(req,key,body,now){
 const id=req.headers.get("svix-id"), time=req.headers.get("svix-timestamp"), sig=req.headers.get("svix-signature");
 if(!svixId.test(id||"")||!/^\d{1,12}$/.test(time||"")||Math.abs(Number(time)-Math.floor(now/1000))>maxSkew||
    !sig||sig.length>1024)return null;
 const prefix=encoder.encode(id+"."+time+"."), signed=new Uint8Array(prefix.length+body.length);
 signed.set(prefix);signed.set(body,prefix.length);
 const hmac=await crypto.subtle.importKey("raw",key,{name:"HMAC",hash:"SHA-256"},false,["verify"]);
 for(const candidate of sig.split(/\s+/)){
   if(!candidate.startsWith("v1,"))continue;
   const decoded=base64(candidate.slice(3));
   if(decoded?.length===32&&await crypto.subtle.verify("HMAC",hmac,decoded,signed))return id;
 }
 return null;
}

export async function resendTrackingWebhook(req,env,{now=Date.now()}={}){
 const key=trackingKey(env.RESEND_TRACKING_WEBHOOK_SECRET);
 if(!key||new URL(req.url).origin!=="https://masonpalmer.co")return json({error:"Not found"},404);
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 if(!env.PRACTICE_DB)return json({error:"Unavailable"},503);
 if(Number(req.headers.get("Content-Length")||0)>maxBody)return json({error:"Payload too large"},413);
 let payload,id;
 try{
  const body=await boundedBody(req);
  if(!body)return json({error:"Missing or oversized body"},413);
  id=await verifyWebhook(req,key,body,now);
  if(!id)return json({error:"Invalid signature"},400);
  payload=JSON.parse(utf8.decode(body));
 }catch{return json({error:"Invalid request"},400);}
 const kind=eventKinds.get(payload?.type);
 if(!kind)return json({received:true},200); // Not a delivery or sending hook.
 const email=payload.data?.email_id;
 // The outer created_at is the event time; data.created_at dates the email.
 const at=typeof payload.created_at==="string"&&/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(payload.created_at)?Date.parse(payload.created_at):NaN;
 if(typeof email!=="string"||!emailId.test(email)||!Number.isSafeInteger(at)||at>now+maxSkew*1000)
   return json({error:"Invalid event"},400);
 const cutoff=now-retentionDays*86400000;
 if(at<cutoff)return json({received:true},200); // Don't recreate expired tracking.
 const db=env.PRACTICE_DB;
 try{
  const {known}=await trackingSources(db);
  if(!known.length)return json({error:"Unavailable"},503);
  const match=await query(db,`SELECT 1 FROM (${known.join(" UNION ALL ")}) WHERE lower(id)=? LIMIT 1`,email.toLowerCase());
  // Unknown messages might belong to an unrelated sender on the same
  // account. Do not collect them, irrespective of what the event claims.
  if(!match.results?.length)return json({received:true},200);
  await ensure(db);
  await db.batch([
    db.prepare("INSERT INTO practice_email_engagement(event_id,email_id,kind,event_at) VALUES(?,?,?,?) ON CONFLICT(event_id) DO NOTHING")
      .bind(id,email.toLowerCase(),kind,at),
    db.prepare("DELETE FROM practice_email_engagement WHERE event_at<?").bind(cutoff),
  ]);
  return json({received:true},200);
 }catch{return json({error:"Unavailable"},503);}
}

// All provider receipts stay on the server. Only normalized record identifiers,
// subjects from existing manual CRM emails, known message categories, and
// aggregate counts/times leave this helper. Recipients and bodies never do.
const sources={
 practice_communications:`SELECT provider_id AS id,'CRM email' AS kind,COALESCE(subject,'') AS subject,created_at AS sent_at,1 AS priority
   FROM practice_communications WHERE channel='email' AND status IN ('accepted','sent','delivered') AND provider_id IS NOT NULL`,
 email_attempts:`SELECT provider_message_id AS id,'Booking confirmation' AS kind,'' AS subject,unixepoch(created_at)*1000 AS sent_at,2 AS priority
   FROM email_attempts WHERE status='accepted' AND provider_message_id IS NOT NULL`,
 practice_action_emails:`SELECT provider_id AS id,
   CASE kind WHEN 'cancel' THEN 'Cancellation notice' WHEN 'refund' THEN 'Refund notice' ELSE 'Reschedule notice' END AS kind,
   '' AS subject,COALESCE(attempted_ms,created_ms) AS sent_at,3 AS priority
   FROM practice_action_emails WHERE delivery_mode='live' AND status='accepted' AND provider_id IS NOT NULL`,
 practice_gift_cards:`SELECT provider_message_id AS id,'Gift card email' AS kind,'' AS subject,unixepoch(email_accepted_at)*1000 AS sent_at,4 AS priority
   FROM practice_gift_cards WHERE email_accepted_at IS NOT NULL AND provider_message_id IS NOT NULL`,
 practice_referral_invites:`SELECT provider_message_id AS id,'Referral invite' AS kind,'' AS subject,unixepoch(created_at)*1000 AS sent_at,5 AS priority
   FROM practice_referral_invites WHERE state='accepted' AND provider_message_id IS NOT NULL`,
 practice_campaign_recipients:`SELECT r.provider_id AS id,'Campaign' AS kind,c.subject AS subject,r.sent_ms AS sent_at,6 AS priority
   FROM practice_campaign_recipients r JOIN practice_campaigns c ON c.id=r.campaign_id WHERE r.state='sent' AND r.provider_id IS NOT NULL`,
};

async function trackingSources(db){
 const available=await query(db,`SELECT name FROM sqlite_schema WHERE type='table' AND name IN
     ('practice_communications','email_attempts','practice_action_emails','practice_gift_cards','practice_referral_invites','practice_campaign_recipients','practice_email_engagement')`);
 const tables=new Set((available.results||[]).map(x=>x.name));
 const known=Object.entries(sources).filter(([key])=>tables.has(key)).map(([,value])=>value);
 return {tables,known};
}

export async function readEmailTracking(db,{days=30,now=Date.now()}={}){
 days=recentDays.has(Number(days))?Number(days):30;
 const empty={days,sent:0,opened:0,clicked:0,openEvents:0,clickEvents:0,lastEventAt:null,rows:[]};
 try{
  const {tables,known}=await trackingSources(db);
  if(!known.length)return {status:"unavailable",...empty};
  const events=tables.has("practice_email_engagement")?"SELECT email_id,kind,event_at FROM practice_email_engagement"
    :"SELECT NULL AS email_id,NULL AS kind,NULL AS event_at WHERE 0";
  const result=await query(db,`WITH receipts AS (${known.join(" UNION ALL ")}),
    ranked AS (SELECT lower(id) AS id,kind,subject,sent_at,ROW_NUMBER() OVER
      (PARTITION BY lower(id) ORDER BY priority,sent_at,kind,subject) AS rank FROM receipts
      WHERE length(id)=36 AND substr(id,9,1)='-' AND substr(id,14,1)='-' AND substr(id,19,1)='-'
        AND substr(id,24,1)='-' AND length(replace(id,'-',''))=32 AND lower(replace(id,'-','')) NOT GLOB '*[^0-9a-f]*'
        AND sent_at BETWEEN ? AND ?),
    events AS (${events}), activity AS (
      SELECT s.id,s.kind,s.subject,s.sent_at,
        SUM(CASE WHEN e.kind='open' THEN 1 ELSE 0 END) AS opens,
        SUM(CASE WHEN e.kind='click' THEN 1 ELSE 0 END) AS clicks,MAX(e.event_at) AS last_at
      FROM ranked s LEFT JOIN events e ON e.email_id=s.id AND e.event_at<=? WHERE s.rank=1
      GROUP BY s.id,s.kind,s.subject,s.sent_at
    )
    SELECT *,COUNT(*) OVER () AS total_sent,
      SUM(opens>0) OVER () AS total_opened,SUM(clicks>0) OVER () AS total_clicked,
      SUM(opens) OVER () AS total_opens,SUM(clicks) OVER () AS total_clicks
    FROM activity ORDER BY sent_at DESC,id DESC LIMIT 100`,now-days*86400000,now,now);
  const latest=tables.has("practice_email_engagement")?
    (await query(db,"SELECT MAX(event_at) AS at FROM practice_email_engagement WHERE event_at<=?",now)).results?.[0]?.at:null;
  const rows=result.results||[], totals=rows[0];
  return {status:"ready",...empty,lastEventAt:Number.isSafeInteger(latest)?latest:null,...(totals?{
    sent:totals.total_sent,opened:totals.total_opened,clicked:totals.total_clicked,
    openEvents:totals.total_opens,clickEvents:totals.total_clicks,
    rows:rows.map(row=>({id:row.id,kind:row.kind,subject:row.subject,sentAt:row.sent_at,
      opens:row.opens,clicks:row.clicks,lastAt:row.last_at})),
  }:{})};
 }catch{return {status:"unavailable",...empty};}
}
