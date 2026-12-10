import {rankQuickClients} from "./admin-quick-booking.mjs";

// Owner view only. Gift inquiries may be selected, but their plan and payment
// status never become a booking product, a payment, or a package entitlement.
const validId=/^[a-f\d-]{32,36}$/i;
const bounded=q=>typeof q==="string"?q.trim().slice(0,100):"";
const recent="created_at>=datetime('now','-30 days')";
export async function findQuickLeads(db,query){
  const q=bounded(query),base=q.toLowerCase(),prefix=base.normalize("NFKD").replace(/[^a-z0-9]/g,"").slice(0,1)||"-";
  if(q.length<2)return [];
  try{
    const {results=[]}=await db.prepare(`WITH latest AS (
      SELECT l.id,l.name,l.email,l.created_at,c.id AS client_id,c.name AS client_name,row_number() OVER (
        PARTITION BY lower(l.email) ORDER BY l.created_at DESC,l.id DESC
      ) AS rn
      FROM practice_checkout_leads l LEFT JOIN clients c ON c.email=lower(l.email)
      WHERE l.${recent} AND l.email<>''
    )
    SELECT id,name,email,client_id,client_name FROM latest
    WHERE rn=1 AND (instr(lower(name),?)>0 OR instr(lower(email),?)>0 OR instr(lower(name),?)>0)
    ORDER BY (instr(lower(name),?)>0 OR instr(lower(email),?)>0) DESC,created_at DESC LIMIT 200`)
      .bind(base,base,prefix,base,base).all();
    return rankQuickClients(results,q).slice(0,8).map(l=>l.client_id?{id:l.client_id,name:l.client_name,email:l.email,kind:"Client"}:{id:l.id,name:l.name,email:l.email,kind:"Lead"});
  }catch{
    // Some environments have not applied the lead table yet. Client search still works.
    return [];
  }
}
export async function loadQuickLead(db,id){
  if(typeof id!=="string"||!validId.test(id))return null;
  try{
    return await db.prepare(`SELECT name,email,phone FROM practice_checkout_leads WHERE id=? AND ${recent}`).bind(id).first()||null;
  }catch{return null;}
}
