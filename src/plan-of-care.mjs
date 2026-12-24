import {readV3} from "./intake-questions.mjs";
import {PROGRAMS} from "./content-curriculum.mjs";
import {deckEditor,deckEditorCss,deckScript} from "./plan-of-care-editor.mjs";
import {portalPreview} from "./plan-of-care-portal.mjs";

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

// The one program the deck recommends, and the optional way to start smaller.
export const SIX_MONTH=Object.freeze({fullCents:395000,monthlyCents:75000,payments:6,sessions:12,weeks:24});
export const INTRO=Object.freeze({cents:75000,weeks:4,sessions:2});

export const planOfCareHeaders={
 "Content-Type":"text/html; charset=utf-8","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","X-Robots-Tag":"noindex, nofollow",
 // The portal slide shows real video covers, and Save posts back to this page.
 "Content-Security-Policy":"default-src 'none'; img-src 'self' https://i.ytimg.com https://*.cloudflarestream.com; font-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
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

// Everything the owner can change before presenting: name -> longest text allowed.
export const DECK_LIMITS=Object.freeze({first:40,title:80,goal:260,goalShort:60,why:220,impact:220,pattern:220,felt:200,listen:120,lengthen:120,strengthen:120,promise:260,
 ...Object.fromEntries([1,2,3].flatMap(i=>[["area"+i,90],["finding"+i,70],["note"+i,140],["measure"+i,50],["before"+i,16],["after"+i,16]]))});
export const RESULTS=Object.freeze({improved:"Improved",same:"About the same",limited:"Still limited"});
export const DECK_FIELDS=Object.freeze([...Object.keys(DECK_LIMITS),"program",...[1,2,3].flatMap(i=>["score"+i,"result"+i])]);
// Only when the intake clearly points one way. Otherwise the owner chooses.
const programFor=text=>{
 const back=/\b(back|hips?|glutes?|sacrum|sciatica)\b/i.test(text.replace(/\bupper back\b/gi,"")),neck=/\b(neck|shoulders?|upper back|traps?)\b/i.test(text);
 return back===neck?"":back?"lower_back":"neck_shoulders";
};
export const programTitle=program=>"Your Six-Month "+(PROGRAMS[program]?PROGRAMS[program].label+" ":"")+"Program";
// The deck's words: the intake answers, then whatever the owner saved over them. A cleared field stays cleared.
// Findings, measurements and what changed are never filled in from anywhere else.
export function deckValues(row,edits=null){
 const f=planOfCareFields(row);
 if(!f)return null;
 const areas=f.issues.length?f.issues:f.priority?[{area:f.priority,score:null}]:[],program=programFor(areas.map(x=>x.area).join(" "));
 const v=Object.fromEntries(DECK_FIELDS.map(k=>[k,""]));
 Object.assign(v,{first:f.first==="Your"?"":f.first,program,title:programTitle(program),goal:f.outcome,goalShort:f.outcome.length<=DECK_LIMITS.goalShort?f.outcome:"",why:f.why,impact:f.impact,pattern:f.pattern});
 areas.forEach((x,i)=>{v["area"+(i+1)]=x.area;v["score"+(i+1)]=x.score?String(x.score):"";});
 if(areas[0]?.area&&areas[0].area.length<=60)v.listen="Starting with: "+areas[0].area;
 if(v.goalShort)v.strengthen="Working toward: "+v.goalShort;
 if(edits)for(const k of DECK_FIELDS)if(typeof edits[k]==="string")v[k]=edits[k];
 return v;
}
const three=(v,...names)=>[1,2,3].map(i=>Object.fromEntries(names.map(n=>[n,v[n+i]]))).filter(x=>x[names[0]]);

export function renderPlanOfCare(row,{back="/admin/clients",promo=null,edits=null,revision=0,portal=null}={}){
 const v=deckValues(row,edits);
 if(!v)return null;
 const name=v.first?esc(v.first)+"’s":"Your";
 // Promo guests hear their own booking answers back. Budget and fit level stay off the slides.
 const wanted={recurring:"ease something that keeps coming back",move:"move or train better",unwind:"unwind and de-stress"}[promo?.want];
 const often=promo?.rhythm==="often";
 const areas=three(v,"area","score"),findings=three(v,"finding","note"),measures=three(v,"measure","before","after","result"),changes=measures.filter(m=>m.after),starts=measures.filter(m=>m.before);
 const sizeOf=t=>t.length>130?" long":t.length>65?" medium":"";
 const slide=(id,look,body,{edit="",style="",hidden=false}={})=>`<section class="slide ${look}" id="${id}"${style?` style="${style}"`:""}${hidden?" hidden":""}>${body}${edit?`<button type="button" class="tweak" data-edit="${edit}">Edit</button>`:""}</section>`;
 // Seen only by the owner while preparing. Never presented or printed.
 const gap=(id,title,text,edit)=>`<section class="slide gap" id="${id}" data-gap><p class="tiny">Not in the presentation yet</p><h2>${title}</h2><p class="lead">${text}</p><button type="button" class="fill" data-edit="${edit}">Add results</button></section>`;
 const photo=f=>`--p:url(/images/plan-of-care/${f}.webp)`;
 const aim=v.goalShort?esc(v.goalShort):"";
 const told=areas.map(x=>`<li>${esc(x.area)}${x.score?` <b>${x.score}</b><small>/10</small>`:""}</li>`).join("");
 const pillar=(key,label,months,text)=>`<li><div class="shot" style="${photo(key)}"></div><p class="tiny">${months}</p><h3>${label}</h3><p>${text}</p>${v[key]?`<p class="yours">${esc(v[key])}</p>`:""}</li>`;
 // Four at most, today's measurements first. All of them are on the discovery slide.
 const baseline=[...starts.map(m=>[esc(m.before),m.measure]),...areas.filter(x=>x.score).map(x=>[x.score+"<small>/10</small>",x.area])].slice(0,4).map(([n,label])=>`<p class="now"><b>${n}</b> <span>${esc(label)}</span></p>`);
 const six=SIX_MONTH,total=six.monthlyCents*six.payments;
 const slides=[
slide("cover","photo",`<p class="eyebrow sand">Mason Palmer · Functional Massage</p><h1${v.first.length>10?` class="long"`:""}>${v.first?esc(v.first)+",<br>your":"Your"}<br><em>path forward.</em></h1><span class="rule"></span>${v.title?`<p class="lead">${esc(v.title)}</p>`:""}`,{edit:"client",style:photo("cover")}),
// No photo here: the client’s own goal is the picture, so it fits every client.
slide("goal","dark center best"+sizeOf(v.goal),`<p class="eyebrow sand">What you want to get back to</p>${v.goal?`<blockquote>“${esc(v.goal)}”</blockquote>`:`<h2>What would you love to get back to?</h2>`}${v.impact?`<p class="why"><span>Harder right now</span> ${esc(v.impact)}</p>`:""}${v.why?`<p class="why"><span>Your why</span> ${esc(v.why)}</p>`:""}${wanted?`<p class="also">You said you want to ${wanted}.</p>`:""}${v.goal?`<p class="ask sand">Is that what you want?</p>`:""}`,{edit:"goal"}),
findings.length||areas.length||starts.length?slide("discovered","split ivory"+(findings.length?" seen":"")+([...findings,...areas].reduce((n,x)=>n+Object.values(x).join("").length,0)>330?" dense":""),`<div class="img" style="${photo("method")}"></div><div class="copy"><p class="eyebrow rust">${findings.length||starts.length?"What we discovered today":"What you told me"}</p>${told?`<ul class="told">${told}</ul>`:""}${!findings.length&&v.pattern?`<p class="also">“${esc(v.pattern)}”</p>`:""}${findings.length?`<ol class="found">${findings.map(x=>`<li><h3>${esc(x.finding)}</h3>${x.note?`<p>${esc(x.note)}</p>`:""}</li>`).join("")}</ol>`:""}${starts.length?`<dl class="starts">${starts.map(m=>`<div><dt>${esc(m.measure)}</dt><dd>${esc(m.before)}</dd></div>`).join("")}</dl>`:""}<p class="ask">Did I get that right?</p></div>`,{edit:"found"})
 :gap("discovered","What we discovered today","Add what you saw in the evaluation to include this slide.","found"),
changes.length?slide("changed","ivory center"+(changes.some(m=>Math.max(m.before.length,m.after.length)>8)?" wordy":""),`<p class="eyebrow rust">What changed today</p><h2>${changes.some(m=>m.result==="improved")?"Here’s how your body responded.":"Here’s what we saw."}</h2><ul class="changes">${changes.map(m=>`<li${m.result?` class="${m.result}"`:""}><p class="what">${esc(m.measure)}</p><p class="move">${m.before?`<span><small>Before</small>${esc(m.before)}</span><i aria-hidden="true">→</i>`:""}<span class="after"><small>After</small>${esc(m.after)}</span></p>${m.result?`<p class="mark">${RESULTS[m.result]}</p>`:""}</li>`).join("")}</ul>${v.felt?`<p class="felt">“${esc(v.felt)}”</p>`:""}<p class="fine">This is how you responded today. Everyone’s progress is different, so we’ll keep checking.</p>`,{edit:"changed"})
 :gap("changed","What changed today","Add at least one before-and-after result to include this slide.","changed"),
slide("threshold","dark center",`<p class="eyebrow sand">Why ongoing support matters</p><h2>The path to your best self.</h2>
<div class="path"><div class="track"><span class="done"></span></div>
<div class="node" style="left:12.5%"><b>1</b><h3>Listen</h3><p>Understand your patterns</p></div>
<div class="node" style="left:45%"><b>2</b><h3>Lengthen</h3><p>Move more comfortably</p></div>
<div class="threshold"><span>Threshold</span><em>Most people stop here.</em></div>
<div class="node open" style="left:87.5%"><b>3</b><h3>Strengthen</h3><p>Keep what you’ve gained</p></div>
<p class="end l">Symptoms</p><p class="end r">Your best self</p></div>`),
slide("roadmap","ivory",`<p class="eyebrow rust">Your six-month roadmap</p><h2>Listen. Lengthen. <em>Strengthen.</em></h2><ol class="road">${pillar("listen","Listen","Months 1–2","Develop body awareness and understand how you move.")}${pillar("lengthen","Lengthen","Months 3–4","Explore mobility, flexibility and comfortable movement.")}${pillar("strengthen","Strengthen","Months 5–6","Build capacity, stability, confidence and independence.")}</ol>`,{edit:"roadmap"}),
slide("together","dark",`<p class="eyebrow sand">How we work together</p><h2>Support in the room, <em>and in between.</em></h2><ol class="rhythm">
<li><h3>Every other week</h3><p>We work in person. ${six.sessions} private 90-minute massage and movement sessions.</p></li>
<li><h3>Every week</h3><p>You’re never guessing. ${six.weeks} weeks of guided movement, home practices chosen for you, coaching and a check-in.</p></li>
<li><h3>Every month</h3><p>We stop and look. A progress assessment shows what to keep and what to change.</p></li>
<li><h3>For the long run</h3><p>You keep going. Your private portal, video library and a long-term self-care plan.</p></li></ol>
<p class="aim">${often?"You said a visit every week or two would be realistic. ":""}${aim?`All of it works toward one thing: <em>${aim}</em>`:"All of it works toward what matters to you."}</p>`,{edit:"goal"}),
slide("portal","ivory show",`<div class="copy"><p class="eyebrow rust">Between visits</p><h2>Your personal movement portal.</h2><ul class="ticks"><li>A plan for each week</li><li>Guided movement videos</li><li>Check off what you practice</li><li>Monthly progress checks</li><li>Weekly check-ins with me</li></ul></div><div class="screens">${screen(portal||portalPreview({first:v.first,program:v.program}))}</div>`,{edit:"client"}),
slide("measure","ivory center",`<p class="eyebrow rust">How we’ll know it’s working</p><h2>We measure it, together.</h2><div class="measure"><div><p class="tiny">Where you’re starting</p>${baseline.join("")}${baseline.length?"":`<p class="goal">We’ll set your starting point together.</p>`}</div><div><p class="tiny">Where you’re going</p><p class="goal">${v.goal?esc(v.goalShort||v.goal):"Moving through your day with less in the way."}</p></div><div><p class="tiny">How we’ll check</p><ul><li><b>Each week</b> you tell me how it’s going.</li><li><b>Each month</b> we measure again.</li><li><b>Each time</b> your plan adapts to how you respond.</li></ul></div></div><p class="ask">Does that feel like a fair way to judge it?</p>`,{edit:"found"}),
slide("program","ivory center",`<p class="eyebrow rust">${v.first?"My recommendation for "+esc(v.first):"My recommendation"}</p><h2>Your six-month program.</h2><div class="prices">
<div class="price rec"><p class="tiny">Pay in full</p><p class="amount">${money(six.fullCents)}</p><p class="sub"><b>Save ${money(total-six.fullCents)}</b></p></div>
<div class="price"><p class="tiny">Pay monthly</p><p class="amount">${money(six.monthlyCents)}<small>/month</small></p><p class="sub"><b>Six payments</b><br>${money(total)} total</p></div></div>
<p class="both">Both include the same complete program: sessions, weekly guidance, monthly assessments and your portal.</p>${v.promise?`<div class="promise"><p class="tiny">My promise</p><p>${esc(v.promise)}</p></div>`:""}<p class="ask">Which way of paying works best for you?</p>`,{edit:"program"}),
// Off unless the presenter turns it on, every time the deck is opened.
slide("intro","split ivory rev",`<div class="copy"><p class="eyebrow rust">Another way to begin</p><h2>Start with four weeks.</h2><p class="amount">${money(INTRO.cents)}<small> for four weeks</small></p><ul class="ticks"><li>Two private 90-minute sessions</li><li>Your personalized movement plan</li><li>Weekly coaching and check-ins</li><li>The portal content chosen for you</li></ul><p class="credit">If you continue, the full ${money(INTRO.cents)} counts toward the six-month payment option you choose.</p></div><div class="img" style="${photo("strengthen")}"></div>`,{hidden:true}),
 ];
 const ready=findings.length||starts.length||changes.length;
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><title>${name} Plan of Care</title><style>${css}${deckEditorCss}</style></head><body><nav class="bar"><a href="${esc(back)}">Back to client</a><span>${name} Plan of Care</span><div><button type="button" class="quiet" data-edit="${ready?"client":"found"}">${ready?"Edit":"Add evaluation results"}</button><button type="button" class="quiet" data-intro aria-pressed="false">Show four-week option</button><button id="print" type="button" class="quiet">Save as PDF</button><button type="button" id="present">Present</button></div></nav><main>${slides.join("")}</main>${deckEditor(v,revision)}<div class="stage" hidden><button type="button" data-go="-1" aria-label="Previous slide">‹</button><output aria-live="polite"></output><button type="button" data-go="1" aria-label="Next slide">›</button><button type="button" data-intro aria-pressed="false" aria-label="Four-week option" title="Four-week option">+</button><button type="button" id="leave" aria-label="Stop presenting">×</button></div><script>${deckScript}</script></body></html>`;
}
// The portal's own page at two sizes. Nothing in it can be pressed.
const screen=html=>[["desk",1180,"on a computer"],["phone",390,"on a phone"]].map(([k,w,where])=>`<div class="screen ${k}" data-w="${w}"><iframe title="Your portal ${where}" sandbox="allow-same-origin" tabindex="-1" inert srcdoc="${esc(html)}"></iframe></div>`).join("");

const css=`@font-face{font-family:Newsreader;src:url(/fonts/newsreader.woff2) format("woff2");font-style:normal italic;font-weight:200 800}
@font-face{font-family:Inter;src:url(/fonts/inter.woff2) format("woff2");font-weight:100 900}
:root{--ink:#211b16;--iv:#f5efe6;--rust:#8b5035;--sand:#f1d4ab;--mute:#6b5f52;--dim:#b9ab98;--line:#d8cbb8;--serif:Newsreader,Georgia,serif;--sans:Inter,system-ui,sans-serif}
*{box-sizing:border-box;margin:0}html{background:#120e0b;scroll-snap-type:y mandatory}body{font-family:var(--sans);color:var(--ink)}
.bar{max-width:min(100vw,177.78vh);margin:0 auto 12px;display:flex;gap:1rem;align-items:center;justify-content:space-between;padding:.55rem 1rem;background:rgba(18,14,11,.82);color:var(--iv);font-size:.85rem}
.bar a{color:var(--sand)}.bar div{display:flex;flex-wrap:wrap;gap:.5rem;justify-content:flex-end}.bar button{font:inherit;color:var(--ink);background:var(--sand);border:0;border-radius:99px;padding:.4rem .9rem;cursor:pointer}.bar .quiet{background:none;color:var(--iv);box-shadow:inset 0 0 0 1px #6d5f50}.bar .quiet[aria-pressed=true]{color:var(--sand);box-shadow:inset 0 0 0 1px var(--sand)}
.slide{position:relative;width:min(100vw,177.78vh);aspect-ratio:16/9;margin:0 auto 12px;overflow:hidden;scroll-snap-align:center;padding:7% 7%;font-size:min(1.6vw,2.85vh);display:flex;flex-direction:column;justify-content:center}
.ivory{background:var(--iv)}.dark{background:var(--ink);color:var(--iv)}
.photo{background:var(--ink) center/cover;color:var(--iv)}.photo,.split .img,.road .shot{background-image:var(--p)!important}.photo>*{max-width:52%}
h1,h2,h3,blockquote,.amount{font-family:var(--serif);font-weight:400}
h1{font-size:4.6em;line-height:1;margin-top:1em}h1 em,h2 em{color:var(--sand);font-style:italic}h1 em{white-space:nowrap}.ivory h2 em{color:var(--rust)}
h1.long{font-size:3.5em}h2{font-size:3.4em;line-height:1.05;text-wrap:balance}.ask{text-wrap:balance}
.eyebrow{font-size:.68em;font-weight:700;letter-spacing:.3em;text-transform:uppercase;margin-bottom:1.2em}.rust{color:var(--rust)}.sand{color:var(--sand)!important;border-color:var(--sand)!important}
.rule{display:block;flex:none;width:3em;height:2px;background:var(--sand);margin-top:3em}
.lead{font-size:1.15em;line-height:1.5;color:var(--mute);margin-top:1.4em;max-width:26em}.dark .lead,.photo .lead{color:var(--dim)}
blockquote{font-size:1.9em;font-style:italic;line-height:1.2;margin-top:.8em}
.now b{font:400 2.2em/1 var(--serif);color:var(--rust)}.also{margin-top:.6em;font-size:.95em;line-height:1.4;color:var(--mute)}
.measure{display:grid;grid-template-columns:1.1fr 1fr 1.1fr;gap:2.4em;width:100%;margin-top:2em;text-align:left}.measure>div{border-top:2px solid var(--line);padding-top:1em}.now{display:flex;align-items:baseline;gap:.6em;margin-top:.55em;line-height:1.3}.now b{flex:none;font-size:1.6em}.now small{font-size:.6em;color:var(--mute)}.now span{color:var(--mute)}.goal{font:italic 400 1.6em/1.25 var(--serif);margin-top:.5em;overflow-wrap:anywhere}.measure ul{list-style:none;padding:0}.measure li{margin-top:.7em;line-height:1.4;color:var(--mute)}.measure li b{color:var(--ink);font-weight:650}
.ask{font-family:var(--serif);font-style:italic;font-size:1.3em;color:var(--rust);margin-top:1.3em}
.why{margin-top:1.6em;font-size:1.05em;color:var(--iv);line-height:1.45}.why span{font-size:.7em;font-weight:700;letter-spacing:.25em;text-transform:uppercase;color:var(--sand);margin-right:.6em}
.best blockquote{font-size:3.4em;line-height:1.12;max-width:15em;margin-top:.3em;overflow-wrap:anywhere;text-wrap:balance}.best.medium blockquote{font-size:2.7em;max-width:20em}.best.long blockquote{font-size:2.2em;line-height:1.2;max-width:24em}.best .why{max-width:36em;margin-top:.7em;overflow-wrap:anywhere}.best blockquote+.why{margin-top:2.2em}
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
.prices{display:flex;justify-content:center;gap:2.5em;margin-top:1.8em}
.price{width:18em;padding:1.6em 1em;border-radius:.6em;box-shadow:inset 0 0 0 1px var(--line)}.price.rec{background:var(--rust);color:var(--iv);box-shadow:none}
.tiny{font-size:.62em;font-weight:700;letter-spacing:.25em;text-transform:uppercase;color:var(--mute)}.rec .tiny,.rec .sub{color:var(--sand)}
.amount{font-size:3.4em;line-height:1.1;margin:.25em 0 .2em}.amount small{font-size:.38em;color:var(--mute)}.sub{font-size:.95em;color:var(--mute);line-height:1.5}.sub b{color:var(--ink);font-weight:650}.rec .sub b{color:var(--iv)}
.both{margin-top:1.5em;max-width:40em;line-height:1.5;color:var(--mute)}
.promise{width:100%;max-width:44em;margin-top:1.1em;padding-top:1em;border-top:1px solid var(--line)}.promise .tiny{color:var(--rust)}.promise p+p{font:italic 400 1.25em/1.35 var(--serif);margin-top:.4em;text-wrap:balance}
.slide[hidden]{display:none}.lead,.also,.found,.yours,.aim,.felt,.changes,.told{overflow-wrap:anywhere}
.best>h2{max-width:14em}.best .also{color:var(--dim)}
#discovered .img{flex-basis:36%;background-position:60% center}#discovered .copy{padding:4% 6%}
.told{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:.2em 1.8em;font:400 1.5em/1.3 var(--serif)}.told b{font-weight:400;color:var(--rust);margin-left:.25em}.told small{font-size:.6em;color:var(--mute)}
.found{list-style:none;padding:0;margin-top:1.5em}.found li{padding:.75em 0;border-top:1px solid var(--line)}.found h3{font-size:1.45em;line-height:1.2}.found p{margin-top:.25em;line-height:1.4;color:var(--mute)}
.seen .told{font-size:1.15em}.dense .copy{font-size:.86em}.dense .found{margin-top:1em}.dense .found li{padding:.5em 0}.dense .found h3{font-size:1.3em}
.starts{display:grid;grid-template-columns:repeat(3,auto);justify-content:start;gap:.6em 2em;padding-top:1em;border-top:1px solid var(--line)}.starts dt{font-size:.8em;color:var(--mute)}.starts dd{margin:0;font:400 1.4em/1.2 var(--serif);color:var(--rust)}#discovered .ask{margin-top:1em}
.changes{list-style:none;padding:0;width:100%;max-width:48em;margin-top:2em;text-align:left}.changes li{display:grid;grid-template-columns:1.1fr 1.5fr 8em;align-items:center;gap:1.5em;padding:.8em 0;border-top:1px solid var(--line)}
#changed h2{font-size:2.9em}.wordy .move{font-size:1.4em}.wordy .changes li{grid-template-columns:1fr 1.7fr 7.5em}.move span{white-space:nowrap}.move small{white-space:nowrap}.wordy .move small{font-size:.45em}.what{font-size:1.1em;line-height:1.3}.move{display:flex;align-items:end;gap:1em;font:400 2em/1.1 var(--serif);color:var(--mute)}.move small{display:block;font:650 .32em/1.6 var(--sans);letter-spacing:.12em;text-transform:uppercase}.move i{font-style:normal;color:var(--line)}.move .after{color:var(--ink)}.improved .after{color:var(--rust)}
.mark{font-size:.85em;font-weight:650;text-align:right;color:var(--mute)}.improved .mark{color:var(--rust)}.felt{font:italic 400 1.4em/1.35 var(--serif);max-width:28em;margin-top:.9em}.fine{font-size:.82em;color:var(--mute);margin-top:1.4em}
.road{list-style:none;padding:0;display:grid;grid-template-columns:repeat(3,1fr);gap:0 2em;margin-top:1.8em}#roadmap{padding-block:4%}#roadmap .eyebrow{margin-bottom:.8em}.road .shot{height:11.5em;border-radius:.4em;background:#d8cbb8 center 25%/cover}.road li{position:relative}.road .tiny{position:relative;margin-top:1.3em;padding-top:1.5em;color:var(--rust)}.road .tiny::before{content:"";position:absolute;left:0;right:-3.3em;top:.35em;height:2px;background:var(--line)}.road li:last-child .tiny::before{right:0}.road .tiny::after{content:"";position:absolute;left:0;top:0;width:.9em;height:.9em;border-radius:50%;background:var(--rust)}.road h3{font-size:1.8em;margin-top:.15em}.road li>p:not(.tiny){line-height:1.4;margin-top:.3em;color:var(--mute)}.road li>.yours:not(.tiny){font:italic 400 1.1em/1.3 var(--serif);color:var(--rust);margin-top:.6em}
#together h2{font-size:3em}.rhythm{list-style:none;padding:0;display:grid;grid-template-columns:repeat(4,1fr);gap:0 2em;margin-top:3em;border-top:2px solid var(--rust)}.rhythm li{position:relative;padding-top:1.5em}.rhythm li::before{content:"";position:absolute;left:0;top:-.45em;width:.8em;height:.8em;border-radius:50%;background:var(--sand)}.rhythm h3{font-size:1.5em;color:var(--sand)}.rhythm p{margin-top:.6em;line-height:1.5;color:#dccfbe}.aim{font:400 1.35em/1.4 var(--serif);margin-top:2.2em}.aim em{color:var(--sand)}
.show{flex-direction:row;align-items:center;gap:3em;padding:5% 5%}.show .copy{flex:0 0 30%}.show h2{font-size:2.8em}.ticks{list-style:none;padding:0;margin-top:1.6em}.ticks li{padding:.55em 0;border-top:1px solid var(--line);font-size:1.05em;line-height:1.35}
.screens{position:relative;flex:1;padding:0 0 2em}.screen{position:relative;overflow:hidden;border-radius:.6em;background:#fbf7f0;box-shadow:0 .6em 2.2em #211b1640,0 0 0 1px #d8cbb8}.screen iframe{position:absolute;left:0;top:0;border:0;transform-origin:0 0;transform:scale(var(--s,.5));pointer-events:none}.desk{width:32em;aspect-ratio:1180/800}.desk iframe{width:1180px;height:800px}.phone{position:absolute;right:0;bottom:0;width:10em;aspect-ratio:390/780;border-radius:1.1em;box-shadow:0 .6em 2em #211b1666,0 0 0 .35em #211b16}.phone iframe{width:390px;height:780px}
#intro .amount{font-size:2.6em;margin-top:.5em}#intro .ticks{margin-top:.8em}#intro .copy{padding:4% 6%}.credit{font:italic 400 1.2em/1.4 var(--serif);color:var(--rust);margin-top:1em}
.gap{background:#1b1511;color:var(--dim);box-shadow:inset 0 0 0 2px #4a3f35;align-items:center;text-align:center}.gap .tiny{color:var(--sand);margin-bottom:1em}.gap .lead{color:var(--dim)}
.tweak,.fill{font:600 .85rem var(--sans);border:0;border-radius:99px;cursor:pointer}.tweak{position:absolute;right:1rem;top:1rem;min-height:36px;padding:.3rem 1rem;background:#211b16cc;color:var(--iv);z-index:2}.fill{margin-top:1.6rem;min-height:44px;padding:.5rem 1.4rem;background:var(--sand);color:var(--ink)}
:is(button,a,input,textarea,select):focus-visible{outline:3px solid #d39a6b;outline-offset:2px}
.stage{position:fixed;right:max(1rem,env(safe-area-inset-right));bottom:max(1rem,env(safe-area-inset-bottom));z-index:5;display:flex;align-items:center;gap:.15rem;padding:.2rem .4rem;border-radius:99px;background:#211b16b3;color:var(--iv);font-size:.85rem;opacity:.55;transition:opacity .2s}.stage[hidden]{display:none}.stage:is(:hover,:focus-within){opacity:1}.stage button{width:44px;height:44px;border:0;border-radius:50%;background:none;color:inherit;font:400 1.4rem/1 var(--sans);cursor:pointer}.stage button:disabled{opacity:.3}.stage [aria-pressed=true]{color:var(--sand)}.stage output{min-width:3.4em;text-align:center}
[data-present]{overflow:hidden}[data-present] :is(.bar,.gap,.tweak){display:none}[data-present] .slide:not(.on){display:none}[data-present] main{height:100vh;height:100dvh;display:grid;place-items:center;overflow:auto}[data-present] .slide{margin:0}
@media(max-width:700px) and (orientation:portrait){html{scroll-snap-type:none}.bar{flex-wrap:wrap}.bar div{width:100%;justify-content:flex-start}.bar button{min-height:44px}
.slide{width:100%;aspect-ratio:auto;min-height:min(100svh,44rem);font-size:16px;padding:4.5rem 1.5rem 5rem;overflow:visible}.photo>*{max-width:100%}h1{font-size:3.3em}h1.long{font-size:2.5em}h2,.show h2,#changed h2,#together h2{font-size:2.3em}.dense .copy{font-size:1em}.starts{grid-template-columns:1fr 1fr}.eyebrow,.tiny{font-size:.72em;letter-spacing:.2em}.best blockquote{font-size:2.5em}.best.medium blockquote{font-size:2em}.best.long blockquote{font-size:1.6em}
.photo{background-image:linear-gradient(#211b1640,#211b1699),var(--p)!important}
.slide.split{flex-direction:column;justify-content:flex-start;padding:0}.split .img,#discovered .img{flex:0 0 15rem;width:100%;background-position:center 25%}.split .copy,#discovered .copy,#intro .copy{padding:2.2rem 1.5rem 5rem;justify-content:flex-start}.split.rev .img{order:-1}
.measure,.road,.rhythm{grid-template-columns:1fr;gap:1.8rem}.rhythm{border-top:0;border-left:2px solid var(--rust);padding-left:1.4rem;margin-top:2rem}.rhythm li{padding:0}.rhythm li::before{left:-1.85rem;top:.45em}.road .shot{height:9rem}.road .tiny::before{right:0}
.changes li{grid-template-columns:1fr auto;gap:.5rem 1rem}.changes .move{grid-column:1/-1;grid-row:2;font-size:1.5em}.changes .move{gap:.6em}.wordy .changes .move{font-size:1.25em}.wordy .changes li{grid-template-columns:1fr auto}#roadmap{padding-block:4.5rem 5rem}.changes .move small{font-size:.48em}
.prices{flex-direction:column;align-items:center;gap:1rem;width:100%}.price{width:100%;max-width:20rem}
.show{flex-direction:column;align-items:stretch;gap:2rem}.show .copy{flex:none}.desk{width:88%}.phone{width:7.6rem}.screens{flex:none;padding-bottom:4rem}
.path{height:auto;display:flex;flex-direction:column;gap:2.4rem;padding-left:3.4rem;text-align:left;margin-top:2.4rem}.track{left:1.15rem;right:auto;top:.5rem;bottom:.5rem;width:.3rem;height:auto}.track .done{width:100%;height:57%;bottom:auto}.node{position:relative;left:auto!important;transform:none;width:auto}.node b{left:-2.1rem;top:1.4rem}.threshold{position:relative;left:auto;top:auto;height:auto;border-left:0;border-top:2px solid var(--sand);margin-left:-3.4rem;padding:.8rem 0 0 3.4rem}.threshold span,.threshold em{position:static;display:block;width:auto}.threshold em{margin-top:.3rem}.end{display:none}
[data-present] main{display:block}[data-present] .slide{min-height:100dvh}}
@media print{@page{size:13.333in 7.5in;margin:0}html{background:none}.bar,.gap,.tweak,.stage,.editor{display:none!important}.desk{box-shadow:0 0 0 1px #d8cbb8}.phone{box-shadow:0 0 0 .35em #211b16}.desk{--s:.5695!important}.phone{--s:.5385!important}.slide{width:13.333in;height:7.5in;margin:0;font-size:21px;break-after:page;-webkit-print-color-adjust:exact;print-color-adjust:exact}}`;
