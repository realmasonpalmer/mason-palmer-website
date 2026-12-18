// Which options a booking lead clicked before continuing. Only saved with a submitted lead.
export const LEAD_OPTIONS=Object.freeze({"6":"6 sessions","12":"12 sessions",single:"1 session"});
const PLANS=Object.freeze({"6":"6-choice","12":"12-choice",single:"single"});
const known=k=>typeof k==="string"&&Object.hasOwn(LEAD_OPTIONS,k);
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
export const chosenPlan=option=>known(option)?PLANS[option]:null;
const cleanClicks=list=>(Array.isArray(list)?list:[]).slice(0,40)
 .filter(c=>Array.isArray(c)&&known(c[0])&&Number.isInteger(c[1])&&c[1]>=0&&c[1]<=86400).map(c=>[c[0],c[1]]);
const table=`CREATE TABLE IF NOT EXISTS practice_lead_clicks(
 lead_id TEXT PRIMARY KEY NOT NULL,chosen TEXT NOT NULL,clicks TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`;
export async function saveLeadClicks(db,lead,input){
 if(!known(input?.option))return false;
 // A pricing-page button is the first option they clicked.
 const arrived=/^pricing-(6|12|single)$/.exec(lead.source)?.[1];
 const clicks=[...(arrived?[[arrived,0]]:[]),...cleanClicks(input.clicks)];
 await db.prepare(table).bind().run();
 await db.prepare(`INSERT INTO practice_lead_clicks(lead_id,chosen,clicks) VALUES(?,?,?)
 ON CONFLICT(lead_id) DO UPDATE SET chosen=excluded.chosen,clicks=excluded.clicks`).bind(lead.id,input.option,JSON.stringify(clicks)).run();
 return true;
}
// Lead lists must still load before the first click is saved.
export async function withLeadClicks(db,leads){
 try{
  const {results=[]}=await db.prepare("SELECT lead_id,chosen,clicks FROM practice_lead_clicks WHERE created_at>=datetime('now','-31 days')").all();
  const byId=new Map(results.map(r=>[r.lead_id,r]));
  return leads.map(l=>{
   const r=byId.get(l.id);if(!r||!known(r.chosen))return l;
   let clicks=[];try{clicks=cleanClicks(JSON.parse(r.clicks));}catch{}
   return {...l,chosen:r.chosen,clicks};
  });
 }catch{return leads;}
}
export const clickTrail=l=>!l?.chosen?"":l.clicks.length?"Clicked: "+l.clicks.map(c=>LEAD_OPTIONS[c[0]]).join(" → "):"Kept the preselected "+LEAD_OPTIONS[l.chosen];
export const leadClicksPath="/admin/leads/clicks";
const css=`.heat{border-collapse:separate;border-spacing:4px}.heat th,.heat td{padding:.6rem .75rem;text-align:left}.heat small{display:block;font-weight:400}
.heat .cell{text-align:center;min-width:6.5rem;border-radius:8px;background:#f6f0e6;font-variant-numeric:tabular-nums}
.heat .h1{background:#cfe6d6}.heat .h2{background:#8fc5a3}.heat .h3{background:#31845b;color:#fff}
.heat .chosen{box-shadow:inset 0 0 0 2px #1f4d35;font-weight:700}`;
export function leadClicksHtml(leads,{source,activity}){
 const rows=leads.filter(l=>l.chosen),keys=["6","12","single"];
 const count=(l,k)=>l.clicks.filter(c=>c[0]===k).length;
 const head='<style>'+css+'</style><p><a href="/admin/leads">← Leads</a></p><h1>Booking clicks</h1><p>What each lead clicked on the booking page before continuing, over the last 30 days. Darker means more clicks. The outlined option is the one they continued with.</p>';
 if(!rows.length)return head+"<p>No clicks yet. They appear when someone submits the booking form.</p>";
 const total=(title,n)=>'<tr><th scope="row" colspan="2">'+title+'</th>'+keys.map(k=>'<td class="cell">'+n(k)+'</td>').join("")+'<td></td></tr>';
 return head+'<div class="table-scroll" tabindex="0" aria-label="Booking clicks by lead"><table class="heat"><thead><tr><th scope="col">Lead</th><th scope="col">Came from</th>'
  +keys.map(k=>'<th scope="col">'+LEAD_OPTIONS[k]+'</th>').join("")+'<th scope="col">Result</th></tr></thead><tbody>'
  +total("Leads who clicked it",k=>rows.filter(l=>count(l,k)).length)
  +total("Leads who continued with it",k=>rows.filter(l=>l.chosen===k).length)
  +rows.map(l=>'<tr><th scope="row">'+esc(l.name)+'<small>'+esc(activity(l))+'</small></th><td>'+esc(source(l))+'</td>'
   +keys.map(k=>{const n=count(l,k),on=l.chosen===k;return '<td class="cell'+(n?" h"+Math.min(n,3):"")+(on?" chosen":"")+'">'+n+(on?'<small>Continued</small>':"")+'</td>';}).join("")
   +'<td>'+esc(l.status)+'<small>'+esc(clickTrail(l))+'</small></td></tr>').join("")+'</tbody></table></div>';
}
