// Body Pros Coffee invite drafts. Drafts are generated here and sent only when the
// owner reviews and confirms them in the existing contact email composer (Resend).
export const COFFEE_SUBJECT="Body Pros Coffee, Tuesdays 8am at Slow Pour";
const clean=s=>String(s??"").replace(/\s+/g," ").trim();
export function coffeeGreeting(name){
 const n=clean(name);
 if(!n||/@|^[+(]?\d/.test(n)||/^general business contact$/i.test(n)||/^b2b import test$/i.test(n))return "Hi there,";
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
export const coffeeEligible=l=>Boolean(l?.email)&&!/@example\.invalid$/i.test(l.email)&&!/^fictional test company$/i.test(l.company||"");
// Map of B2B lead id to the status of its coffee invite email, if one was sent or attempted.
export async function coffeeStatuses(db){
 const rows=(await db.prepare("SELECT contact_id,status FROM practice_communications WHERE kind='b2b' AND channel='email' AND subject=? AND status IN ('accepted','dispatching','review','sent','delivered') ORDER BY created_at").bind(COFFEE_SUBJECT).all()).results||[];
 return new Map(rows.map(r=>[r.contact_id,r.status]));
}
export function coffeeLink(row,escape){
 if(!coffeeEligible(row))return "";
 if(row.coffee)return '<span class="pipe-tag">'+(["accepted","sent","delivered"].includes(row.coffee)?"Coffee invite sent":"Coffee invite: check Activity")+'</span>';
 return '<a href="/admin/contact?kind=b2b&amp;id='+encodeURIComponent(row.id)+'&amp;tab=email&amp;draft=coffee">Review coffee invite</a>';
}
