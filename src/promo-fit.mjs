// Short qualifying answers given before a free 30-minute promo visit can be booked.
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
export const promoQuestions=Object.freeze({
 want:["What do you want most from your visit?",{recurring:"Ease something that keeps coming back",move:"Move or train better",unwind:"Unwind and de-stress",curious:"Just curious"}],
 timing:["If it helps, when would you want to keep going?",{now:"Right away",soon:"In the next month or two",unsure:"Not sure yet"}],
 rhythm:["If it helps, how often could you realistically come?",{often:"Every week or two",monthly:"About once a month",sometimes:"Now and then",free:"Just the free visit"}],
});
const retiredBudget=["After this, 90-minute sessions are $200–$250 each. Does that work for you?",{yes:"Yes",spread:"Yes, if I can spread out payments",no:"Not right now"}];
export function parsePromoFit(input){
 if(!input||typeof input!=="object"||input.attend!==true)return null;
 const out={};
 for(const [key,[,options]] of Object.entries(promoQuestions)){
  if(typeof input[key]!=="string"||!Object.hasOwn(options,input[key]))return null;
  out[key]=input[key];
 }
 return out;
}
// "Low fit" can't book the free visit; paid intros stay open to everyone.
// flow.js mirrors these answers so the page can say so before asking for details.
export const promoFitDeclined=a=>a.rhythm==="free"||a.want==="curious"||(a.timing==="unsure"&&a.rhythm==="sometimes");
export function promoFitLevel(a){
 if(promoFitDeclined(a)||a.budget==="no")return "Low fit";
 return a.timing!=="unsure"&&["often","monthly"].includes(a.rhythm)?"Strong fit":"Possible fit";
}
export async function savePromoFit(db,visitId,answers){
 await db.prepare(`CREATE TABLE IF NOT EXISTS practice_promo_fit(visit_id TEXT PRIMARY KEY NOT NULL,answers TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`).bind().run();
 await db.prepare("INSERT INTO practice_promo_fit(visit_id,answers) VALUES(?,?) ON CONFLICT(visit_id) DO UPDATE SET answers=excluded.answers").bind(visitId,JSON.stringify(answers)).run();
}
// Keyed by client. Pages must still load before the first answers are saved.
export async function readPromoFits(db,clientId=null){
 const fits=new Map();
 try{
  const query=db.prepare(`SELECT v.client_id,f.answers FROM practice_promo_fit f JOIN practice_manual_visits v ON v.id=f.visit_id
   ${clientId?"WHERE v.client_id=?":""} ORDER BY f.created_at DESC LIMIT 1000`);
  const {results=[]}=await (clientId?query.bind(clientId):query.bind()).all();
  for(const r of results){
   let a=null;try{const saved=JSON.parse(r.answers);a=parsePromoFit({...saved,attend:true});if(a&&Object.hasOwn(retiredBudget[1],saved.budget))a.budget=saved.budget;}catch{}
   if(a&&!fits.has(r.client_id))fits.set(r.client_id,a);
  }
 }catch{}
 return fits;
}
export const promoFitHtml=a=>a?'<p><strong>'+promoFitLevel(a)+'</strong></p><dl class="intake-list">'+Object.entries({...promoQuestions,...(Object.hasOwn(retiredBudget[1],a.budget)?{budget:retiredBudget}:{})}).map(([k,[q,options]])=>'<dt>'+esc(q)+'</dt><dd>'+esc(options[a[k]])+'</dd>').join("")+'</dl><p class="muted">Answered before booking the free 30-minute visit. Only you see the fit level.</p>':"";
