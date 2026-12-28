import {revenueActionsPath,revenueActionTypes} from "./admin-revenue-actions.mjs";
const endpoint="/admin/api/kanban-dashboard";
export const kanbanDashboardPath=endpoint;
export const kanbanDashboardMarkup=`<section data-kanban-dashboard aria-label="Booking and cash dashboard">
 <button type="button" class="kd-cash" data-kd-cash aria-haspopup="dialog" disabled><span>Cash this year</span><span class="kd-total"><strong data-kd-total>—</strong><span data-kd-goal></span></span></button>
 <progress class="kd-progress" aria-label="Annual cash goal progress" max="100" value="0" data-kd-progress></progress>
 <div class="kd-revenue-group"><button type="button" class="kd-revenue" data-kd-revenue aria-haspopup="dialog"><span>Revenue actions today</span><span class="kd-total"><strong data-revenue-total>—</strong><span>/ 100</span></span><small>+ Log action</small></button><button type="button" class="kd-history-link" data-kd-history aria-haspopup="dialog">View revenue funnel →</button></div>
 <button type="button" class="kd-fill" data-kd-open aria-haspopup="dialog"><span><strong data-kd-cta>Checking openings…</strong><small data-kd-fine>This week</small></span><span class="kd-arrow" aria-hidden="true">→</span></button>
</section>
<dialog class="kd-drawer" data-revenue-drawer aria-labelledby="kd-revenue-heading">
 <button type="button" class="kd-close" data-revenue-close aria-label="Close revenue actions">×</button>
 <p class="kd-eyebrow">Today · Pacific time</p>
 <h2 id="kd-revenue-heading">Revenue actions</h2>
 <p data-revenue-summary>Loading today’s total…</p>
 <form class="kd-revenue-form" data-revenue-form>
  <label>Action <select name="category">${Object.entries(revenueActionTypes).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join("")}</select></label>
  <label>Count <input name="quantity" type="number" inputmode="numeric" min="1" max="100" value="1" required></label>
  <button class="kd-slot" type="submit">Log action</button>
  <p role="status" data-revenue-status></p>
 </form>
 <details class="kd-booked"><summary>Today’s breakdown</summary><dl class="kd-metrics" data-revenue-breakdown></dl></details>
</dialog>
<dialog class="kd-drawer" data-history-drawer aria-labelledby="kd-history-heading">
 <button type="button" class="kd-close" data-history-close aria-label="Close revenue history">×</button>
 <p class="kd-eyebrow">Practice growth · Pacific time</p>
 <h2 id="kd-history-heading">Revenue funnel</h2>
 <label class="kd-history-period">Date range <select data-history-period><option value="today">Today</option><option value="7">Last 7 days</option><option value="30" selected>Last 30 days</option><option value="90">Last 90 days</option><option value="all">All time</option></select></label>
 <p role="status" class="kd-body-note" data-history-status>Choose a date range.</p>
 <div data-history-body hidden>
  <div class="kd-funnel" aria-label="Revenue funnel, relative period volumes">
   <div class="kd-funnel-step"><div class="kd-funnel-band kd-funnel-actions" data-history-band-0 aria-hidden="true"></div><div class="kd-funnel-label"><strong data-history-total>—</strong><span>Revenue actions</span><small data-history-action-mix>Recorded actions, not unique lead cards</small></div></div>
   <div class="kd-funnel-step"><div class="kd-funnel-band kd-funnel-people" data-history-band-1 aria-hidden="true"></div><div class="kd-funnel-label"><strong data-history-free>—</strong><span>Free 30-minute appointments booked</span><small data-history-ratio-1></small><small data-history-cancelled></small></div></div>
   <div class="kd-funnel-step"><div class="kd-funnel-band kd-funnel-bookings" data-history-band-2 aria-hidden="true"></div><div class="kd-funnel-label"><strong data-history-paid>—</strong><span>Paid appointments booked</span><small data-history-ratio-2></small></div></div>
   <div class="kd-funnel-step"><div class="kd-funnel-band kd-funnel-packages" data-history-band-3 aria-hidden="true"></div><div class="kd-funnel-label"><strong data-history-packages>—</strong><span>Packages sold</span><small data-history-ratio-3></small></div></div>
  </div>
  <div class="kd-funnel-cash"><strong data-history-cash>—</strong><span>Cash collected</span><small>Stripe · net of refunds</small><p class="kd-per-action" data-history-per-action hidden></p></div>
  <details class="kd-booked"><summary>Outreach breakdown</summary><dl class="kd-metrics" data-history-breakdown></dl><p class="kd-body-note" data-history-note></p></details>
  <p class="kd-body-note">The board shows current lead/client cards; this funnel shows dated activity and bookings, including bookings later canceled. One person can generate multiple actions or appointments. Percentages compare period volumes, not linked-client conversions. Cash uses a separate dollar scale.</p>
 </div>
</dialog>
<dialog class="kd-drawer" data-kd-drawer aria-labelledby="kd-drawer-heading"><p class="kd-eyebrow" data-kd-eyebrow></p><h2 id="kd-drawer-heading" data-kd-heading></h2><button type="button" class="kd-close" data-kd-close aria-label="Close dashboard drawer">×</button><div data-kd-body></div></dialog>
<dialog class="kd-drawer kd-client" data-kd-client aria-labelledby="kd-client-heading"><p class="kd-eyebrow"></p><h2 id="kd-client-heading">Client</h2><button type="button" class="kd-close" data-kd-client-close aria-label="Close client drawer">×</button><iframe title="Client conversation" allow="microphone 'self'"></iframe><p role="status" data-kd-client-status></p><button type="button" class="kd-slot" data-kd-client-next>Next contact →</button></dialog>`;

export const kanbanDashboardCss=`
[data-kanban-dashboard]{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;grid-template-areas:"cash revenue fill" "bar revenue fill";align-items:center;column-gap:clamp(16px,5vw,62px);row-gap:10px;width:100%;background:#fffefa;border:1px solid #e5e2da;border-radius:15px;padding:23px 28px;margin:0 0 24px;color:#1e1e20}
[data-kanban-dashboard] button,.kd-drawer button{font:inherit;cursor:pointer}
[data-kanban-dashboard] button:disabled,.kd-drawer button:disabled{cursor:default}
.kd-cash{grid-area:cash;background:transparent;border:0;text-align:left;padding:0;justify-self:start;color:#655f56;display:grid;gap:2px}
.kd-cash>span:first-child{font-size:13px}.kd-total{display:flex;gap:8px;align-items:baseline;flex-wrap:wrap;font-size:16px}.kd-total strong{font-size:32px;line-height:1.12;font-weight:600;color:#1e1e20;letter-spacing:-.035em}
.kd-total strong.kd-unavailable{font-size:17px;letter-spacing:0;line-height:1.5}.kd-progress{grid-area:bar;width:100%;height:4px;border:0;border-radius:999px;overflow:hidden;background:#edece5;appearance:none}
.kd-progress::-webkit-progress-bar{background:#edece5}.kd-progress::-webkit-progress-value{background:#ad8243;transition:width 650ms ease-out}.kd-progress::-moz-progress-bar{background:#ad8243;transition:width 650ms ease-out}.kd-progress:indeterminate{background:#edece5}
[data-kanban-dashboard] .kd-fill{grid-area:fill;min-height:48px;display:flex;align-items:center;justify-content:space-between;gap:20px;min-width:156px;background:#1e1e20;border:0;border-radius:11px;padding:13px 18px;color:#fffefa;text-align:left;transition:background 150ms,transform 150ms}
.kd-revenue-group{grid-area:revenue;min-width:0;border-left:1px solid #e5e2da;padding-left:clamp(10px,2vw,22px);display:grid;gap:5px;justify-self:start}
.kd-revenue{border:0;background:transparent;color:#655f56;padding:0;display:grid;gap:2px;text-align:left;justify-self:start}
[data-kanban-dashboard] .kd-history-link{background:transparent;color:#69452e;border:0;padding:3px 0;text-align:left;min-height:32px;font-size:13px;text-decoration:underline;text-underline-offset:3px}
.kd-history-period{display:grid;gap:4px;font-size:14px}.kd-history-period select{font:inherit;padding:10px;border:1px solid #ccc2b3;border-radius:8px;background:#fff}
.kd-funnel{display:grid;gap:4px;margin:14px 0 12px}
.kd-funnel-step{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,.95fr);align-items:stretch;gap:12px;min-height:84px;color:#362d24}
.kd-funnel-band{min-width:0;width:100%;height:100%;min-height:74px;clip-path:polygon(50% 0,50% 0,50% 100%,50% 100%);transition:clip-path .35s ease}
.kd-funnel-label{min-width:0;align-self:center;display:grid;gap:3px;padding:5px 0;line-height:1.24;overflow-wrap:anywhere}
.kd-funnel-label strong,.kd-funnel-cash strong{font-size:29px;line-height:1.12;font-weight:640;letter-spacing:-.035em;font-variant-numeric:tabular-nums}
.kd-funnel-label span,.kd-funnel-cash span{font-size:13px;font-weight:650}.kd-funnel-label small,.kd-funnel-cash small{font-size:11px;color:#655f56}
.kd-funnel-booking-split b{font-weight:750;color:#362d24}.kd-funnel-label small[data-history-ratio-1],.kd-funnel-label small[data-history-ratio-2],.kd-funnel-label small[data-history-ratio-3]{font-weight:650;color:#805f30}
.kd-funnel-actions{background:#ede6da}.kd-funnel-people{background:#e2d2bb}.kd-funnel-bookings{background:#d2b68f}.kd-funnel-packages{background:#b99563}
.kd-funnel-cash{display:grid;justify-items:center;gap:4px;padding:16px;background:#252423;color:#fffefa;border-radius:10px;margin:12px 0}.kd-funnel-cash small{color:#d6d1c8}.kd-per-action{margin:10px 0 0;padding:12px 0 0;border-top:1px solid #4a4642;width:100%;text-align:center;font-size:13px;font-weight:650;color:#f3d9a4}.kd-per-action[hidden]{display:none}.kd-per-action b{display:block;font-size:34px;line-height:1.1;font-weight:700;letter-spacing:-.035em;color:#ffd479;font-variant-numeric:tabular-nums}@media(prefers-reduced-motion:no-preference){.kd-per-action b{animation:kd-pop .5s cubic-bezier(.2,1.6,.4,1)}@keyframes kd-pop{from{transform:scale(.6);opacity:0}}}
.kd-funnel-rate{text-align:center;font-weight:600}
@media(max-width:380px){.kd-funnel-step{grid-template-columns:minmax(0,.85fr) minmax(0,1fr);gap:8px}.kd-funnel-label strong{font-size:25px}.kd-funnel-label span{font-size:12px}}
@media(prefers-reduced-motion:reduce){.kd-funnel-band{transition:none!important}}

.kd-revenue>span:first-child,.kd-revenue small{font-size:13px}.kd-revenue small{color:#69452e;font-weight:650}.kd-revenue [data-revenue-total].kd-unavailable{font-size:19px}
.kd-revenue-form{display:grid;gap:12px}.kd-revenue-form label{display:grid;gap:3px;font-size:14px}.kd-revenue-form select,.kd-revenue-form input{font:inherit;padding:9px;border:1px solid #ccc2b3;border-radius:8px;background:#fff}.kd-revenue-form p{margin:0}
.kd-fill:hover{background:#303032}.kd-fill:active,.kd-slot:active{transform:scale(.97)}.kd-fill strong,.kd-fill small{display:block}.kd-fill strong{font-size:15px;font-weight:650}.kd-fill small{font-size:12px;color:#d6d1c8}.kd-arrow{font-size:18px}
.kd-drawer{position:fixed;inset:0 0 0 auto;margin:0;width:min(430px,100vw);height:100dvh;max-width:100%;max-height:100dvh;padding:26px;border:1px solid #e5e2da;border-radius:15px 0 0 15px;background:#fffefa;color:#1e1e20;overflow:auto}
.kd-client iframe{width:100%;border:0;min-height:18rem;display:block}.kd-client [data-kd-client-next]{width:100%;margin-top:14px}.kd-drawer::backdrop{background:#1e1e2042}.kd-drawer[open]{animation:kd-enter 220ms ease-out}@keyframes kd-enter{from{transform:translateX(12%);opacity:.68}to{transform:none;opacity:1}}
.kd-eyebrow{font-size:11px;letter-spacing:1.6px;font-weight:650;color:#805f30;margin:10px 44px 8px 0;text-transform:uppercase}.kd-drawer h2{font:400 31px/1.12 Georgia,serif;margin:0 42px 16px 0}
.kd-drawer .kd-close{position:absolute;top:16px;right:18px;min-width:44px;min-height:44px;border:0;border-radius:9px;background:transparent;font-size:24px;color:#1e1e20;line-height:1}
.kd-week-nav{display:flex;align-items:center;justify-content:space-between;border:1px solid #e5e2da;border-radius:10px;padding:0 4px;gap:6px;text-align:center}.kd-week-nav strong{font-size:13px}
.kd-drawer .kd-week-nav button{background:none;border:0;min-width:44px;min-height:44px;color:#1e1e20;font-size:22px;border-radius:9px}
.kd-week-nav button:disabled{opacity:.38}.kd-drawer .kd-week-nav button:hover:not(:disabled),.kd-close:hover{background:#f3eee5}
.kd-body-note{font-size:14px;color:#655f56;margin:18px 0 10px}.kd-slots{padding:0;display:grid;gap:10px}
.kd-drawer .kd-slot{border:0;background:#f3eee5;color:#1e1e20;border-radius:10px;min-height:46px;font-size:13px;font-weight:600;text-align:center;padding:8px 12px;transition:background 150ms,transform 150ms}
.kd-drawer .kd-slot:hover:not(:disabled){background:#eae1d2}.kd-booked{margin-top:20px;border-top:1px solid #e5e2da;padding:14px 0}.kd-booked summary{cursor:pointer;font-size:14px}
.kd-booked ul{list-style:none;padding:0}.kd-booked li{padding:8px 0;border-bottom:1px solid #e5e2da}
.kd-booked a{color:#1e1e20;text-decoration:none}.kd-booked a:hover{text-decoration:underline}.kd-booked small{display:block;color:#655f56}
.kd-metrics{margin:0;padding:0}.kd-metrics div{display:flex;justify-content:space-between;gap:16px;border-bottom:1px solid #e5e2da;padding:12px 0}.kd-metrics dd{text-align:right;margin:0}.kd-selected-slot{display:flex;align-items:center;justify-content:space-between;gap:10px;background:#f3eee5;border-radius:9px;padding:4px 10px;font-size:13px}.kd-selected-slot button{background:none;border:0;min-height:44px;color:#1e1e20}
@media(max-width:560px){[data-kanban-dashboard]{grid-template-columns:minmax(0,1fr) minmax(0,1fr);grid-template-areas:"cash revenue" "bar revenue" "fill fill";padding:17px;row-gap:12px;column-gap:12px}.kd-drawer{padding:20px;border-radius:0}.kd-drawer .kd-close{top:10px;right:12px}}
@media(prefers-reduced-motion:reduce){[data-kanban-dashboard] *, .kd-drawer[open],.kd-drawer button{animation:none!important;transition:none!important}.kd-fill:active,.kd-slot:active{transform:none}}
`;

export function rankOutreachCandidates(records) {
 const excluded=new Set(["archived","closed","not_now","booked","paid","won","client","lost"]);
 const warm=new Set(["replied","engaged","conversation","checkout"]);
 const follow=new Set(["contacted","dmed","followed_up","commented"]);
 return records.filter(t=>t&&t.id&&(t.kind==="client"&&t.rebookingDue||!excluded.has(t.stage)&&t.kind!=="b2b"&&(
   ["Facebook","Instagram"].includes(t.type)? t.socialAvailable : Boolean(t.tools&&(t.email||t.phone))
 ))).map((t,i)=>({t,i,rank:t.kind==="client"?0:warm.has(t.stage)||t.warm?1:follow.has(t.stage)?2:3}))
 .sort((a,b)=>a.rank-b.rank||a.i-b.i).map(x=>x.t);
}

export function slotOutreachDraft(name, start) {
 const when=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",weekday:"long",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}).format(new Date(start));
 const first=String(name||"").trim().split(/\s+/)[0];
 const greeting=first&&!/@|^[+(]?\d|^(new|unnamed|general)$/i.test(first)?"Hey "+first+"!":"Hey!";
 return greeting+" I have an opening "+when+" for a 90-minute massage. Would you like me to save that spot for you?";
}

export const kanbanDashboardScript="\n;(()=>{\nconst endpoint="+JSON.stringify(endpoint)+";\nconst rankOutreachCandidates="+rankOutreachCandidates.toString()+";\nconst slotOutreachDraft="+slotOutreachDraft.toString()+";\n"+String.raw`
const root=document.querySelector("[data-kanban-dashboard]");
const drawer=document.querySelector("[data-kd-drawer]");
if(!root||!drawer)return;
const q=(k,scope=root)=>scope.querySelector("[data-kd-"+k+"]");
const cashButton=q("cash"), openButton=q("open"), close=q("close",drawer), body=q("body",drawer), heading=q("heading",drawer), eyebrow=q("eyebrow",drawer);
const fmt=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0});
const dayFmt=new Intl.DateTimeFormat("en-US",{weekday:"short",month:"short",day:"numeric",timeZone:"America/Los_Angeles"});
const timeFmt=new Intl.DateTimeFormat("en-US",{hour:"numeric",minute:"2-digit",timeZone:"America/Los_Angeles"});
const weekFmt=new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric",timeZone:"UTC"});
const describe=iso=>dayFmt.format(new Date(iso))+" · "+timeFmt.format(new Date(iso));
const noMotion=()=>Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches);
const visibleDrafts=()=>Boolean(document.querySelector("dialog[open]"));
const el=(tag,value,cls)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=value;if(cls)e.className=cls;return e;};
const button=(label,click,cls)=>{const e=el("button",label,cls);e.type="button";e.addEventListener("click",click);return e;};
const amount=cents=>fmt.format(cents/100);
let opener=null,mode="",cash=null,offset=0,ctaOffset=0,op=0,totalFrame=0,closeFromOutreach=false,active=null,summaryVersion=0,clientObserver=null;
const query=async (o=0,part="all",refresh=false)=>{
 const p=new URLSearchParams({offset:String(o),part});
 if(refresh)p.set("refresh","1");
 try{const r=await fetch(endpoint+"?"+p,{cache:"no-store",signal:AbortSignal.timeout(12000)});return r.ok?await r.json():null;}catch{return null;}
};
function updateCash(value){
 const node=q("total"),progress=q("progress"),old=cash;
 cash=value?.status==="ready"&&Number.isSafeInteger(value.cashCents)&&Number.isSafeInteger(value.goalCents)&&value.goalCents>0?value:null;
 if(totalFrame)cancelAnimationFrame(totalFrame);
 cashButton.disabled=!cash;node.classList.toggle("kd-unavailable",!cash);
 if(!cash){node.textContent="Unavailable";q("goal").textContent="";progress.value=0;progress.setAttribute("aria-label","Annual cash progress unavailable");return;}
 q("goal").textContent="/ "+amount(cash.goalCents);progress.value=Math.min(100,Math.max(0,cash.cashCents/cash.goalCents*100));
 progress.setAttribute("aria-label","Annual cash goal progress");
 if(!old||old.year!==cash.year||old.cashCents===cash.cashCents||noMotion()){node.textContent=amount(cash.cashCents);return;}
 const start=performance.now(),finish=cash.cashCents;
 const tick=now=>{const n=Math.min(1,(now-start)/760);node.textContent=amount(old.cashCents+(finish-old.cashCents)*(1-Math.pow(1-n,3)));if(n<1)totalFrame=requestAnimationFrame(tick);};
 totalFrame=requestAnimationFrame(tick);
}
function setCta(w,o){
 const n=w?.status==="ready"&&Array.isArray(w.openings)?w.openings.length:null;
 ctaOffset=o;
 q("fine").textContent=o===0?"This week":"Next week";
 q("cta").textContent=n===null?"Openings unavailable":n>0?"Fill "+n+(n===1?" opening":" openings"):w.fullyBooked?"Fully booked ✓":"No openings";
}
async function updateSummary(){
 const v=++summaryVersion;
 void query(0,"cash").then(response=>{if(v===summaryVersion)updateCash(response?.cash);});
 const current=(await query(0,"week"))?.week;if(v!==summaryVersion)return;setCta(current,0);
 if(current?.status==="ready"&&!current.openings.length){
  const next=query(1,"week");
  if(current.fullyBooked&&!noMotion())await new Promise(resolve=>setTimeout(resolve,1050));
  const n=(await next)?.week;
  if(v===summaryVersion&&n?.status==="ready"&&n.openings.length)setCta(n,1);
 }
}
function show(modeName,trigger){
 mode=modeName;opener=trigger;
 if(!drawer.open){drawer.showModal();close.focus({preventScroll:true});}
}
close.addEventListener("click",()=>drawer.close());
drawer.addEventListener("close",()=>{if(!drawer.open){mode="";op++;if(!closeFromOutreach)opener?.focus({preventScroll:true});closeFromOutreach=false;}});
function finance(){
 if(!cash)return;
 show("cash",cashButton);eyebrow.textContent="Cash collected";heading.textContent=String(cash.year);
 const values=[["Cash this year",amount(cash.cashCents)],["Annual goal",amount(cash.goalCents)],["Goal complete",Math.max(0,Math.round(cash.cashCents/cash.goalCents*100))+"%"],["Remaining",amount(Math.max(0,cash.remainingCents??cash.goalCents-cash.cashCents))]];
 if(Number.isSafeInteger(cash.paceCents)){const diff=cash.paceCents;values.push([diff>=0?"Ahead of pace":"Behind pace",amount(Math.abs(diff))]);}
 values.push(["Gift cards",Number.isSafeInteger(cash.giftCents)?amount(cash.giftCents):"Unavailable"]);
 const dl=el("dl",undefined,"kd-metrics");
 for(const [label,value] of values){const row=el("div");row.append(el("dt",label),el("dd",value));dl.append(row);}
 body.replaceChildren(dl);
}
cashButton.addEventListener("click",finance);
function applyWeek(w,focusDirection=0){
 if(w?.status!=="ready"){
  body.replaceChildren(el("p","Availability is unavailable right now.","kd-body-note"),button("Try again",()=>goWeek(offset,focusDirection),"kd-slot"));
  return;
 }
 heading.textContent="Week of "+weekFmt.format(new Date(w.startDate+"T12:00:00Z"));
 const nav=el("div",undefined,"kd-week-nav");
 const prev=button("‹",()=>goWeek(offset-1,-1));prev.setAttribute("aria-label","Previous week");prev.disabled=offset<=-12;
 const next=button("›",()=>goWeek(offset+1,1));next.setAttribute("aria-label","Next week");next.disabled=offset>=12;
 nav.append(prev,el("strong",w.bookedCount+" of "+w.capacity+" booked"),next);
 const openings=w.openings||[];
 const intro=el("p",openings.length?"Choose an opening to start outreach.":"No bookable openings for this week.","kd-body-note");
 const slots=el("div",undefined,"kd-slots");
 for(const s of openings)slots.append(button(describe(s.start)+" →",e=>startSlot(s.start,e.currentTarget),"kd-slot"));
 body.replaceChildren(nav,intro,slots);
 if(focusDirection)(focusDirection>0?next:prev).focus({preventScroll:true});
 if(w.booked?.length){
  const details=el("details",undefined,"kd-booked"), list=el("ul");
  for(const b of w.booked){
   const li=el("li"), link=el("a", b.name||"Client");
   if(/^\/admin\/clients\/[A-Za-z0-9_-]+\?tab=appointments$/.test(b.href||"")){link.href=b.href;li.append(link);}else li.append(el("span",b.name||"Client"));
   li.append(el("small",describe(b.start)));list.append(li);
  }
  details.append(el("summary","Booked appointments"),list);body.append(details);
 }
}
async function goWeek(o,focusDirection=0){
 if(o<-12||o>12)return;
 offset=o;const version=++op;
 eyebrow.textContent="Appointment availability";heading.textContent="Weekly openings";
 const loading=el("p","Checking availability…","kd-body-note");loading.setAttribute("role","status");body.replaceChildren(loading);
 const data=await query(o,"week");
 if(version===op&&drawer.open&&mode==="week")applyWeek(data?.week,focusDirection);
}
openButton.addEventListener("click",()=>{show("week",openButton);goWeek(ctaOffset);});
function cardsForSlot(){
 const cards=[...document.querySelectorAll("[data-crm-lead-board] [data-task]")];
 return cards.filter(card=>!card.hidden&&!card.closest("[hidden]")).flatMap(card=>{
  try{const t=JSON.parse(card.dataset.task),trigger=card.querySelector("[data-kanban-toggle]");
   if(!trigger)return [];
   const socialAvailable=Boolean(t.type==="Facebook"&&t.profiles?.facebook||t.type==="Instagram"&&t.profiles?.instagram);
   return [{...t,card,trigger,socialAvailable}];
  }catch{return [];}
 });
}
function candidates(extra){
 const seen=new Set(), ranked=rankOutreachCandidates([...(extra||[]),...cardsForSlot()]);
 return ranked.filter(t=>{
  const ids=[t.kind+":"+(t.socialId||t.id),t.email?"email:"+t.email.toLowerCase():""].filter(Boolean);
  if(ids.some(k=>seen.has(k)))return false;ids.forEach(k=>seen.add(k));return true;
 });
}
function showSlotState(container,t){
 if(!active)return;
 const row=el("div",undefined,"kd-selected-slot");
 const txt=el("span",describe(active.start));row.append(txt,button("Clear opening",()=>{
  active=null;const msg=el("p","Opening cleared. Reopen the lead for its usual draft.","kd-body-note");msg.setAttribute("role","status");row.replaceWith(msg);
 }));
 if(!["Instagram","Facebook"].includes(t.type)){
  const status=el("p",undefined,"kd-body-note");status.setAttribute("role","status");
  const next=button("Next contact →",async()=>{next.disabled=true;try{
   if(!await advanceSlot(()=>{const open=document.querySelector(".kanban-details-dialog[open]");open?.querySelector(".task-bar button[aria-label='Close lead drawer']")?.click();return !open?.open;}))status.textContent="No next contact or opening is no longer available.";
  }finally{next.disabled=false;}});
  row.append(next);container.append(status);
 }
 container.append(row);
}
function openCandidate(t){
 if(!active)return;
 active.id=t.kind+":"+String(t.id);active.model=t;
 const text=slotOutreachDraft(t.name,active.start);
 if(t.kind==="client"){
  const dialog=document.querySelector("[data-kd-client]");
  if(!dialog)return;
  const frame=dialog.querySelector("iframe");
  if(dialog.open)dialog.close();
  const u=new URL("/admin/contact",location.origin);u.search=new URLSearchParams({kind:"client",id:t.id,tab:"email",layout:"full",panel:"dialer"});
  dialog.querySelector("h2").textContent=t.name||"Client";dialog.querySelector(".kd-eyebrow").textContent=describe(active.start);
  const draftByForm=new Map(), seenForms=new Set();
  frame.onload=()=>{
    let d;try{d=frame.contentDocument;}catch{return;}
    const root=d?.getElementById("admin-content"),form=d?.querySelector("#contact-email,#contact-sms");
    clientObserver?.disconnect();
    if(root&&typeof ResizeObserver!=="undefined"){
     const measure=()=>{const height=Math.ceil(root.getBoundingClientRect().height)+2;if(height>0)frame.style.height=height+"px";};
     clientObserver=new ResizeObserver(measure);clientObserver.observe(root);measure();
    }
    if(form?.elements.body){
     const saved=draftByForm.get(form.id);
     if(saved){
      form.elements.body.value=saved.body;
      if(form.elements.subject)form.elements.subject.value=saved.subject;
     }else if(!seenForms.has(form.id)){
      form.elements.body.value=text.slice(0,form.elements.body.maxLength>0?form.elements.body.maxLength:5000);
      if(form.elements.subject)form.elements.subject.value="A massage opening";
     }
     seenForms.add(form.id);
    }
    d?.querySelector(".contact-tabs")?.addEventListener("click",e=>{
     const a=e.target.closest?.("a[href]");if(!a||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
     e.preventDefault();if(a.getAttribute("aria-current")==="page")return;
     if(d?.getElementById("contact-send")?.disabled||d?.querySelector("[data-contact-sending]")||d?.getElementById("dial-end")?.matches(":enabled"))return;
     const next=new URL(a.href);if(next.origin!==location.origin||next.pathname!=="/admin/contact"||next.searchParams.get("id")!==t.id)return;
     if(form?.elements.body)draftByForm.set(form.id,{body:form.elements.body.value,subject:form.elements.subject?.value||""});
     next.searchParams.set("panel","dialer");next.searchParams.set("layout","full");frame.src=next.href;
    });
    d?.addEventListener("keydown",e=>{if(e.key==="Escape"&&!d.querySelector("dialog[open]")){e.preventDefault();dialog.dispatchEvent(new Event("cancel",{cancelable:true}));}});
  };
  frame.src=u.href;dialog.showModal();dialog.querySelector(".kd-close").focus({preventScroll:true});return;
 }
 t.trigger.click();
}
async function startSlot(start,trigger){
 const ver=++op;trigger.disabled=true;trigger.textContent="Checking opening…";
 const checked=await query(offset,"slot",true);
 if(ver!==op||mode!=="week"||!drawer.open)return;
 if(!checked?.week?.openings?.some(s=>s.start===start)){
  applyWeek(checked?.week);const status=el("p","That time couldn’t be verified. Choose another opening.","kd-body-note");
  status.setAttribute("role","status");body.prepend(status);return;
 }
 const queue=candidates(checked.rebooking);
 // Existing social receipt prevents accidental repeat outreach for the same
 // opening after dismiss/reopen. Never open an unverified completed item.
 while(queue.length&&queue[0].socialAvailable){
  const t=queue[0],params=new URLSearchParams({kind:t.kind,id:String(t.socialId||t.id)});
  let fields;try{const r=await fetch("/admin/api/lead-log?"+params,{cache:"no-store",signal:AbortSignal.timeout(6500)});if(r.ok)fields=await r.json();}catch{}
  if(ver!==op||!drawer.open)return;
  if(fields&&!fields.completedTasks?.includes("slot-"+new Date(start).getTime()))break;
  queue.shift();
 }
 if(!queue.length){trigger.disabled=false;trigger.textContent=describe(start)+" →";const status=el("p","No outreach-ready contacts in this view.","kd-body-note");status.setAttribute("role","status");body.prepend(status);return;}
 active={start,offset,queue,index:0,id:"",model:null};
 closeFromOutreach=true;drawer.close();openCandidate(queue[0]);
}
const rebookingDialog=document.querySelector("[data-kd-client]");
if(rebookingDialog){
 const iframe=rebookingDialog.querySelector("iframe");
 const dismiss=()=>{const d=iframe.contentDocument;if(d?.getElementById("contact-send")?.disabled||d?.querySelector("[data-contact-sending]")||d?.getElementById("dial-end")?.matches(":enabled"))return;rebookingDialog.close();};
 rebookingDialog.querySelector("[data-kd-client-close]").addEventListener("click",dismiss);
 rebookingDialog.addEventListener("cancel",e=>{e.preventDefault();dismiss();});
 rebookingDialog.addEventListener("close",()=>{if(!rebookingDialog.open){clientObserver?.disconnect();clientObserver=null;iframe.removeAttribute("src");openButton.focus({preventScroll:true});}});
 const next=rebookingDialog.querySelector("[data-kd-client-next]");
 if(next)next.addEventListener("click",async()=>{const status=rebookingDialog.querySelector("[data-kd-client-status]");next.disabled=true;try{if(!await advanceSlot(()=>{dismiss();return !rebookingDialog.open;}))status.textContent="No next contact or opening is no longer available.";}finally{next.disabled=false;}});
}
async function advanceSlot(beforeOpen){
 if(!active)return false;
 const current=active,check=await query(current.offset,"week",true);
 if(active!==current||!check?.week?.openings?.some(s=>s.start===current.start))return false;
 const pick=current.queue[current.index+1];
 if(!pick)return false;
 if(beforeOpen&&!beforeOpen())return false;
 current.index++;setTimeout(()=>{if(active===current)openCandidate(pick);},0);return true;
}
window.crmSlotOutreach={
 draft(t){return active?.id===t.kind+":"+String(t.id)?slotOutreachDraft(t.name,active.start):"";},
 task(t){return active?.id===t.kind+":"+String(t.id)?"slot-"+new Date(active.start).getTime():"";},
 openCandidate,
 selected(t,container){if(active?.id===t.kind+":"+String(t.id))showSlotState(container,t);},
 queue(t){return active?.id===t.kind+":"+String(t.id)?active.queue.slice(active.index+1):null;},
 async prepareNext(t,candidate){
  if(active?.id!==t.kind+":"+String(t.id))return false;
  const current=active,check=await query(current.offset,"week",true);
  if(active!==current||!check?.week?.openings?.some(s=>s.start===current.start))return false;
  const i=active.queue.indexOf(candidate);if(i<0)return false;
  active.index=i;active.id=candidate.kind+":"+String(candidate.id);active.model=candidate;return true;
 },
};
updateSummary();
let last=Date.now();
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&Date.now()-last>30000){last=Date.now();updateSummary();}});
window.addEventListener("focus",()=>{if(Date.now()-last>30000){last=Date.now();updateSummary();}});
window.setInterval(()=>{if(!document.hidden&&!visibleDrafts()&&Date.now()-last>45000){last=Date.now();updateSummary();}},45000);
})();
`;

export const revenueActionsScript=String.raw`
;(()=>{
 const trigger=document.querySelector("[data-kd-revenue]"),drawer=document.querySelector("[data-revenue-drawer]");
 const historyTrigger=document.querySelector("[data-kd-history]"),historyDrawer=document.querySelector("[data-history-drawer]");
 if(!trigger||!drawer)return;
 const endpoint=${JSON.stringify(revenueActionsPath)},labels=${JSON.stringify(revenueActionTypes)},form=drawer.querySelector("[data-revenue-form]"),out=trigger.querySelector("[data-revenue-total]");
 const summary=drawer.querySelector("[data-revenue-summary]"),status=drawer.querySelector("[data-revenue-status]"),details=drawer.querySelector("[data-revenue-breakdown]");
 const close=drawer.querySelector("[data-revenue-close]");
 let version=0,pending=false,draft=null;
 function show(report){
  const ready=Number.isSafeInteger(report?.total)&&report.total>=0;
  out.classList.toggle("kd-unavailable",!ready);
  out.textContent=ready?String(report.total):"—";
  summary.textContent=ready?report.total+" of "+report.goal+" today"+(report.total>=report.goal?" · Goal reached":""):"Today’s total is unavailable.";
  const rows=[];
  for(const [key,label] of Object.entries(labels)){
   const row=document.createElement("div"),term=document.createElement("dt"),value=document.createElement("dd");
   term.textContent=label;value.textContent=ready?String(report.breakdown[key]||0):"—";row.append(term,value);rows.push(row);
  }
  details.replaceChildren(...rows);
 }
 async function refresh(){
  if(pending)return;
  const v=++version;
  try{
   const r=await fetch(endpoint,{cache:"no-store",signal:AbortSignal.timeout(8000)});
   const report=r.ok?await r.json():null;if(v===version)show(report);
  }catch{if(v===version)show(null);}
 }
 trigger.addEventListener("click",()=>{drawer.showModal();form.elements.category.focus({preventScroll:true});void refresh();});
 close.addEventListener("click",()=>{if(!pending)drawer.close();});
 drawer.addEventListener("cancel",e=>{if(pending)e.preventDefault();});
 drawer.addEventListener("close",()=>trigger.focus({preventScroll:true}));
 form.addEventListener("submit",async e=>{
  e.preventDefault();if(pending)return;
  const {category,quantity}=form.elements,button=form.querySelector("button[type=submit]");
  const key=category.value+":"+quantity.value;
  if(draft?.key!==key)draft={key,id:crypto.randomUUID()};
  const request=new URLSearchParams({id:draft.id,category:category.value,quantity:quantity.value});
  pending=true;++version;button.disabled=category.disabled=quantity.disabled=close.disabled=true;
  status.textContent="Saving…";
  try{
   const r=await fetch(endpoint,{method:"POST",body:request,signal:AbortSignal.timeout(10000)});
   const report=await r.json();
   if(!r.ok)throw Error(report.error||"Couldn’t log that action.");
   show(report);
   status.textContent=request.get("quantity")==="1"?"Action logged.":request.get("quantity")+" actions logged.";
   draft=null;quantity.value="1";
  }catch{status.textContent="Couldn’t confirm the save. Retry with the same values.";}
  finally{pending=false;button.disabled=category.disabled=quantity.disabled=close.disabled=false;button.focus({preventScroll:true});}
 });
 if(historyTrigger&&historyDrawer){
  const h=k=>historyDrawer.querySelector("[data-history-"+k+"]");
  let historyVersion=0;
  const loadHistory=async()=>{
   const v=++historyVersion;h("status").textContent="Loading history…";h("body").hidden=true;
   try{
    const r=await fetch(endpoint+"?history="+encodeURIComponent(h("period").value),{cache:"no-store",signal:AbortSignal.timeout(10000)});
    if(!r.ok)throw Error();const report=await r.json();if(v!==historyVersion||!historyDrawer.open)return;
    if(!Number.isSafeInteger(report.total))throw Error();
    const n=x=>Number.isSafeInteger(x)?x.toLocaleString("en-US"):"Unavailable";
    h("status").textContent=(report.from?report.from+" – ":"Through ")+report.through;
    h("total").textContent=n(report.total);const stage=report.breakdown?.stage||0,other=report.breakdown?.other||0;h("action-mix").textContent=n(report.total-stage-other)+" outreach · "+n(stage)+" stage moves"+(other?" · "+n(other)+" other":"");h("free").textContent=n(report.freeBookings);
    h("packages").textContent=n(report.packagesSold);
    h("paid").textContent=n(report.verifiedPaidBookings);
    h("cancelled").textContent=report.freeCanceled>0?n(report.freeCanceled)+" later canceled":"";
    h("cash").textContent=Number.isSafeInteger(report.cashCents)?new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",minimumFractionDigits:0,maximumFractionDigits:2}).format(report.cashCents/100):"Unavailable";
    // All-time cash includes sales from before actions were logged, so a per-action figure would be inflated.
    const per=h("per-action"),earned=report.from&&report.total>0&&Number.isSafeInteger(report.cashCents)&&report.cashCents>0;
    per.hidden=!earned;
    if(earned){const value=document.createElement("b");value.textContent=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(report.cashCents/100/report.total);per.replaceChildren(value,"earned per revenue action");}
    const counts=[report.total,report.freeBookings,report.verifiedPaidBookings,report.packagesSold];
    const valid=x=>Number.isSafeInteger(x)&&x>=0;
    const max=Math.max(1,...counts.filter(valid));
    const half=x=>valid(x)?50*x/max:0;
    const ratioNames=["","of revenue actions","of free appointments","of paid appointments"];
    for(let i=0;i<counts.length;i++){
     const current=counts[i],next=counts[i+1],top=half(current),bottom=valid(next)&&valid(current)?half(next):top;
     const band=h("band-"+i);
     band.style.clipPath="polygon("+(50-top)+"% 0,"+(50+top)+"% 0,"+(50+bottom)+"% 100%,"+(50-bottom)+"% 100%)";
     if(i)h("ratio-"+i).textContent=valid(current)&&valid(counts[i-1])&&counts[i-1]>0?(100*current/counts[i-1]).toFixed(1)+"% "+ratioNames[i]:"Ratio unavailable";
    }
    h("note").textContent=[report.packageVisitBookings>0?n(report.packageVisitBookings)+" package-credit visits":null,report.otherBookings>0?n(report.otherBookings)+" other/unpaid visits":null].filter(Boolean).join(" · ")+(report.packageVisitBookings>0||report.otherBookings>0?". Not included in the free or paid stages.":"")+(report.appointmentsCanceled>0?" "+n(report.appointmentsCanceled)+" bookings later canceled.":"");
    const rows=[];
    for(const [key,label] of Object.entries(labels)){
     const row=document.createElement("div"),term=document.createElement("dt"),value=document.createElement("dd");
     term.textContent=label;value.textContent=n(report.breakdown?.[key]);row.append(term,value);rows.push(row);
    }
    h("breakdown").replaceChildren(...rows);h("body").hidden=false;
   }catch{if(v===historyVersion)h("status").textContent="History unavailable. Change the date range to retry.";}
  };
  historyTrigger.addEventListener("click",()=>{historyDrawer.showModal();h("period").focus({preventScroll:true});void loadHistory();});
  h("close").addEventListener("click",()=>historyDrawer.close());
  historyDrawer.addEventListener("close",()=>{historyVersion++;historyTrigger.focus({preventScroll:true});});
  h("period").addEventListener("change",loadHistory);
 }
 void refresh();
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)void refresh();});
 window.addEventListener("focus",()=>void refresh());
 window.addEventListener("crm-revenue-action",()=>void refresh());
 window.setInterval(()=>{if(!document.hidden)void refresh();},12000);
})();
`;

