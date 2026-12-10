// Body Pros Coffee invite drafts. Drafts are generated here and sent only when the
// owner reviews and confirms them in the existing contact email composer (Resend).
export const COFFEE_SUBJECT="Body Pros Coffee, Tuesdays 8am at Slow Pour";
const clean=s=>String(s??"").replace(/\s+/g," ").trim();
export function coffeeGreeting(name){
 const n=clean(name);
 if(!n||/^general business contact$/i.test(n)||/^b2b import test$/i.test(n))return "Hi there,";
 const first=n.split(" ")[0];
 return first.length>40?"Hi there,":"Hi "+first+",";
}
export function coffeeDraft(name){
 return {subject:COFFEE_SUBJECT,body:[
  coffeeGreeting(name),
  "I'm Mason, a functional massage therapist in the Sellwood area (masonpalmer.co).",
  "I host a weekly coffee called Body Pros Coffee. Tuesdays, 8:00 to 9:00am at Slow Pour Coffee in Sellwood. It's casual, no pitch. You meet other local practitioners and trade referrals.",
  "Anyone who comes gets a free 30 minute massage from me.",
  "Reply \"I'm in\" or tell me a different day that works.",
  "Mason"].join("\n\n")};
}
const testLead=l=>/@example\.invalid$/i.test(l.email||"")||/^fictional test company$/i.test(l.company||"");
// B2B leads with an email, plus whether a coffee invite was already sent or attempted.
export async function coffeeLeads(db){
 const rows=(await db.prepare(`SELECT l.id,l.name,l.company,l.email,
   (SELECT status FROM practice_communications c WHERE c.kind='b2b' AND c.contact_id=l.id AND c.channel='email' AND c.subject=? AND c.status IN ('accepted','dispatching','review','sent','delivered') ORDER BY c.created_at DESC LIMIT 1) AS mail_status
  FROM practice_business_leads l WHERE l.email<>'' ORDER BY l.created_at,l.id LIMIT 200`).bind(COFFEE_SUBJECT).all()).results||[];
 return rows.filter(l=>!testLead(l));
}
const statusLabel={accepted:"Sent (accepted by Resend)",sent:"Sent",delivered:"Delivered",dispatching:"Sending, check Activity",review:"Needs review, check Activity"};
export function renderCoffeeInvites(all,escape){
 const leads=[...all.filter(l=>!l.mail_status),...all.filter(l=>l.mail_status)], ready=all.filter(l=>!l.mail_status).length;
 const rows=leads.map(l=>'<tr><td>'+escape(l.company||"—")+'</td><td>'+escape(l.name)+'</td><td>'+escape(l.email)+'</td><td>'+escape(statusLabel[l.mail_status]||"Not sent")+
  '</td><td><a href="/admin/contact?kind=b2b&amp;id='+encodeURIComponent(l.id)+'&amp;tab=email&amp;draft=coffee">'+(l.mail_status?"View":"Review draft")+'</a></td></tr>').join("");
 return '<h1>Body Pros Coffee invites</h1><p>Every Tuesday, 8:00 to 9:00am at Slow Pour Coffee in Sellwood. Every new B2B lead gets a draft automatically. Nothing sends until you open it, review it and click Send.</p><p><strong>'+ready+' ready to review</strong></p>'+
  '<section><div class="table-scroll"><table><thead><tr><th scope="col">Company</th><th scope="col">Contact</th><th scope="col">Email</th><th scope="col">Status</th><th scope="col">Draft</th></tr></thead><tbody>'+
  (rows||'<tr><td colspan="5">No B2B leads with an email yet.</td></tr>')+'</tbody></table></div></section>';
}
