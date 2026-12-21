import {readV3} from "./intake-questions.mjs";
import {MASSAGE_CATALOG} from "./massage-catalog.mjs";

// Map each intake form version's answers to the deck's fields.
const fieldsByVersion={
 1:{priority:0,impact:1,outcome:3,why:4},
 2:{priority:0,impact:2,outcome:4,why:5},
};
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const clip=(s,n)=>{s=String(s||"").replace(/\s+/g," ").trim();return s.length>n?s.slice(0,n).replace(/\s+\S*$/,"")+"…":s;};
// Fix names typed in all caps or all lowercase. Mixed case (McKenna) and two-letter initials (TJ) stay as typed.
const nameCase=s=>(s===s.toUpperCase()&&s.length>2)||s===s.toLowerCase()?s.toLowerCase().replace(/(^|[-'’])\p{L}/gu,x=>x.toUpperCase()):s;
const money=c=>"$"+(c/100).toLocaleString("en-US",{maximumFractionDigits:0});

export const planOfCareHeaders={
 "Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow",
 "Content-Security-Policy":"default-src 'none'; img-src 'self'; font-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
};
export function planOfCareFields(row){
 const first=nameCase(clip(String(row?.name||"").trim().split(/\s+/)[0],40))||"Your";
 if(row?.version===3){
  const a=readV3(row.answers);if(!a)return null;
  const [pattern,impact,outcome,why]=a.goals.map(g=>clip(g,200));
  const issues=a.issues.filter(x=>x.area).map(x=>({area:clip(x.area,90),score:x.score}));
  return {first,priority:issues[0]?.area||"",issues,pattern,impact,outcome,why};
 }
 const map=fieldsByVersion[row?.version];
 let answers=[];try{answers=JSON.parse(row?.answers||"[]");}catch{}
 if(!map||!Array.isArray(answers))return null;
 const pick=(k,n)=>clip(answers[map[k]],n);
 return {
  first,issues:[],pattern:"",
  priority:pick("priority",90),impact:pick("impact",220),outcome:pick("outcome",200),why:pick("why",200),
 };
}

const promise="If after a few visits it feels like a complete waste of your time, or you haven’t felt any benefit, I’ll refund the total. No questions asked.";
// Ties each package to the phases on the earlier slides.
const covers={6:"Listen + Lengthen",12:"All three phases"};
function priceSlide(key,title,eyebrow,closing){
 const svc=MASSAGE_CATALOG.services[key];
 const single=svc.offers.find(o=>o.sessions===1);
 const packs=svc.offers.filter(o=>o.sessions>1);
 const best=packs[0];
 const cols=[single,...packs].map(o=>{
  const rec=o===best,full=single.upfrontCents*o.sessions,save=full-o.upfrontCents;
  const sub=o.sessions===1?"One visit":["<b>"+money(o.upfrontCents/o.sessions)+" a visit</b>",save>0?"Save "+money(save)+" when you pay upfront":"",o.installments?"or "+o.installments.count+" monthly payments of "+money(o.installments.amountCents)+"<br>("+money(o.installments.totalCents)+" total)":""].filter(Boolean).join("<br>");
  return `<div class="price${rec?" rec":""}"><p class="tiny">${rec?"Recommended":o.sessions===1?"Single":o.sessions+" sessions"}</p>${rec?`<p class="pack">${o.sessions} sessions</p>`:""}${covers[o.sessions]?`<p class="covers">${covers[o.sessions]}</p>`:""}<p class="amount">${money(o.upfrontCents)}</p><p class="sub">${sub}</p></div>`;
 }).join("");
 return `<section class="slide ivory center"><p class="eyebrow rust">${eyebrow}</p><h2>${title}</h2><div class="prices n${packs.length+1}">${cols}</div><div class="promise"><p class="tiny">My promise</p><p>${promise}</p></div>${closing?`<p class="ask">${closing}</p>`:""}</section>`;
}

export function renderPlanOfCare(row,{back="/admin/clients",promo=null}={}){
 const f=planOfCareFields(row);
 if(!f)return null;
 const name=esc(f.first)+"’s";
 // Promo guests hear their own booking answers back. Budget and fit level stay off the slides.
 const wanted={recurring:"ease something that keeps coming back",move:"move or train better",unwind:"unwind and de-stress"}[promo?.want];
 const rhythm={often:"a visit every week or two",monthly:"a visit about once a month"}[promo?.rhythm];
 const quote=(t,fallback)=>t?`<blockquote>“${esc(t)}”</blockquote>`:`<p class="lead">${fallback}</p>`;
 const goal=f.outcome||"So you can be the best version of yourself, body and mind.";
 const slides=[
`<section class="slide photo" style="background-image:url(/images/plan-of-care/cover.webp)"><p class="eyebrow sand">Mason Palmer · Functional Massage</p><h1>${name}<br><em>Plan of Care</em></h1><span class="rule"></span></section>`,
`<section class="slide split ivory rev"><div class="copy"><p class="eyebrow rust">The method</p><h2 class="stack">Listen.<br>Lengthen.<br><em>Strengthen &amp; maintain.</em></h2><p class="lead">A functional approach to massage and movement.</p></div><div class="img" style="background-image:url(/images/plan-of-care/method.webp)"></div></section>`,
`<section class="slide dark center"><p class="eyebrow sand">How your care works</p><h2>The path to your best self.</h2>
<div class="path"><div class="track"><span class="done"></span></div>
<div class="node" style="left:12.5%"><b>1</b><h3>Listen</h3><p>Decrease pain</p></div>
<div class="node" style="left:45%"><b>2</b><h3>Lengthen</h3><p>Fix the root issue</p></div>
<div class="node open" style="left:87.5%"><b>3</b><h3>Strengthen &amp; maintain</h3><p>Stay out of pain</p></div>
<div class="threshold"><span>Threshold</span><em>Most people stop here.</em></div>
<p class="end l">Symptoms</p><p class="end r">Your best self</p></div></section>`,
`<section class="slide split ivory rev"><div class="copy"><p class="num">01</p><h2>Listen</h2><p class="eyebrow rust" style="margin-top:2em;margin-bottom:.6em">Your top priority</p><p class="big">${f.priority?esc(f.priority):"We’ll find it together."}</p>${f.issues[0]?.score?`<p class="score"><b>${f.issues[0].score}</b>/10 average discomfort this past week</p>`:""}${f.issues.length>1?`<p class="also">Also: ${f.issues.slice(1).map(x=>esc(x.area)+(x.score?" "+x.score+"/10":"")).join(" · ")}</p>`:""}${wanted?`<p class="also">You said you want to ${wanted}.</p>`:""}${f.pattern?`<p class="also">“${esc(clip(f.pattern,140))}”</p>`:""}<p class="ask">Did I get that right?</p><p class="pill">1–2 sessions · weekly</p></div><div class="img" style="background-image:url(/images/plan-of-care/listen.webp)"></div></section>`,
`<section class="slide photo" style="background-image:url(/images/plan-of-care/lengthen.webp)"><p class="num">02</p><h2>Lengthen</h2>${quote(f.impact,"Targeted bodywork and stretching on the root issue, not just the symptom.")}<p class="ask sand">${f.impact?"Would it help to have this feel easier in 90 days?":"Does that sound useful to you?"}</p><p class="pill sand">3–5 sessions · weekly or biweekly</p></section>`,
`<section class="slide split ivory"><div class="img" style="background-image:url(/images/plan-of-care/strengthen.webp)"></div><div class="copy"><p class="num">03</p><h2>Strengthen &amp; maintain</h2><p class="lead">Build strength and body awareness, then keep it with regular check-ins so the pain stays gone.</p><p class="pill">Monthly maintenance</p></div></section>`,
// No photo here: the client’s own goal is the picture, so it fits every client.
`<section class="slide dark center best${goal.length>130?" long":goal.length>65?" medium":""}"><p class="eyebrow sand">${name} best self</p><blockquote>“${esc(goal)}”</blockquote>${f.why?`<p class="why"><span>Your why</span> ${esc(f.why)}</p>`:""}<p class="ask sand">Is that what you want?</p></section>`,
...(f.issues.some(x=>x.score)?[`<section class="slide ivory center"><p class="eyebrow rust">How we’ll know it’s working</p><h2>We measure it, together.</h2><div class="measure"><div><p class="tiny">Today</p>${f.issues.filter(x=>x.score).map(x=>`<p class="now"><b>${x.score}</b>/10 <span>${esc(x.area)}</span></p>`).join("")}</div><div><p class="tiny">What you’re working toward</p><p class="goal">${f.outcome?esc(f.outcome):"Moving through your day with less in the way."}</p></div></div><p class="lead">We’ll rate it again as we go, so you can see what’s changing and decide what’s next.</p><p class="ask">Does that feel like a fair way to judge it?</p></section>`]:[]),
priceSlide("massage_90","Choose your plan.","Private 90-minute sessions",rhythm?"You said "+rhythm+" would be realistic. Which plan fits that best?":"Which plan feels right for you?"),
priceSlide("massage_60","Prefer a shorter visit?","60-minute option","Would this length suit you better?"),
 ];
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${name} Plan of Care</title><style>${css}</style></head><body><nav class="bar"><a href="${esc(back)}">Back to client</a><span>${name} Plan of Care</span><button id="print" type="button">Save as PDF</button></nav>${slides.join("")}<script>document.getElementById("print").onclick=()=>print();</script></body></html>`;
}

const css=`@font-face{font-family:Newsreader;src:url(/fonts/newsreader.woff2) format("woff2");font-style:normal italic;font-weight:200 800}
@font-face{font-family:Inter;src:url(/fonts/inter.woff2) format("woff2");font-weight:100 900}
:root{--ink:#211b16;--iv:#f5efe6;--rust:#8b5035;--sand:#f1d4ab;--mute:#6b5f52;--dim:#b9ab98;--line:#d8cbb8;--serif:Newsreader,Georgia,serif;--sans:Inter,system-ui,sans-serif}
*{box-sizing:border-box;margin:0}html{background:#120e0b;scroll-snap-type:y mandatory}body{font-family:var(--sans);color:var(--ink)}
.bar{max-width:min(100vw,177.78vh);margin:0 auto 12px;display:flex;gap:1rem;align-items:center;justify-content:space-between;padding:.55rem 1rem;background:rgba(18,14,11,.82);color:var(--iv);font-size:.85rem}
.bar a{color:var(--sand)}.bar button{font:inherit;color:var(--ink);background:var(--sand);border:0;border-radius:99px;padding:.4rem .9rem;cursor:pointer}
.slide{position:relative;width:min(100vw,177.78vh);aspect-ratio:16/9;margin:0 auto 12px;overflow:hidden;scroll-snap-align:center;padding:7% 7%;font-size:min(1.6vw,2.85vh);display:flex;flex-direction:column;justify-content:center}
.ivory{background:var(--iv)}.dark{background:var(--ink);color:var(--iv)}
.photo{background:var(--ink) center/cover;color:var(--iv)}.photo>*{max-width:52%}
h1,h2,h3,blockquote,.num,.big,.amount,.pack{font-family:var(--serif);font-weight:400}
h1{font-size:4.6em;line-height:1;margin-top:1em}h1 em,h2 em{color:var(--sand);font-style:italic}.ivory h2 em{color:var(--rust)}
h2{font-size:3.4em;line-height:1.05}.stack{font-size:3.8em}
.eyebrow{font-size:.68em;font-weight:700;letter-spacing:.3em;text-transform:uppercase;margin-bottom:1.2em}.rust{color:var(--rust)}.sand{color:var(--sand)!important;border-color:var(--sand)!important}
.rule{display:block;width:3em;height:2px;background:var(--sand);margin-top:3em}
.lead{font-size:1.15em;line-height:1.5;color:var(--mute);margin-top:1.4em;max-width:26em}.dark .lead,.photo .lead{color:var(--dim)}
.num{font-size:4em;font-style:italic;color:var(--line);line-height:1}.photo .num{color:#7a6552}
.big{font-size:2em;line-height:1.15;margin-top:.1em}
blockquote{font-size:1.9em;font-style:italic;line-height:1.2;margin-top:.8em}
.score{margin-top:.7em;font-size:1.05em;color:var(--mute)}.score b,.now b{font:400 2.2em/1 var(--serif);color:var(--rust)}.also{margin-top:.6em;font-size:.95em;line-height:1.4;color:var(--mute)}
.measure{display:grid;grid-template-columns:1fr 1fr;gap:3em;width:100%;max-width:46em;margin-top:2em;text-align:left}.measure>div{border-top:2px solid var(--line);padding-top:1em}.now{margin-top:.5em}.now span{margin-left:.5em}.goal{font:italic 400 1.6em/1.25 var(--serif);margin-top:.5em}.measure+.lead{margin-top:1.6em;max-width:36em}
.ask{font-family:var(--serif);font-style:italic;font-size:1.3em;color:var(--rust);margin-top:1.3em}
.pill{display:inline-block;align-self:flex-start;border:1px solid var(--rust);color:var(--rust);border-radius:99px;padding:.55em 1.4em;font-size:.82em;margin-top:1.6em}
.why{margin-top:1.6em;font-size:1.05em;color:var(--iv);line-height:1.45}.why span{font-size:.7em;font-weight:700;letter-spacing:.25em;text-transform:uppercase;color:var(--sand);margin-right:.6em}
.best blockquote{font-size:3.4em;line-height:1.12;max-width:15em;margin-top:.3em;overflow-wrap:anywhere;text-wrap:balance}.best.medium blockquote{font-size:2.7em;max-width:20em}.best.long blockquote{font-size:2.2em;line-height:1.2;max-width:24em}.best .why{max-width:34em;margin-top:2.2em;overflow-wrap:anywhere}
.split{flex-direction:row;padding:0}.split .img{flex:0 0 48%;background:center/cover}.split .copy{flex:1;padding:6% 6%;display:flex;flex-direction:column;justify-content:center}
.center{text-align:center;align-items:center}
.path{position:relative;width:100%;height:14em;margin-top:2.8em}
.track{position:absolute;left:0;right:0;top:6.84em;height:.32em;border-radius:1em;background:#4a3f35}.track .done{position:absolute;left:0;top:0;bottom:0;width:67%;border-radius:1em;background:var(--rust)}
.node{position:absolute;top:0;transform:translateX(-50%);width:14em}.node h3{font-size:1.5em}.node p{font-size:.85em;color:var(--dim);margin-top:.3em}
.node b{position:absolute;left:50%;top:7em;transform:translate(-50%,-50%);width:2.6em;height:2.6em;border-radius:50%;background:var(--rust);display:grid;place-items:center;font:400 1em var(--serif)}
.node.open b{background:var(--ink);border:1px solid var(--sand);color:var(--sand)}
.threshold{position:absolute;left:67%;top:-.5em;height:10em;border-left:2px solid var(--sand)}
.threshold span{position:absolute;top:15.6em;left:-8.6em;width:17.2em;font-size:.7em;font-weight:700;letter-spacing:.3em;text-transform:uppercase;color:var(--sand)}
.threshold em{position:absolute;top:12.5em;left:-8em;width:16em;font-family:var(--serif);color:var(--dim)}
.end{position:absolute;top:13.2em;font-size:.65em;font-weight:700;letter-spacing:.25em;text-transform:uppercase;color:var(--dim)}.end.l{left:0}.end.r{right:0;color:var(--sand)}
.prices{display:flex;justify-content:center;gap:2.5em;margin-top:2.2em}
.price{width:15em;padding:1.3em .8em;border-radius:.6em}.price.rec{background:var(--rust);color:var(--iv)}
.prices:has(+.promise){margin-top:1.3em}.promise+.ask{margin-top:.9em}.promise{width:100%;max-width:44em;margin-top:1.3em;padding-top:1.1em;border-top:1px solid var(--line)}.promise .tiny{color:var(--rust)}.promise p+p{font:italic 400 1.35em/1.35 var(--serif);margin-top:.4em;text-wrap:balance}
.tiny{font-size:.62em;font-weight:700;letter-spacing:.25em;text-transform:uppercase;color:var(--mute)}.rec .tiny,.rec .sub{color:var(--sand)}
.pack{font-style:italic;margin-top:.4em}.amount{font-size:3.1em;margin:.25em 0 .3em}.sub{font-size:.78em;color:var(--mute);line-height:1.5}.sub b{color:var(--ink);font-weight:650}.rec .sub b{color:var(--iv)}.covers{font-size:.85em;margin-top:.5em;color:var(--mute)}.rec .covers{color:var(--iv)}
@media print{@page{size:13.333in 7.5in;margin:0}html{background:none}.bar{display:none}.slide{width:13.333in;height:7.5in;margin:0;font-size:21px;break-after:page;-webkit-print-color-adjust:exact;print-color-adjust:exact}}`;
