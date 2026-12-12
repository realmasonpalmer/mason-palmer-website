const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const count=n=>Number.isSafeInteger(n)&&n>=0?new Intl.NumberFormat("en-US").format(n):"—";
const emailKinds=new Set(["CRM email","Booking confirmation","Cancellation notice","Refund notice","Reschedule notice","Gift card email","Referral invite"]);
const emailType=k=>emailKinds.has(k)?k:"Practice email";
export const trackingViewCss=`
 .email-report{max-width:65rem}.email-report .report-header{display:flex;flex-wrap:wrap;align-items:end;justify-content:space-between;gap:.75rem}
 .email-report .report-tabs{display:flex;gap:.4rem;flex-wrap:wrap}.email-report .report-tabs a{display:inline-flex;align-items:center;min-height:44px;padding:.4rem .9rem;border:1px solid #ddd2c1;border-radius:.55rem;text-decoration:none}
 .email-report .report-tabs a[aria-current]{background:#292621;border-color:#292621;color:#fffdf5}
 .email-report .report-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.6rem;padding:0}
 .email-report .report-metrics div{background:#fffdf8;border:1px solid #e3d9c8;border-radius:.8rem;padding:.8rem 1rem}
 .email-report .report-metrics dt{font-size:.85rem;color:#654f3d}.email-report .report-metrics dd{margin:0;font-size:clamp(1.5rem,3vw,2.3rem);font-weight:670}
 .email-report .report-metrics small{display:block;font-size:.72rem;font-weight:500;color:#655b51}.email-report .report-status{border-left:3px solid #ab8d64;padding:.25rem .7rem}
 .email-report summary{cursor:pointer;min-height:44px;display:list-item;padding:.5rem 0;color:#5c452c}
 @media(max-width:560px){.email-report .report-metrics{gap:.35rem}.email-report .report-metrics div{padding:.55rem .45rem}.email-report .report-metrics dt{font-size:.78rem}}
`;
export function renderEmailTracking({data,days=30,configured=false,activeEvents=false,when}={}){
 const range=[7,30,90].map(n=>'<a href="/admin/automations/email-tracking?days='+n+'"'+(n===days?' aria-current="page"':'')+'>'+n+' days</a>').join("");
 const ready=data?.status==="ready", signals=ready&&(activeEvents||data.openEvents>0||data.clickEvents>0);
 const status=!ready?"Email tracking data is unavailable right now.":!configured?"Webhook not connected. Open and click counts aren’t available yet.":!signals?"Connected to receive webhooks. No engagement signal has been verified yet.":"";
 const one=(label,value,detail="")=>'<div><dt>'+label+'</dt><dd>'+value+(detail?'<small>'+detail+'</small>':'')+'</dd></div>';
 const send=ready?count(data.sent):"—";
 const open=signals?count(data.opened):"—";
 const click=signals?count(data.clicked):"—";
 const rows=signals&&Array.isArray(data.rows)?data.rows.filter(r=>r.opens||r.clicks).slice(0,30):[];
 return `<div class="email-report">
 <header class="report-header"><h1>Email tracking</h1><nav class="report-tabs" aria-label="Reporting window">${range}</nav></header>
 <dl class="report-metrics">${one("Sent",send)}${one("Opened",open)}${one("Clicked",click)}</dl>
 ${status?'<p class="report-status" role="status">'+status+'</p>':""}
 <p class="muted">Counts are per sent email, not unique people. Some sends may not have tracking. Image proxies and link scanners can inflate engagement.</p>
 ${rows.length?'<details><summary>Recent activity</summary><div class="table-scroll"><table aria-label="Recent tracked email activity"><thead><tr><th>Sent</th><th>Email type</th><th>Opens</th><th>Clicks</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+esc(typeof when==="function"?when(r.sentAt):"")+'</td><td>'+esc(emailType(r.kind))+'</td><td>'+count(r.opens)+'</td><td>'+count(r.clicks)+'</td></tr>').join("")+'</tbody></table></div></details>':""}
 <details><summary>Set up tracking</summary><ol><li>In Resend, enable open and click tracking on the intended outreach sending domain. This setting applies to that domain, not one sequence.</li><li>Add a webhook for <code>email.opened</code> and <code>email.clicked</code> at <code>https://masonpalmer.co/api/resend/tracking</code>.</li><li>Store the webhook signing secret in the website Worker as <code>RESEND_TRACKING_WEBHOOK_SECRET</code>.</li></ol><p>These settings don’t activate or send any sequence.</p></details>
 </div>`;
}
