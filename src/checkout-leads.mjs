import {defineRead} from "./db-reads.mjs";
import {withLeadClicks} from "./lead-clicks.mjs";
const leadsRead=defineRead("checkout-leads",["practice_checkout_leads","purchases","practice_bookings","practice_payments","practice_lead_clicks"]);
export const leadCaptureReady=env=>env.PRACTICE_CHECKOUT_LEADS==="enabled"&&Boolean(env.PRACTICE_DB);
export async function saveCheckoutLead(db,m){
 await db.prepare(`INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone)
 VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`).bind(m.event,m.plan,m.start,m.name,m.email.trim().toLowerCase(),m.phone).run();
}
export async function attachCheckoutLead(db,id,session){
 await db.prepare("UPDATE practice_checkout_leads SET stripe_session_id=? WHERE id=? AND stripe_session_id IS NULL").bind(session,id).run();
}
export const checkoutLeads=(db,gate=false,allActivity=false,limit=150)=>
 allActivity?leadsRead(db,()=>loadCheckoutLeads(db,gate,allActivity,limit),{tag:[Boolean(gate),limit].join()}):loadCheckoutLeads(db,gate,allActivity,limit);
async function loadCheckoutLeads(db,gate,allActivity,limit){
 const {results=[]}=await db.prepare(`WITH latest AS (
 SELECT l.*,CASE WHEN p.stripe_session_id IS NOT NULL AND (payment.booking_id IS NOT NULL OR p.id LIKE 'topup:%') THEN 'Paid'
 WHEN l.stripe_session_id IS NOT NULL THEN 'Checkout created'
 ${gate?"WHEN l.entry_cta LIKE 'gift-%' THEN 'Gift card requested'":""}
 ELSE 'Details submitted' END status
 FROM practice_checkout_leads l LEFT JOIN purchases p ON p.stripe_session_id=l.stripe_session_id
 LEFT JOIN practice_bookings b ON b.purchase_id=p.id
 LEFT JOIN practice_payments payment ON payment.booking_id=b.id
 WHERE (l.created_at>=datetime('now','-30 days')${gate?" OR l.entry_cta IN ('admin-past-client','admin-facebook','admin-instagram','admin-facebook-engaged','admin-instagram-engaged')":""})
 ), dedup AS (
 SELECT *, row_number() OVER(PARTITION BY CASE WHEN email='' THEN id ELSE email END,plan,starts_at${gate?",entry_cta":""} ORDER BY (status='Paid') DESC,
 (status='Checkout created') DESC, created_at DESC,id DESC) AS rk FROM latest
 )
 SELECT id,plan,starts_at,name,email,phone,created_at,status${gate?",entry_cta,entry_plan,facebook_url,instagram_url,dm_draft":""} FROM dedup ${allActivity?"":"WHERE rk=1"} ORDER BY created_at DESC,id DESC LIMIT ${Number(limit)||150}`).all();
 return gate?withLeadClicks(db,results):results;
}
