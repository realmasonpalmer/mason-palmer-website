import {safeAdminPost,signAdminForm,verifyAdminForm} from "./admin-action-forms.mjs";
import {clientPhoneTable,clientPhoneIndex} from "./admin-client-phone.mjs";

export const legacyClientPath="/admin/clients/import";
const action="legacy-client-import";
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const one=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const legacyPlans="p.plan IN ('legacy-90','legacy-60')";
const legacySelect=`SELECT p.id,p.client_id,p.plan,p.sessions,'0001-01-01T00:00:00.000Z' AS first_visit,
 '9999-12-31' AS expires_on,p.sessions+COALESCE((SELECT SUM(l.delta) FROM session_ledger l WHERE l.purchase_id=p.id),0) AS remaining
 FROM purchases p WHERE ${legacyPlans} AND p.stripe_session_id='legacy-import:'||p.id`;

// Preserve the existing paid-package query and its refund/booking safeguards.
// Only explicitly marked imports become eligible; no Stripe charge or visit is fabricated.
export async function enableLegacyCredits(db){
 const read=()=>one(db,"SELECT sql FROM sqlite_schema WHERE type='view' AND name='practice_quick_book_packages'");
 const sql=(await read())?.sql;
 if(sql?.includes("p.stripe_session_id='legacy-import:'||p.id")&&sql.includes(legacyPlans))return;
 if(sql?.includes("p.stripe_session_id='legacy-import:'||p.id")){
   const updated=sql.replace("p.plan='legacy-90' AND p.stripe_session_id='legacy-import:'||p.id",legacyPlans+" AND p.stripe_session_id='legacy-import:'||p.id");
   if(updated===sql)throw Error("Unexpected legacy package view; import unavailable.");
   await db.batch([db.prepare("DROP VIEW practice_quick_book_packages"),db.prepare(updated)]);
   if(!(await read())?.sql?.includes(legacyPlans))throw Error("Import schema not ready.");
   return;
 }
 if(!sql||!/^CREATE VIEW (?:IF NOT EXISTS )?practice_quick_book_packages AS\s+SELECT /i.test(sql)||
   !["practice_bookings","practice_payments","session_ledger","practice_admin_refunds","expires_on","remaining"].every(s=>sql.includes(s)))
   throw Error("Unexpected package view; import unavailable.");
 await db.batch([db.prepare("DROP VIEW practice_quick_book_packages"),db.prepare(sql.replace(/;\s*$/,"")+" UNION ALL "+legacySelect)]);
 if(!(await read())?.sql?.includes("p.stripe_session_id='legacy-import:'||p.id"))throw Error("Import schema not ready.");
}
export async function saveLegacyClient(db,{id,first,last,email,phone,credits,minutes=90}){
 if(![60,90].includes(minutes))throw Error("Invalid credit duration.");
 const marker="legacy-"+minutes,name=first+" "+last,purchase=marker+":"+id;
 await enableLegacyCredits(db);
 await db.batch([db.prepare(clientPhoneTable),db.prepare(clientPhoneIndex)]);
 const duplicate=await one(db,`SELECT c.id FROM clients c LEFT JOIN practice_client_phones ph ON ph.client_id=c.id
 WHERE lower(c.email)=? OR lower(c.name)=lower(?) OR ph.phone=? LIMIT 1`,email,name,phone);
 if(duplicate&&duplicate.id!==id)throw Error("Existing client found. Review their account before importing.");
 // The operation ID is stable for a retry; a fresh operation cannot reuse an existing account.
 await db.batch([
  db.prepare(`INSERT INTO clients(id,email,name) SELECT ?,?,?
    WHERE NOT EXISTS(SELECT 1 FROM clients c LEFT JOIN practice_client_phones ph ON ph.client_id=c.id
      WHERE lower(c.email)=? OR lower(c.name)=lower(?) OR ph.phone=?) ON CONFLICT DO NOTHING`).bind(id,email,name,email,name,phone),
  db.prepare(`INSERT INTO practice_client_phones(client_id,phone,revision) SELECT id,?,1 FROM clients WHERE id=? AND email=? AND name=?
    ON CONFLICT(client_id) DO NOTHING`).bind(phone,id,email,name),
  db.prepare(`INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions)
    SELECT ?,c.id,?,?,? FROM clients c JOIN practice_client_phones ph ON ph.client_id=c.id
    WHERE c.id=? AND c.email=? AND c.name=? AND ph.phone=? AND NOT EXISTS(SELECT 1 FROM purchases prior WHERE prior.client_id=c.id AND prior.plan IN ('legacy-60','legacy-90') AND prior.stripe_session_id='legacy-import:'||prior.id) ON CONFLICT DO NOTHING`).bind(purchase,"legacy-import:"+purchase,marker,credits,id,email,name,phone)
 ]);
 const saved=await one(db,`SELECT c.id,c.name,c.email,ph.phone,p.plan,p.sessions,q.remaining FROM clients c JOIN practice_client_phones ph ON ph.client_id=c.id
 JOIN purchases p ON p.client_id=c.id JOIN practice_quick_book_packages q ON q.id=p.id
 WHERE c.id=? AND c.email=? AND c.name=? AND ph.phone=? AND p.id=? AND p.plan=?`,id,email,name,phone,purchase,marker);
 if(!saved||saved.sessions!==credits)throw Error("Import was not completed; check the client directory before repeating.");
 return saved;
}
export async function legacyCreditsForClient(db,id){
 const rows=await db.prepare(`SELECT p.id,p.plan,p.sessions,NULL AS starts_at,NULL AS cancelled_at,
 p.sessions+COALESCE((SELECT SUM(l.delta) FROM session_ledger l WHERE l.purchase_id=p.id),0) AS remaining
 FROM purchases p WHERE p.client_id=? AND ${legacyPlans} AND p.stripe_session_id='legacy-import:'||p.id`).bind(id).all();
 return rows.results||[];
}
export async function legacyClientAdmin(req,db,{origin,normalizePhone,render}){
 const back='<p><a href="/admin/clients">Back to Clients</a></p>';
 if(!db)return render("<h1>Import unavailable</h1>"+back,503);
 if(req.method==="GET"){
 const proof=await signAdminForm(req,{action,id:crypto.randomUUID()});
 return render('<h1>Import an existing client</h1><p>Record remaining 60- or 90-minute credits from an older package. No payment, appointment, email or SMS is created. No expiration is assumed.</p>'+
 '<form action="'+legacyClientPath+'" method="post"><input type="hidden" name="proof" value="'+esc(proof)+'">'+
 '<p><label>First name <input name="first" required maxlength="60" autocomplete="off"></label></p>'+
 '<p><label>Last name <input name="last" required maxlength="60" autocomplete="off"></label></p>'+
 '<p><label>Email <input name="email" type="email" required maxlength="254" autocomplete="off"></label></p>'+
 '<p><label>Phone number <input name="phone" type="tel" required maxlength="30" autocomplete="off"></label></p>'+
 '<p><label>Credit duration <select name="minutes" required><option value="90">90 minutes</option><option value="60">60 minutes</option></select></label></p>'+
 '<p><label>Remaining credits <input name="credits" required type="number" min="1" max="50" step="1"></label></p>'+
 '<button>Import client and credits</button></form>'+back,200);
 }
 if(!safeAdminPost(req,origin)||Number(req.headers.get("Content-Length")||0)>4096)return render("<h1>Import form unavailable</h1>"+back,403);
 const raw=await req.text();if(raw.length>4096)return render("<h1>Import form unavailable</h1>"+back,400);
 const f=new URLSearchParams(raw),proof=await verifyAdminForm(req,f.get("proof"),action);
 const first=(f.get("first")||"").normalize("NFC").trim(),last=(f.get("last")||"").normalize("NFC").trim(),email=(f.get("email")||"").trim().toLowerCase(),phone=normalizePhone(f.get("phone")),credits=Number(f.get("credits")),minutes=Number(f.get("minutes")??"90");
 if(!proof||!(/^[a-f0-9-]{36}$/.test(proof.id||""))||!first||!last||first.length>60||last.length>60||
  /[\x00-\x1f\x7f]/.test(first+last)||!(/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email))||email.length>254||!phone||!Number.isSafeInteger(credits)||credits<1||credits>50||![60,90].includes(minutes))
 return render("<h1>Check the client details</h1><p>All fields must be valid.</p>"+back,400);
 try{
   const r=await saveLegacyClient(db,{id:proof.id,first,last,email,phone,credits,minutes});
   return render("<h1>Client imported</h1><p>"+esc(r.name)+" · "+esc(r.remaining)+" remaining "+esc(minutes)+"-minute package credits</p><p>"+esc(r.email)+" · "+esc(r.phone)+"</p><p>No payment or message was sent.</p><p><a href='/admin/clients/"+encodeURIComponent(r.id)+"'>Open client profile</a></p>"+back,200);
 }catch(e){return render("<h1>Import needs review</h1><p>"+(e.message==="Existing client found. Review their account before importing."?esc(e.message):"Check the client directory before trying again. No new charge was attempted.")+"</p>"+back,409);}
}
