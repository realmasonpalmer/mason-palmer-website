import {safeAdminPost,signAdminForm,verifyAdminForm} from "./admin-action-forms.mjs";
import {waitlistUnsubscriber} from "./course-waitlist.mjs";
import {holidayGiftEmails} from "./holiday-gift-emails.mjs";

// One-off emails to everyone in the Clients tab. Leads live in other tables and
// are never read here. Every recipient row is unique per campaign and claimed
// before sending, and Resend gets a stable idempotency key, so nobody is emailed twice.
export const campaignsPath="/admin/campaigns";
export const unsubscribePath="/unsubscribe";
const MINUTE=60_000,HOUR=60*MINUTE;
const perPass=40,maxAttempts=5,claimMs=2*MINUTE;
const retryWindow=23*HOUR; // Resend remembers an idempotency key for 24 hours.
const maxBody=24_000;
const idFormat=/^(?:[a-z0-9]+(?:-[a-z0-9]+)*)$/;
const tokenFormat=/^[a-f0-9]{32}$/;
const address=/^[^\s@<>,;:"()]+@[^\s@<>,;:"()]+\.[^\s@<>,;:"()]+$/;
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const all=async(db,sql,...v)=>(await db.prepare(sql).bind(...v).all()).results||[];
const first=(db,sql,...v)=>db.prepare(sql).bind(...v).first();
const run=(db,sql,...v)=>db.prepare(sql).bind(...v).run();
const changed=r=>Number(r?.meta?.changes)>0;

const giftStart=Date.parse("2026-12-24T08:00:00Z"),giftEnd=Date.parse("2026-12-25T08:00:00Z"); // December 24, Pacific.
const designed={
 "holiday-gift-2026-announcement":{name:"Holiday gift cards: announcement",subject:"$100 off massage gift cards, ends Dec 24",
   ...holidayGiftEmails.announcement,notBefore:0,endsAt:giftEnd,suggestAt:0},
 "holiday-gift-2026-last-call":{name:"Holiday gift cards: last call",subject:"Last day: $100 off massage gift cards",
   ...holidayGiftEmails.lastCall,notBefore:giftStart,endsAt:giftEnd,suggestAt:giftStart+9*HOUR},
};
const schema=[
 `CREATE TABLE IF NOT EXISTS practice_campaigns(
   id TEXT PRIMARY KEY NOT NULL,name TEXT NOT NULL,subject TEXT NOT NULL,message TEXT NOT NULL DEFAULT '',
   button_label TEXT NOT NULL DEFAULT '',button_url TEXT NOT NULL DEFAULT '',
   status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','scheduled','sending','sent','expired')),
   scheduled_ms INTEGER,started_ms INTEGER,created_ms INTEGER NOT NULL,revision INTEGER NOT NULL DEFAULT 1)`,
 `CREATE TABLE IF NOT EXISTS practice_campaign_recipients(
   campaign_id TEXT NOT NULL,email TEXT NOT NULL,client_id TEXT NOT NULL,name TEXT NOT NULL DEFAULT '',token TEXT NOT NULL UNIQUE,
   state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','sent','failed','skipped')),
   attempts INTEGER NOT NULL DEFAULT 0,first_ms INTEGER,claimed_ms INTEGER,sent_ms INTEGER,provider_id TEXT,
   PRIMARY KEY(campaign_id,email))`,
 "CREATE TABLE IF NOT EXISTS practice_campaign_exclusions(campaign_id TEXT NOT NULL,client_id TEXT NOT NULL,PRIMARY KEY(campaign_id,client_id))",
 "CREATE TABLE IF NOT EXISTS practice_email_optouts(email TEXT PRIMARY KEY NOT NULL,created_ms INTEGER NOT NULL)",
];
const ready=new WeakMap();
function ensure(db){
 if(!ready.has(db))ready.set(db,db.batch([...schema.map(s=>db.prepare(s)),
   ...Object.entries(designed).map(([id,d])=>db.prepare("INSERT INTO practice_campaigns(id,name,subject,created_ms) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING")
     .bind(id,d.name,d.subject,0))]).catch(e=>{ready.delete(db);throw e;}));
 return ready.get(db);
}
const installed=async db=>Boolean(await first(db,"SELECT 1 AS yes FROM sqlite_schema WHERE type='table' AND name='practice_campaign_recipients'"));

const pacific=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",weekday:"short",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
const when=ms=>pacific.format(ms)+" Pacific";
const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const localInput=ms=>{const p=Object.fromEntries(parts.formatToParts(ms).map(x=>[x.type,x.value]));return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;};
// A datetime-local value read as Pacific time, across daylight saving changes.
export function pacificTime(value){
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value||""))return null;
 const base=Date.parse(value+":00Z");
 if(!Number.isFinite(base))return null;
 return [7,8].map(h=>base+h*HOUR).find(ms=>localInput(ms)===value)??null;
}

export function greetingName(name){
 const word=String(name||"").trim().split(/\s+/)[0]||"";
 if(!/^\p{L}[\p{L}'’-]*$/u.test(word))return "there";
 return word===word.toUpperCase()||word===word.toLowerCase()?word[0].toUpperCase()+word.slice(1).toLowerCase():word;
}
const footerText="Mason Palmer - Massage & Movement, LLC\n1311 SE Miller St, Portland, OR 97202\nYou’re getting this because you’re on Mason Palmer’s client list.";
function plainEmail(c){
 const sans="-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
 const paragraphs=c.message.split(/\n{2,}/).map(p=>`<p style="margin:0 0 18px;font:400 17px/27px ${sans};color:#35322c">${esc(p).replaceAll("\n","<br>")}</p>`).join("");
 const button=c.button_url?`<p style="margin:26px 0"><a href="${esc(c.button_url)}" style="display:inline-block;padding:14px 24px;background:#292622;border-radius:4px;font:600 16px/20px ${sans};color:#fffdf8;text-decoration:none">${esc(c.button_label)}</a></p>`:"";
 return {html:`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.subject)}</title></head>
<body style="margin:0;padding:0;background:#ece4d6"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ece4d6"><tr><td align="center" style="padding:24px 10px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#fffdf8;border-radius:10px"><tr><td style="padding:34px 26px 14px">${paragraphs}${button}</td></tr>
<tr><td style="padding:22px 26px 30px;border-top:1px solid #e2d8c6"><p style="margin:0;font:400 13px/20px ${sans};color:#655d52">${esc(footerText).replace("\nYou","\n\nYou").replaceAll("\n","<br>")} <a href="{{unsubscribe_url}}" style="color:#655d52;text-decoration:underline">Unsubscribe</a></p></td></tr>
</table></td></tr></table></body></html>`,
  text:c.message+(c.button_url?`\n\n${c.button_label}: ${c.button_url}`:"")+`\n\n--\n${footerText}\nUnsubscribe: {{unsubscribe_url}}`};
}
export function campaignMessage(campaign,{name="",url}){
 const source=designed[campaign.id]||plainEmail(campaign),hi=greetingName(name);
 const fill=(s,safe)=>s.replaceAll("{{first_name}}",()=>safe(hi)).replaceAll("{{unsubscribe_url}}",()=>safe(url));
 return {subject:campaign.subject,html:fill(source.html,esc),text:fill(source.text,String)};
}
const listHeaders=url=>({"List-Unsubscribe":`<${url}>`,"List-Unsubscribe-Post":"List-Unsubscribe=One-Click"});

async function audience(db,id){
 const rows=await all(db,`SELECT c.id,c.name,lower(trim(c.email)) AS email,
   EXISTS(SELECT 1 FROM practice_email_optouts o WHERE o.email=lower(trim(c.email))) AS opted_out,
   EXISTS(SELECT 1 FROM practice_campaign_exclusions x WHERE x.campaign_id=? AND x.client_id=c.id) AS excluded
   FROM clients c ORDER BY lower(c.name),lower(c.email),c.id`,id);
 return rows.map(r=>({...r,valid:address.test(r.email)&&!/\.invalid$|@example\./.test(r.email)}));
}
const goesTo=r=>r.valid&&!r.opted_out&&!r.excluded;

// Marks the campaign as sending and freezes its recipient list in one transaction.
async function start(db,campaign,now){
 const people=[...new Map((await audience(db,campaign.id)).filter(goesTo).map(r=>[r.email,r])).values()];
 if(!people.length)return false;
 const next=campaign.revision+1;
 const results=await db.batch([
  db.prepare("UPDATE practice_campaigns SET status='sending',started_ms=?,revision=? WHERE id=? AND revision=? AND status IN ('draft','scheduled')")
    .bind(now,next,campaign.id,campaign.revision),
  ...people.map(p=>db.prepare(`INSERT INTO practice_campaign_recipients(campaign_id,email,client_id,name,token)
    SELECT ?,?,?,?,lower(hex(randomblob(16))) WHERE EXISTS(SELECT 1 FROM practice_campaigns WHERE id=? AND status='sending' AND revision=? AND started_ms=?)
    ON CONFLICT(campaign_id,email) DO NOTHING`).bind(campaign.id,p.email,p.id,p.name||"",campaign.id,next,now)),
 ]);
 return changed(results[0]);
}

async function sendPending(db,campaign,{sendMail,origin,clock}){
 const ends=designed[campaign.id]?.endsAt||Infinity;
 for(let n=0;n<perPass;n++){
  const now=clock();
  if(now>=ends){
   await run(db,"UPDATE practice_campaign_recipients SET state='skipped' WHERE campaign_id=? AND state='pending'",campaign.id);
   break;
  }
  const r=await first(db,`SELECT * FROM practice_campaign_recipients WHERE campaign_id=? AND (state='pending' OR (state='sending' AND claimed_ms<?))
    ORDER BY attempts,email LIMIT 1`,campaign.id,now-claimMs);
  if(!r)break;
  const where="WHERE campaign_id=? AND email=? AND state=? AND attempts=?",key=[campaign.id,r.email,r.state,r.attempts];
  if(await first(db,"SELECT 1 AS yes FROM practice_email_optouts WHERE email=?",r.email)){
   await run(db,"UPDATE practice_campaign_recipients SET state='skipped' "+where,...key);continue;
  }
  // Past Resend's memory of the key, a retry could email someone twice.
  if(r.attempts>=maxAttempts||r.first_ms&&now-r.first_ms>retryWindow){
   await run(db,"UPDATE practice_campaign_recipients SET state='failed' "+where,...key);continue;
  }
  if(!changed(await run(db,"UPDATE practice_campaign_recipients SET state='sending',claimed_ms=?,first_ms=COALESCE(first_ms,?),attempts=attempts+1 "+where,now,now,...key)))continue;
  const url=origin+unsubscribePath+"?t="+r.token;
  const settle=(set,...v)=>run(db,`UPDATE practice_campaign_recipients SET ${set} WHERE campaign_id=? AND email=? AND state='sending' AND attempts=?`,...v,campaign.id,r.email,r.attempts+1);
  let id;
  try{
   id=await sendMail(`campaign/${campaign.id}/${r.token}`,{to:r.email,...campaignMessage(campaign,{name:r.name,url}),headers:listHeaders(url)});
  }catch(error){
   const status=Number(/^resend_send_(\d{3})$/.exec(error?.message||"")?.[1]||0);
   if(status===429){ // Daily or rate limit: definitely not sent. A later pass continues.
    await settle("state='pending',attempts=attempts-1,first_ms=?",r.first_ms??null);return;
   }
   if([400,422].includes(status))await settle("state='failed'");
   else{await settle("state='pending'");return;} // Outage, timeout or account problem: retry with the same key on the next pass.
   continue;
  }
  await settle("state='sent',sent_ms=?,provider_id=?",clock(),typeof id==="string"?id:null);
 }
 await run(db,`UPDATE practice_campaigns SET status='sent',revision=revision+1 WHERE id=? AND status='sending'
   AND NOT EXISTS(SELECT 1 FROM practice_campaign_recipients WHERE campaign_id=? AND state IN ('pending','sending'))`,campaign.id,campaign.id);
}

// Runs from the five-minute schedule and right after the owner presses Send.
export async function runCampaigns(env,{sendMail,origin,clock=Date.now}){
 const db=env.PRACTICE_DB;
 if(!db||!sendMail||!await installed(db))return;
 const now=clock();
 for(const c of await all(db,"SELECT * FROM practice_campaigns WHERE status='scheduled' AND scheduled_ms<=?",now)){
  // Never send an old schedule late or a promotion that is over.
  if(now>=(designed[c.id]?.endsAt||Infinity)||now-c.scheduled_ms>12*HOUR)
   await run(db,"UPDATE practice_campaigns SET status='expired',revision=revision+1 WHERE id=? AND revision=? AND status='scheduled'",c.id,c.revision);
  else await start(db,c,now);
 }
 for(const c of await all(db,"SELECT * FROM practice_campaigns WHERE status='sending' ORDER BY started_ms LIMIT 3"))
  await sendPending(db,c,{sendMail,origin,clock});
}

const page=(title,body,status=200)=>new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{margin:0;background:#f8f5ef;color:#292723;font:18px/1.55 system-ui}main{max-width:32rem;margin:12vh auto 0;padding:0 24px}h1{font:400 2.2rem/1.2 Georgia,serif}button{font:inherit;padding:.7rem 1.2rem;min-height:48px;border:0;border-radius:8px;background:#292622;color:#fffdf8;cursor:pointer}a{color:#69452e}</style></head>
<body><main><h1>${esc(title)}</h1>${body}</main></body></html>`,{status,headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff",
 "Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"}});
// Opening the link only shows a button, because mail scanners open links too.
// Mail apps' own one-click unsubscribe posts to the same address.
export async function unsubscribe(req,env,{now=Date.now()}={}){
 const token=new URL(req.url).searchParams.get("t")||"",db=env.PRACTICE_DB;
 const contact='<p>Email <a href="mailto:hello@masonpalmer.co">hello@masonpalmer.co</a> and I’ll take you off the list.</p>';
 if(!["GET","HEAD","POST"].includes(req.method))return page("This page isn’t available","",405);
 try{
  const known=db&&tokenFormat.test(token);
  const row=known?(await installed(db)?await first(db,"SELECT email FROM practice_campaign_recipients WHERE token=?",token):null)||await waitlistUnsubscriber(db,token):null;
  if(!row)return page("This link isn’t working",contact,404);
  if(req.method!=="POST")return page("Unsubscribe?",`<p>You won’t get any more news or offers. Emails about your own appointments will still arrive.</p><form method="post" action="${unsubscribePath}?t=${token}"><button>Unsubscribe</button></form>`);
  await run(db,"INSERT INTO practice_email_optouts(email,created_ms) VALUES(?,?) ON CONFLICT(email) DO NOTHING",row.email,now);
  return page("You’re unsubscribed","<p>You won’t get any more news or offers. Emails about your own appointments will still arrive.</p>");
 }catch{return page("That didn’t go through","<p>Please try again in a minute.</p>"+contact,503);}
}

export const campaignsCss=`
.campaigns{max-width:62rem}.campaigns h1{margin:.2rem 0 .4rem}.campaign-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:.6rem}
.campaigns .campaign-primary,.campaigns button{display:inline-flex;align-items:center;font:inherit;min-height:44px;padding:.5rem .95rem;border:1px solid #b7a795;border-radius:8px;background:#fffdf8;color:#302921;cursor:pointer;text-decoration:none}
.campaigns .campaign-primary{background:#292622;border-color:#292622;color:#fffdf8}
.campaign-list{list-style:none;margin:1rem 0;padding:0;border-top:1px solid #ded7ca}.campaign-list a{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.2rem 1.2rem;padding:.95rem .3rem;border-bottom:1px solid #ded7ca;text-decoration:none;color:inherit}
.campaign-list a:hover{background:#f2ece2}.campaign-list strong{display:block;color:#69452e}.campaign-list small,.campaign-muted{color:#65594d}
.campaign-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,25rem);gap:1.6rem;align-items:start;margin-top:1rem}
.campaign-grid iframe{width:100%;height:42rem;border:1px solid #ded7ca;border-radius:10px;background:#ece4d6}
.campaign-people{max-height:19rem;overflow:auto;border:1px solid #ded7ca;border-radius:8px;margin:.6rem 0 1rem;background:#fffdf8}
.campaign-people label,.campaign-people div{display:flex;gap:.65rem;align-items:center;min-height:44px;padding:.4rem .8rem;border-bottom:1px solid #ece5d9;margin:0}
.campaign-people span{min-width:0;overflow-wrap:anywhere}.campaign-people small{display:block;color:#65594d}.campaign-people div{justify-content:space-between}
.campaign-people input{width:20px;height:20px;flex:none}.campaign-actions{display:flex;flex-wrap:wrap;gap:.6rem;align-items:end;margin:.9rem 0}
.campaign-actions label,.campaign-form label{display:grid;gap:.25rem;font-weight:600}.campaign-actions input{min-height:44px;font:inherit}
.campaign-form{max-width:38rem;display:grid;gap:1rem;margin-top:1rem}.campaign-form input,.campaign-form textarea{width:100%;font:inherit;padding:.55rem .65rem;border:1px solid #c9bba9;border-radius:7px;background:#fffdfa;min-height:44px}
.campaign-form textarea{min-height:13rem;resize:vertical}.campaign-form label small{font-weight:400;color:#65594d}.campaign-note{padding:.6rem .8rem;border-radius:8px;background:#f1e7d8}
@media(max-width:900px){.campaign-grid{grid-template-columns:minmax(0,1fr)}.campaign-grid iframe{height:34rem}}`;
const refresh="setTimeout(()=>location.replace(location.pathname+location.search),4000);";
const countScript=`(()=>{const f=document.querySelector("form[data-campaign-send]");if(!f)return;
const paint=()=>{const n=f.querySelectorAll('input[name=to]:checked').length;f.querySelectorAll("[data-send-count]").forEach(b=>{b.textContent=b.dataset.sendCount.replace("#",n+(n===1?" client":" clients"));b.closest("button").disabled=!n;});};
f.addEventListener("change",paint);paint();
f.addEventListener("submit",e=>{const b=e.submitter,n=f.querySelectorAll('input[name=to]:checked').length;if(b&&b.value==="send"&&!confirm("Email "+n+(n===1?" client":" clients")+" now?"))e.preventDefault();});})();`;

const count=async(db,id)=>Object.fromEntries((await all(db,"SELECT state,COUNT(*) AS n FROM practice_campaign_recipients WHERE campaign_id=? GROUP BY state",id)).map(r=>[r.state,r.n]));
const statusText=(c,n={})=>{
 const total=Object.values(n).reduce((a,b)=>a+b,0);
 return c.status==="scheduled"?"Scheduled for "+when(c.scheduled_ms):c.status==="sending"?`Sending: ${n.sent||0} of ${total}`
  :c.status==="sent"?`Sent to ${n.sent||0} · ${when(c.started_ms)}`:c.status==="expired"?"Not sent: the date passed":(designed[c.id]?.endsAt||Infinity)<=Date.now()?"Offer ended":"Draft";
};
const notices={test:"Test sent to hello@masonpalmer.co.",testfail:"The test didn’t send. Try again.",canceled:"Schedule canceled. Nothing was sent.",stale:"This campaign changed since you opened it. Check it and try again.",
 none:"Pick at least one client.",time:"Pick a time in the future that’s before the offer ends.",early:"This one says “ends tonight”, so it can only go out on December 24.",saved:"Saved."};

// The Worker authenticates the owner before calling this.
export async function campaignsAdmin(req,env,{origin,render,sendMail,dispatch,clock=Date.now}){
 const db=env.PRACTICE_DB,u=new URL(req.url),wrap=(body,status=200,script="")=>render(`<div class="campaigns">${body}</div>`,status,{css:campaignsCss,script});
 const fail=(text,status)=>wrap(`<h1>Campaigns</h1><p>${esc(text)}</p><p><a href="${campaignsPath}">Back to Campaigns</a></p>`,status);
 if(!db)return fail("Practice records are unavailable.",503);
 const go=(id,note="")=>new Response(null,{status:303,headers:{Location:campaignsPath+(id?"?id="+encodeURIComponent(id)+(note?"&note="+note:""):""),"Cache-Control":"private, no-store"}});
 const read=id=>idFormat.test(id||"")&&id.length<=64?first(db,"SELECT * FROM practice_campaigns WHERE id=?",id):null;
 try{
  await ensure(db);
  if(["GET","HEAD"].includes(req.method)){
   const note=notices[u.searchParams.get("note")],banner=note?`<p class="campaign-note" role="status">${esc(note)}</p>`:"";
   if(u.searchParams.has("new")||u.searchParams.has("edit")){
    const old=u.searchParams.has("edit")?await read(u.searchParams.get("edit")):null;
    if(u.searchParams.has("edit")&&(!old||old.status!=="draft"||designed[old.id]))return fail("This campaign can’t be edited.",404);
    const c=old||{id:crypto.randomUUID(),revision:0,name:"",subject:"",message:"Hi {{first_name}},\n\n",button_label:"",button_url:""};
    const proof=await signAdminForm(req,{action:"campaign-save",id:c.id,revision:c.revision});
    return wrap(`<p><a href="${campaignsPath}">‹ Campaigns</a></p><h1>${old?"Edit campaign":"New campaign"}</h1>
     <form class="campaign-form" method="post" action="${campaignsPath}"><input type="hidden" name="action" value="save"><input type="hidden" name="proof" value="${esc(proof)}">
     <label>Name <small>Only you see this</small><input name="name" required maxlength="100" value="${esc(c.name)}"></label>
     <label>Subject<input name="subject" required maxlength="150" value="${esc(c.subject)}"></label>
     <label>Message <small>{{first_name}} becomes each client’s first name. Your address and an unsubscribe link are added at the bottom.</small><textarea name="message" required maxlength="6000">${esc(c.message)}</textarea></label>
     <label>Button label <small>Optional</small><input name="button_label" maxlength="50" value="${esc(c.button_label)}"></label>
     <label>Button link <small>Optional, starts with https://</small><input name="button_url" type="url" maxlength="500" pattern="https://.+" value="${esc(c.button_url)}"></label>
     <div><button class="campaign-primary">Save and preview</button></div></form>`);
   }
   if(u.searchParams.has("id")){
    const c=await read(u.searchParams.get("id"));
    return c?detail(c,banner):fail("Campaign not found.",404);
   }
   const rows=await all(db,"SELECT * FROM practice_campaigns ORDER BY created_ms DESC,id LIMIT 100"),items=[];
   for(const c of rows)items.push(`<li><a href="${campaignsPath}?id=${encodeURIComponent(c.id)}"><span><strong>${esc(c.name)}</strong><small>${esc(c.subject)}</small></span><small>${esc(statusText(c,await count(db,c.id)))}</small></a></li>`);
   return wrap(`<header class="campaign-head"><h1>Campaigns</h1><a class="campaign-primary" href="${campaignsPath}?new=1">New campaign</a></header><p class="campaign-muted">Emails to everyone in your Clients tab. Leads never get these.</p>${banner}<ul class="campaign-list">${items.join("")}</ul>`);
  }
  if(!safeAdminPost(req,origin))return fail("That action isn’t available.",403);
  const raw=await req.text();
  if(raw.length>maxBody*4)return fail("That’s too long to save.",413);
  const f=new URLSearchParams(raw),action=f.get("action")||"";
  if(!["save","test","send","schedule","cancel"].includes(action))return fail("That action isn’t available.",400);
  const proof=await verifyAdminForm(req,f.get("proof"),action==="save"?"campaign-save":"campaign-act");
  if(!proof)return fail("This page was open too long. Go back and try again.",403);
  if(action==="save")return save(f,proof);
  const c=await read(proof.id);
  if(!c)return fail("Campaign not found.",404);
  if(c.revision!==proof.revision)return go(c.id,"stale");
  if(action==="test"){
   if(!sendMail)return go(c.id,"testfail");
   try{
    const url=origin+unsubscribePath,m=campaignMessage(c,{name:"Mason",url});
    await sendMail("campaign-test/"+crypto.randomUUID(),{to:"hello@masonpalmer.co",...m,subject:"[Test] "+m.subject});
    return go(c.id,"test");
   }catch{return go(c.id,"testfail");}
  }
  if(action==="cancel"){
   const r=await run(db,"UPDATE practice_campaigns SET status='draft',scheduled_ms=NULL,revision=revision+1 WHERE id=? AND revision=? AND status='scheduled'",c.id,c.revision);
   return go(c.id,changed(r)?"canceled":"stale");
  }
  if(c.status!=="draft"||!sendMail)return go(c.id,"stale");
  const now=clock(),limits=designed[c.id]||{notBefore:0,endsAt:Infinity};
  const at=action==="schedule"?pacificTime(f.get("at")):now;
  if(at===null||action==="schedule"&&at<now+MINUTE||at>=limits.endsAt||at>now+366*24*HOUR)return go(c.id,"time");
  if(at<limits.notBefore)return go(c.id,"early");
  const chosen=new Set(f.getAll("to")),people=await audience(db,c.id);
  if(!people.some(p=>chosen.has(p.id)&&p.valid&&!p.opted_out))return go(c.id,"none");
  // Only people shown on the form and left unticked are excluded.
  const shown=new Set((f.get("shown")||"").split(","));
  await db.batch([db.prepare("DELETE FROM practice_campaign_exclusions WHERE campaign_id=?").bind(c.id),
   ...people.filter(p=>shown.has(p.id)&&!chosen.has(p.id)).map(p=>db.prepare("INSERT INTO practice_campaign_exclusions(campaign_id,client_id) VALUES(?,?) ON CONFLICT DO NOTHING").bind(c.id,p.id))]);
  if(action==="schedule"){
   const r=await run(db,"UPDATE practice_campaigns SET status='scheduled',scheduled_ms=?,revision=revision+1 WHERE id=? AND revision=? AND status='draft'",at,c.id,c.revision);
   return go(c.id,changed(r)?"":"stale");
  }
  if(!await start(db,c,now))return go(c.id,"stale");
  await dispatch();
  return go(c.id);
 }catch{console.error("Campaigns unavailable");return fail("Campaigns are temporarily unavailable. Nothing new was sent from this page.",503);}

 async function save(f,proof){
  const val=(k,max)=>(f.get(k)||"").replace(/\r\n?/g,"\n").trim().slice(0,max+1),name=val("name",100),subject=val("subject",150),message=val("message",6000),label=val("button_label",50),link=val("button_url",500);
  let okLink=!link&&!label;
  if(link&&label)try{okLink=new URL(link).protocol==="https:";}catch{okLink=false;}
  if(!name||name.length>100||!subject||subject.length>150||/\n/.test(name+subject+label)||!message||message.length>6000||label.length>50||link.length>500||!okLink||/{{(?!first_name}})/.test(message)||/{{/.test(subject))
   return fail("Not saved. Fill in the name, subject and message. A button needs both a label and an https:// link, and {{first_name}} is the only field the message can use.",400);
  const r=proof.revision===0
   ?await run(db,"INSERT INTO practice_campaigns(id,name,subject,message,button_label,button_url,created_ms) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING",proof.id,name,subject,message,label,link,clock())
   :await run(db,"UPDATE practice_campaigns SET name=?,subject=?,message=?,button_label=?,button_url=?,revision=revision+1 WHERE id=? AND revision=? AND status='draft'",name,subject,message,label,link,proof.id,proof.revision);
  return go(proof.id,changed(r)?"saved":"stale");
 }
 async function detail(c,banner){
  const n=await count(db,c.id),limits=designed[c.id]||{notBefore:0,endsAt:Infinity},now=clock(),ended=now>=limits.endsAt;
  const proof=await signAdminForm(req,{action:"campaign-act",id:c.id,revision:c.revision});
  const fields=`<input type="hidden" name="proof" value="${esc(proof)}">`,form=inner=>`<form method="post" action="${campaignsPath}">${fields}${inner}</form>`;
  let side;
  if(["sending","sent"].includes(c.status)){
   const tracked=Boolean(await first(db,"SELECT 1 AS yes FROM sqlite_schema WHERE type='table' AND name='practice_email_engagement'"));
   const people=await all(db,`SELECT r.name,r.email,r.state,${tracked?`(SELECT COUNT(*) FROM practice_email_engagement e WHERE e.email_id=lower(r.provider_id) AND e.kind='open')`:"0"} AS opens,
     ${tracked?`(SELECT COUNT(*) FROM practice_email_engagement e WHERE e.email_id=lower(r.provider_id) AND e.kind='click')`:"0"} AS clicks
     FROM practice_campaign_recipients r WHERE r.campaign_id=? ORDER BY lower(r.name),r.email`,c.id);
   const label=p=>p.state==="sent"?p.clicks?"Clicked":p.opens?"Opened":"Sent":p.state==="failed"?"Didn’t send":p.state==="skipped"?"Skipped":"Waiting";
   side=`<h2>${esc(statusText(c,n))}</h2>${n.failed?`<p role="alert">${n.failed} didn’t send. Check those addresses.</p>`:""}
    <div class="campaign-people" tabindex="0" role="region" aria-label="Recipients">${people.map(p=>`<div><span>${esc(p.name||"No name")}<small>${esc(p.email)}</small></span><small>${label(p)}</small></div>`).join("")}</div>`;
  }else if(c.status==="scheduled"){
   const people=(await audience(db,c.id)).filter(goesTo);
   side=`<h2>${esc(statusText(c))}</h2><p>${people.length} ${people.length===1?"client":"clients"} right now. Anyone you add to Clients before then is included.</p>${form('<button name="action" value="cancel">Cancel schedule</button>')}`;
  }else if(ended||c.status==="expired")side="<h2>This wasn’t sent</h2><p>Its date has passed.</p>";
  else{
   const people=await audience(db,c.id),canGet=people.filter(p=>p.valid&&!p.opted_out),out=people.length-canGet.length;
   const early=now<limits.notBefore,suggest=Math.max(limits.suggestAt||0,now+HOUR);
   side=`<h2>Who gets it</h2><form method="post" action="${campaignsPath}" data-campaign-send>${fields}<input type="hidden" name="shown" value="${esc(canGet.map(p=>p.id).join(","))}">
    <p>Everyone in your Clients tab. Untick anyone to leave out.${out?` ${out} can’t get it (unsubscribed or no working email).`:""}</p>
    <div class="campaign-people" tabindex="0" role="region" aria-label="Clients">${canGet.map(p=>`<label><input type="checkbox" name="to" value="${esc(p.id)}"${p.excluded?"":" checked"}><span>${esc(p.name||"No name")}<small>${esc(p.email)}</small></span></label>`).join("")||"<div>No clients yet.</div>"}</div>
    ${early?`<p class="campaign-muted">This one says “ends tonight”, so it can only go out on December 24.</p>`:`<div class="campaign-actions"><button class="campaign-primary" name="action" value="send"><span data-send-count="Send to # now">Send now</span></button></div>`}
    <div class="campaign-actions"><label>Send later (Pacific)<input type="datetime-local" name="at" value="${localInput(suggest)}"></label><button${early?' class="campaign-primary"':""} name="action" value="schedule"><span data-send-count="Schedule for #">Schedule</span></button></div></form>`;
  }
  const preview=campaignMessage(c,{name:"Mason",url:origin+unsubscribePath});
  return wrap(`<p><a href="${campaignsPath}">‹ Campaigns</a></p><header class="campaign-head"><h1>${esc(c.name)}</h1></header>${banner}
   <div class="campaign-grid"><div><p><span class="campaign-muted">Subject</span><br><strong>${esc(c.subject)}</strong></p><iframe title="Email preview" sandbox srcdoc="${esc(preview.html)}"></iframe></div>
   <div>${side}${c.status==="draft"&&!ended?`<div class="campaign-actions">${form('<button name="action" value="test">Send me a test</button>')}${designed[c.id]?"":`<a href="${campaignsPath}?edit=${encodeURIComponent(c.id)}">Edit</a>`}</div>`:""}</div></div>`,200,c.status==="sending"?refresh:countScript);
 }
}
