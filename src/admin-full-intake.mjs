// Staff-only blank copy of the full intake. No submission, storage or external resources.
const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Massage intake form | Practice Admin</title><style>
:root{color-scheme:light;font:16px/1.55 system-ui,sans-serif;color:#292421;background:#f6f2eb}
*{box-sizing:border-box}main{max-width:660px;margin:clamp(18px,5vw,60px) auto;padding:0 clamp(16px,4vw,30px)}
h1{font:600 clamp(2rem,6vw,3.1rem)/1.1 Georgia,serif;margin:.4rem 0 .65rem}.kicker{font-size:.78rem;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:#6a5140}
p{margin:.5rem 0 1rem}fieldset{margin:1.5rem 0 1rem;border:0;border-top:1px solid #d8ccbf;padding:1rem 0 0}legend{padding:0 .5rem 0 0;font-weight:650}
canvas{width:100%;height:170px;display:block;touch-action:none;background:#fffdf9;border:1px solid #9b8472;border-radius:12px;cursor:crosshair}
.choose,.tools{display:flex;gap:.5rem;flex-wrap:wrap;margin:.75rem 0}.tools{justify-content:flex-end}
label{display:block}input[type="text"],input[type="email"],input[type="tel"]{width:100%;padding:12px;font:inherit;border:1px solid #9b8472;border-radius:8px;margin:.25rem 0 .75rem}
button{font:inherit;min-height:44px;border:1px solid #a18d7c;border-radius:999px;padding:8px 16px;background:transparent;color:#37291f;cursor:pointer}
button:disabled{opacity:.55;cursor:default}.primary,button[aria-pressed="true"]{background:#4b3526;color:#fffaf3;border-color:#4b3526}
button:focus-visible,canvas:focus-visible,input:focus-visible{outline:3px solid #905631;outline-offset:3px}
.muted{color:#63594f}.confirm{display:flex;gap:.65rem;align-items:flex-start;padding:.5rem 0 1rem}.confirm input{width:18px;height:18px;flex:none;margin:.2rem 0 0;accent-color:#4b3526}
#status{min-height:1.6rem;margin:.7rem 0} [hidden]{display:none!important}

 
body{background:#f4f0ea} main{max-width:640px;margin:1.5rem auto;padding:1.5rem 2rem;box-sizing:border-box} h1,h2{line-height:1.15} .lede{margin-top:.45rem}
.booking{border:1px solid #ded6cc;background:#f7f3ed;padding:.8rem 1rem;border-radius:10px;margin:1.1rem 0 1.75rem}.booking strong{display:block}.booking p{margin:.2rem 0 0}
main section{margin:1.7rem 0}.field{margin:1rem 0}.phases{padding-left:1.25rem;line-height:1.5}.phases li{margin:.35rem 0}.phases .threshold{list-style:none;margin-left:-1.25rem;padding:.5rem .75rem;border-left:3px solid #8b5035;background:#f5efe6}.field label{display:block;font-weight:600}.field textarea{box-sizing:border-box;width:100%;font:inherit;font-size:16px;line-height:1.45;background:#fff;color:inherit;border:1px solid #b1a498;border-radius:8px;padding:.65rem .75rem;margin-top:.35rem;resize:vertical;min-height:3.75rem}.field textarea:focus-visible,summary:focus-visible{outline:2px solid #684835;outline-offset:3px}
.policy-points{padding-left:1.25rem;margin:.7rem 0}.policy-points li{margin:.35rem 0} details{background:#faf7f2;border:1px solid #d8cdc0;border-radius:8px;padding:.15rem .8rem;margin:.7rem 0} details summary{cursor:pointer;font-weight:600;min-height:44px;box-sizing:border-box;padding:.65rem 0} details p{margin:.5rem 0 .85rem}.error{color:#903013;font-size:.9rem;margin:.3rem 0 0}.error-panel{border:1px solid #903013;border-radius:8px;padding:.65rem .8rem;margin-bottom:.55rem}.field [aria-invalid=true]{border:2px solid #903013}
@media(max-width:560px){main{margin:0 auto;border-radius:0;padding:1.1rem 1rem;width:100%} .choose{display:flex}.choose button{flex:1;min-height:44px}.test-actions button{min-height:44px}}

.question{font-weight:600;margin:0}.hint{font-size:.92rem;margin:.15rem 0 .5rem}.issue{margin:.9rem 0 1.2rem}.issue input[type="text"]{background:#fff;border-color:#b1a498}
.scale{border:0;margin:.15rem 0 0;padding:0;min-width:0}.scale legend{font-weight:500;font-size:.95rem;padding:0 0 .4rem}
.chips{display:grid;grid-template-columns:repeat(10,1fr);gap:5px}.chips label{position:relative;font-weight:500}.chips input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}
.chips span{display:grid;place-items:center;min-height:44px;border:1px solid #b1a498;border-radius:8px;background:#fff;font-variant-numeric:tabular-nums}
.chips input:checked+span{background:#4b3526;border-color:#4b3526;color:#fffaf3;font-weight:700}.chips input:focus-visible+span{outline:3px solid #905631;outline-offset:2px}
.ends{display:flex;justify-content:space-between;gap:1rem;font-size:.82rem;color:#63594f;margin:.35rem 0 0}.more{margin-top:0}
@media(max-width:480px){.chips{grid-template-columns:repeat(5,1fr)}}

.back{display:inline-block;color:inherit;margin:0 0 1.25rem}.identity{display:grid;grid-template-columns:1fr 1fr;gap:.75rem}.identity .wide{grid-column:1/-1}.print-value,.print-signature{display:none}.action-row{display:flex;justify-content:flex-end;margin:1rem 0 2rem}
@media(max-width:480px){.identity{grid-template-columns:1fr;gap:0}.action-row button{width:100%}}
@media print{
 :root,body{background:#fff;color:#000;font-size:10.5pt}main{max-width:none;margin:0;padding:0}
 .no-print,button,.field textarea,.identity input,.issue>input,#sample,.draw-help{display:none!important}
 .print-value,.print-signature{display:block;white-space:pre-wrap;overflow-wrap:anywhere;min-height:1.8rem;border-bottom:1px solid #777}
 .issue,.identity label,.policy-points,#draw-panel{break-inside:avoid}.chips{grid-template-columns:repeat(10,1fr)}.chips span{min-height:1.6rem;-webkit-print-color-adjust:exact;print-color-adjust:exact}
 .booking,details,canvas{background:#fff;border-color:#777}details{margin:.25rem 0}details summary{min-height:0;padding:.25rem 0;list-style:none}
 h1,h2{break-after:avoid} .field{margin:.5rem 0} canvas{height:84px}
}
</style></head><body><main id="intake"><a class="back no-print" href="/admin/intake-form">Back to Intake form</a>
<div class="kicker">Mason Palmer</div>
<h1>Massage intake form</h1>
<p class="lede no-print">Fill it out here or print a blank copy. This form does not save to a client profile.</p>
<div class="booking identity"><label>Client name<input type="text" maxlength="100" autocomplete="off"><span class="print-value" aria-hidden="true"></span></label><label>Appointment date<input type="text" maxlength="80" autocomplete="off"><span class="print-value" aria-hidden="true"></span></label></div>\n<section aria-labelledby="plan"><h2 id="plan">How your care works</h2>
<ol class="phases"><li><strong>Listen.</strong> Decrease pain and discomfort.</li><li><strong>Lengthen.</strong> Fix the root issue.</li><li class="threshold"><strong>The threshold.</strong> Pain often fades before the root issue is fixed. Stopping here is why pain comes back.</li><li><strong>Strengthen &amp; maintain.</strong> Build strength, then keep it with regular check-ins.</li></ol>
</section>
<section aria-labelledby="goals"><h2 id="goals">Goals &amp; outcomes</h2>
<p class="muted">Short answers are fine. They shape your session and your Plan of Care.</p>
<div class="field"><p class="question" id="issues-label">1. Where do you feel discomfort, and how strong has it been this past week?</p><p class="muted hint">Start with the one you most want help with. No discomfort? Skip to question 4.</p>
<div class="issue"><label for="area1">Main area</label><input id="area1" type="text" maxlength="120" autocomplete="off" placeholder="For example: low back, right side"><span class="print-value" aria-hidden="true"></span>
<fieldset class="scale"><legend>Average discomfort this past week</legend><div class="chips"><label><input type="radio" name="score1" value="1"><span>1</span></label><label><input type="radio" name="score1" value="2"><span>2</span></label><label><input type="radio" name="score1" value="3"><span>3</span></label><label><input type="radio" name="score1" value="4"><span>4</span></label><label><input type="radio" name="score1" value="5"><span>5</span></label><label><input type="radio" name="score1" value="6"><span>6</span></label><label><input type="radio" name="score1" value="7"><span>7</span></label><label><input type="radio" name="score1" value="8"><span>8</span></label><label><input type="radio" name="score1" value="9"><span>9</span></label><label><input type="radio" name="score1" value="10"><span>10</span></label></div><p class="ends"><span>1 · barely there</span><span>10 · worst you can imagine</span></p></fieldset></div>
<details class="more"><summary>Add another area</summary><div class="issue"><label for="area2">Second area</label><input id="area2" type="text" maxlength="120" autocomplete="off"><span class="print-value" aria-hidden="true"></span>
<fieldset class="scale"><legend>Average discomfort this past week</legend><div class="chips"><label><input type="radio" name="score2" value="1"><span>1</span></label><label><input type="radio" name="score2" value="2"><span>2</span></label><label><input type="radio" name="score2" value="3"><span>3</span></label><label><input type="radio" name="score2" value="4"><span>4</span></label><label><input type="radio" name="score2" value="5"><span>5</span></label><label><input type="radio" name="score2" value="6"><span>6</span></label><label><input type="radio" name="score2" value="7"><span>7</span></label><label><input type="radio" name="score2" value="8"><span>8</span></label><label><input type="radio" name="score2" value="9"><span>9</span></label><label><input type="radio" name="score2" value="10"><span>10</span></label></div><p class="ends"><span>1 · barely there</span><span>10 · worst you can imagine</span></p></fieldset></div><div class="issue"><label for="area3">Third area</label><input id="area3" type="text" maxlength="120" autocomplete="off"><span class="print-value" aria-hidden="true"></span>
<fieldset class="scale"><legend>Average discomfort this past week</legend><div class="chips"><label><input type="radio" name="score3" value="1"><span>1</span></label><label><input type="radio" name="score3" value="2"><span>2</span></label><label><input type="radio" name="score3" value="3"><span>3</span></label><label><input type="radio" name="score3" value="4"><span>4</span></label><label><input type="radio" name="score3" value="5"><span>5</span></label><label><input type="radio" name="score3" value="6"><span>6</span></label><label><input type="radio" name="score3" value="7"><span>7</span></label><label><input type="radio" name="score3" value="8"><span>8</span></label><label><input type="radio" name="score3" value="9"><span>9</span></label><label><input type="radio" name="score3" value="10"><span>10</span></label></div><p class="ends"><span>1 · barely there</span><span>10 · worst you can imagine</span></p></fieldset></div></details></div>
<div class="field"><label for="goal1">2. When did it start, and what makes it better or worse?</label><p class="muted hint" id="hint1">Include anything you’ve already tried.</p><textarea id="goal1" aria-describedby="hint1" rows="2" maxlength="1500"></textarea><span class="print-value" aria-hidden="true"></span></div>
<div class="field"><label for="goal2">3. What has it made harder, or stopped you from doing?</label><p class="muted hint" id="hint2">Work, sleep, exercise, family, anything you’ve been working around.</p><textarea id="goal2" aria-describedby="hint2" rows="2" maxlength="1500"></textarea><span class="print-value" aria-hidden="true"></span></div>
<div class="field"><label for="goal3">4. If your body felt its best 90 days from now, what would you do first?</label><textarea id="goal3" rows="2" maxlength="1500"></textarea><span class="print-value" aria-hidden="true"></span></div>
<div class="field"><label for="goal4">5. Why does that matter to you now?</label><textarea id="goal4" rows="2" maxlength="1500"></textarea><span class="print-value" aria-hidden="true"></span></div>
</section>
<section aria-labelledby="consent"><h2 id="consent">Consent to massage</h2>
<details id="agreement"><summary>Read the full consent and limited release</summary><p><strong>Consent to massage:</strong> I understand massage is voluntary. Before we begin, Mason will explain the proposed treatment, its potential benefits and risks, and my options, and give me a chance to ask questions. I can ask to change pressure or techniques, skip any area, or stop at any time. I’ll tell Mason about health changes relevant to the session.</p>
<p>I am choosing to receive massage therapy from Mason Palmer, LMT, for the appointment listed on this form. I understand that massage can cause temporary soreness, bruising, or aggravation of existing symptoms, and that serious injury can occur in rare cases. My individual risks may depend on my health and the techniques used. Before treatment, I can ask questions, decline any technique or area of treatment, request a change in pressure, or stop the session at any time.</p>
<p><strong>Assumption of risk and limited release.</strong> I voluntarily assume the inherent risks of the massage techniques explained to me that I choose to receive. I release Mason Palmer from claims arising solely from those inherent risks when the services are performed with reasonable care.</p>
<p>I agree to share health information relevant to my session to the best of my knowledge, tell Mason about relevant changes, and speak up if I feel discomfort or want the treatment changed or stopped. I have read this agreement and understand the limited release above.</p>
</details></section>
<section aria-labelledby="policy-heading"><h2 id="policy-heading">Cancellation, rescheduling &amp; refunds</h2>
<ul class="policy-points"><li><strong>Give at least 24 hours’ notice</strong> to change or cancel without a fee.</li><li><strong>Late cancellations and no-shows are charged in full.</strong> Last-minute cancellations aren’t refunded or credited.</li><li><strong>More than 20 minutes late?</strong> You’ll be asked to reschedule and charged a cancellation fee.</li></ul>
<details><summary>Read the full policy</summary>

<p>Mason Palmer has a 24 hour cancellation policy. <strong>If you need to change or cancel your appointment, you must notify us at least 24 hours in advance to avoid a cancellation fee</strong>. We love you: please don’t ghost us! Clients who no-show or late cancel will be charged in full. Last-minute cancellations cannot be refunded or used as credit.</p>
<p>Please note that arriving late to your session may result in a shorter appointment so as to not penalize the clients booking after you. Clients who are over 20 minutes late will be asked to reschedule their appointment, and will be charged a cancellation fee.</p>
</details></section>
<section aria-labelledby="sign"><h2 id="sign" tabindex="-1">Sign the release</h2>
<p class="muted">Draw your signature below or choose Type instead.</p><div class="choose" role="group" aria-label="Signature method"><button id="draw" type="button" aria-pressed="true">Draw</button><button id="type" type="button" aria-pressed="false">Type instead</button></div>
<div id="draw-panel">
  <canvas id="pad" aria-label="Draw your signature here" aria-describedby="draw-help">Use the Type instead button to enter a typed signature.</canvas>
  <div class="tools"><button type="button" id="undo" disabled>Undo</button><button type="button" id="clear" disabled>Clear</button></div>
  <p class="muted no-print" id="draw-help">Keyboard only? Choose Type instead.</p>
</div>
<label for="sample" id="type-panel" hidden>Type your name<input id="sample" type="text" autocomplete="off" maxlength="100"><span id="printed-signature" class="print-signature" aria-hidden="true"></span></label>

<label class="confirm"><input id="intent" type="checkbox" autocomplete="off"> <span>I have read the consent and limited release above and intend this mark to be my signature.</span></label>
</section><div class="action-row no-print"><button id="print" class="primary" type="button">Print form</button></div>
<noscript><p>JavaScript is required to draw a signature or print a filled copy. You can use your browser to print a blank copy.</p></noscript></main><script>"use strict";
const $=id=>document.getElementById(id), canvas=$("pad"), context=canvas.getContext("2d"), typed=$("sample");
const undo=$("undo"), clear=$("clear"), intent=$("intent");
const strokes=[];let running=null, pointer=null, mode="draw";
function controls(){undo.disabled=clear.disabled=!strokes.length;}
function redraw(){
 if(!context||mode!=="draw")return;
 const rect=canvas.getBoundingClientRect(); if(!rect.width||!rect.height)return;
 const dp=Math.min(3,devicePixelRatio||1);
 canvas.width=Math.max(1,Math.round(rect.width*dp));canvas.height=Math.max(1,Math.round(rect.height*dp));
 const w=canvas.width/dp,h=canvas.height/dp;
 context.setTransform(dp,0,0,dp,0,0);context.lineCap="round";context.lineJoin="round";context.lineWidth=2.4;context.strokeStyle="#322820";
 for(const stroke of strokes){
  if(stroke.length<2)continue;
  context.beginPath();context.moveTo(stroke[0][0]*w,stroke[0][1]*h);
  for(const [x,y] of stroke.slice(1))context.lineTo(x*w,y*h);
  context.stroke();
 }
}
function point(e){
 const r=canvas.getBoundingClientRect(),limit=x=>Math.max(0,Math.min(1,x));
 return [limit((e.clientX-r.left)/r.width),limit((e.clientY-r.top)/r.height)];
}
canvas.addEventListener("pointerdown",e=>{
 if(pointer!==null||(e.pointerType==="mouse"&&e.button!==0)||!context)return;
 e.preventDefault();intent.checked=false;pointer=e.pointerId;running=[point(e)];strokes.push(running);
 canvas.setPointerCapture(pointer);controls();
});
canvas.addEventListener("pointermove",e=>{
 if(pointer!==e.pointerId||!running)return;
 const [x,y]=point(e), [lx,ly]=running.at(-1);
 if(Math.hypot(x-lx,y-ly)<.002||running.length>=2000)return;
 running.push([x,y]);redraw();controls();
});
function end(e,cancelled=false){
 if(pointer!==e.pointerId)return;
 if(cancelled||running.length<=1)strokes.pop();
 running=null;pointer=null;redraw();controls();
}
canvas.addEventListener("pointerup",e=>end(e));
canvas.addEventListener("pointercancel",e=>end(e,true));
canvas.addEventListener("lostpointercapture",e=>end(e,true));
undo.onclick=()=>{if(pointer===null){strokes.pop();intent.checked=false;redraw();controls();}};
clear.onclick=()=>{if(pointer===null){strokes.length=0;intent.checked=false;redraw();controls();}};
function choose(next){mode=next;$("draw").setAttribute("aria-pressed",next==="draw");$("type").setAttribute("aria-pressed",next==="type");$("draw-panel").hidden=next!=="draw";$("type-panel").hidden=next!=="type";intent.checked=false;if(next==="type")typed.focus();else redraw();controls();}
$("draw").onclick=()=>choose("draw");$("type").onclick=()=>choose("type");


const scores=[...document.querySelectorAll(".chips input")];
// Tapping a chosen score again clears it.
scores.forEach(el=>{let was=false;el.parentNode.addEventListener("pointerdown",()=>{was=el.checked;});el.addEventListener("click",()=>{if(was)el.checked=false;was=false;});});
const fields=[...document.querySelectorAll(".identity input,.issue>input,.field textarea")];
typed.addEventListener("input",()=>{intent.checked=false;});
addEventListener("pagehide",()=>{
 [...fields,typed].forEach(el=>{el.value="";});scores.forEach(el=>{el.checked=false;});
 document.querySelectorAll(".print-value,.print-signature").forEach(el=>{el.textContent="";});
 intent.checked=false;strokes.length=0;running=null;pointer=null;redraw();controls();
});
let openBefore=null;
function preparePrint(){
 fields.forEach(el=>{if(el.nextElementSibling)el.nextElementSibling.textContent=el.value;});
 $("printed-signature").textContent=typed.value;
 if(!openBefore){openBefore=[...document.querySelectorAll("details")].map(el=>[el,el.open]);}
 openBefore.forEach(([el])=>{el.open=true;});
}
addEventListener("beforeprint",preparePrint);
addEventListener("afterprint",()=>{openBefore?.forEach(([el,open])=>{el.open=open;});openBefore=null;redraw();});
$("print").onclick=()=>window.print();
$("agreement").open=matchMedia("(min-width: 561px)").matches;
new ResizeObserver(redraw).observe(canvas);controls();
</script></body></html>`;
const publicScript=`
const form=$("public-intake"), save=$("save-intake"), status=$("status");
let submissionId=null, pending=false;
form.addEventListener("submit",async e=>{
 e.preventDefault();
 if(pending)return;
 const say=(message,focus=true)=>{status.textContent=message;if(focus)status.focus();};
 if(!intent.checked){say("Check the consent box before submitting.");intent.focus();return;}
 const signature={mode,value:mode==="type"?typed.value.trim():strokes.map(line=>line.map(p=>p.map(x=>Math.round(x*1000))))};
 if(!signature.value.length||(mode==="draw"&&(pointer!==null||strokes.length>80||strokes.reduce((n,l)=>n+l.length,0)>2500))){
  say("Add a signature. If drawing isn’t working, choose Type instead.");return;
 }
 submissionId ||= crypto.randomUUID();
 const body={id:submissionId,version:3,agreed:true,signature,name:$("client-name").value,email:$("client-email").value,phone:$("client-phone").value,date:"",company:$("check-company").value,issues:[1,2,3].map(n=>({area:$("area"+n).value,score:Number(document.querySelector("input[name=score"+n+"]:checked")?.value)||null})),goals:[1,2,3,4].map(x=>$("goal"+x).value)};
 pending=true;save.disabled=true;say("Submitting…",false);
 try{
  const r=await fetch("/api/intake",{method:"POST",credentials:"omit",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const result=await r.json();
  if(!r.ok||!result.ok){say(result.error||"Couldn’t save. Please try again.");return;}
  form.reset();strokes.length=0;redraw();controls();form.hidden=true;
  $("intake-done").hidden=false;$("intake-done").focus();
 }catch{say("Couldn’t confirm submission. Your answers are still here. Please try again.");}
 finally{pending=false;save.disabled=false;}
});`;
function publicHtml(){
 return html.replace("Massage intake form | Practice Admin","Massage intake form | Mason Palmer")
  .replace(/<a class="back no-print".*?<\/a>/,"")
  .replace("Fill it out here or print a blank copy. This form does not save to a client profile.","Fill this out before your visit. Your answers go to Mason’s practice. Use the same contact details you used to book.")
  .replace('<div class="booking identity">','<form id="public-intake" autocomplete="off"><div class="booking identity">')
  .replace('Client name<input type="text" maxlength="100" autocomplete="off">','Full name<input id="client-name" type="text" maxlength="100" autocomplete="name" required>')
  .replace(/<label>Appointment date<input[^>]*><span[^>]*><\/span><\/label>/,"")
  .replace('<label>Full name','<label class="wide">Full name')
  .replace('</div>\n<section aria-labelledby="plan">','<label>Email<input id="client-email" type="email" maxlength="254" autocomplete="email" required></label><label>Phone<input id="client-phone" type="tel" maxlength="30" autocomplete="tel" required></label><label hidden>Leave blank<input id="check-company" tabindex="-1" autocomplete="off"></label></div>\n<section aria-labelledby="plan">')
  .replace('<div class="action-row no-print"><button id="print" class="primary" type="button">Print form</button></div>','<p id="status" role="status" tabindex="-1"></p><div class="action-row no-print"><button id="save-intake" class="primary" type="submit">Submit intake form</button></div></form><section id="intake-done" tabindex="-1" hidden><h2>Intake received</h2><p>Thank you. Your form was sent to the practice.</p></section>')
  .replace("JavaScript is required to draw a signature or print a filled copy. You can use your browser to print a blank copy.","Turn on JavaScript or contact Mason for a paper form.")
  .replace('$("print").onclick=()=>window.print();',publicScript);

}
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
// The same form clients get, filled with the contact details on file. It posts
// back to its own admin URL, which names the appointment.
function clientHtml(client){
 const fill=(page,id,value)=>page.replace('<input id="'+id+'"',()=>'<input id="'+id+'" value="'+esc(value)+'"');
 return fill(fill(fill(publicHtml(),"client-name",client.name),"client-email",client.email),"client-phone",client.phone)
  .replace('fetch("/api/intake",{method:"POST",credentials:"omit"','fetch(location.href,{method:"POST",credentials:"same-origin"');
}
export function fullIntakeBlank(req,{publicForm=false,client=null}={}) {
 return new Response(req.method==="HEAD"?null:client?clientHtml(client):publicForm?publicHtml():html,{headers:{
  "Content-Type":"text/html; charset=utf-8",
  "Cache-Control":"private, no-store",
  "Content-Security-Policy":(publicForm||client?"connect-src 'self'; ":"")+"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options":"nosniff",
  "Referrer-Policy":"no-referrer",
  "X-Robots-Tag":"noindex, nofollow",
 }});
}
