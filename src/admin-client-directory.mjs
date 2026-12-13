import {contactLink} from "./admin-communications.mjs";
import {renderPhoneEditor} from "./admin-client-phone.mjs";
const pageSize=30;
const maxPage=100000;
const path="/admin/clients";
const profileId=/^[A-Za-z0-9_-]{1,128}$/;
const run=async(db,sql,...values)=>(await db.prepare(sql).bind(...values).run()).results||[];
const usePage=raw=>/^\d{1,6}$/.test(raw||"")?Math.max(1,Math.min(maxPage,Number(raw))):1;

export async function loadAdminClientDirectory(db,{query="",page=1,now=new Date(),communication=false}={}){
  const q=String(query).normalize("NFC").slice(0,100).trim();
  const needle=q.toLowerCase();
  const [{total}= {total:0}]=await run(db,`SELECT COUNT(*) AS total FROM clients c
    WHERE ?='' OR instr(lower(c.name),?)>0 OR instr(lower(c.email),?)>0`,needle,needle,needle);
  const pages=Math.max(1,Math.min(maxPage,Math.ceil(total/pageSize)));
  const current=Math.min(pages,usePage(String(page)));
  const schema=await run(db,`SELECT name FROM sqlite_schema WHERE type='table' AND name IN ('practice_bookings','practice_manual_visits','practice_booking_sms_consent','practice_checkout_leads','practice_client_phones')`);
  const tables=new Set(schema.map(x=>x.name));
  const has=t=>tables.has(t);
  const bookings=has("practice_bookings");
  const paidColumns=bookings?await run(db,"PRAGMA table_info(practice_bookings)"):[];
  const canceled=paidColumns.some(x=>x.name==="cancelled_at")?"AND b.cancelled_at IS NULL":"";
  const rows=[];
  if (bookings) rows.push(`SELECT b.client_id,datetime(b.starts_at) AS visit_at FROM practice_bookings b
    JOIN selected c ON c.id=b.client_id WHERE b.calendar_status='confirmed' ${canceled}`);
  if (has("practice_manual_visits")) rows.push(`SELECT v.client_id,datetime(v.starts_at) AS visit_at FROM practice_manual_visits v
    JOIN selected c ON c.id=v.client_id WHERE v.state='confirmed'`);
  const visits=rows.join(" UNION ALL ")||"SELECT NULL AS client_id,NULL AS visit_at WHERE 0";
  const smsPhone=bookings&&has("practice_booking_sms_consent")?`(SELECT s.phone_e164 FROM practice_booking_sms_consent s
     JOIN practice_bookings b ON b.id=s.booking_id WHERE b.client_id=c.id
     ORDER BY s.consented_at DESC,s.booking_id DESC LIMIT 1)`:"NULL";
  const manualCols=communication&&has("practice_manual_visits")?await run(db,"PRAGMA table_info(practice_manual_visits)"):[];
  const manualPhone=manualCols.some(x=>x.name==="phone_e164")?`(SELECT m.phone_e164 FROM practice_manual_visits m WHERE m.client_id=c.id AND m.phone_e164 IS NOT NULL ORDER BY m.starts_at DESC LIMIT 1)`:"NULL";
  const paidPhone=communication&&has("practice_checkout_leads")?`(SELECT l.phone FROM practice_checkout_leads l JOIN purchases p ON p.stripe_session_id=l.stripe_session_id WHERE p.client_id=c.id AND l.phone!='' ORDER BY l.created_at DESC LIMIT 1)`:"NULL";
  const fallback=communication?`COALESCE(${manualPhone},${smsPhone},${paidPhone})`:smsPhone;
  const overrides=has("practice_client_phones");
  const phone=overrides?`COALESCE(cp.phone,${fallback})`:fallback;
  const clients=await run(db,`WITH selected AS (SELECT c.id,c.name,c.email FROM clients c
      WHERE ?='' OR instr(lower(c.name),?)>0 OR instr(lower(c.email),?)>0
      ORDER BY lower(c.name),lower(c.email),c.id LIMIT ? OFFSET ?),
    visits AS (${visits}), summaries AS (
      SELECT client_id,COUNT(*) AS visits,MAX(CASE WHEN visit_at<datetime(?) THEN visit_at END) AS last_visit,
        MIN(CASE WHEN visit_at>=datetime(?) THEN visit_at END) AS next_visit
      FROM visits GROUP BY client_id)
    SELECT c.id,c.name,c.email,${phone} AS phone,${overrides?"COALESCE(cp.revision,0)":"0"} AS phone_revision,COALESCE(v.visits,0) AS visits,v.last_visit,v.next_visit
    FROM selected c LEFT JOIN summaries v ON v.client_id=c.id ${overrides?"LEFT JOIN practice_client_phones cp ON cp.client_id=c.id":""}
    ORDER BY lower(c.name),lower(c.email),c.id`,needle,needle,needle,pageSize,(current-1)*pageSize,now.toISOString(),now.toISOString());
  return {q,total,pages,page:current,clients};
}

export async function renderAdminClientDirectory(req,db,{escape,formatDate,communication=false}){
  const params=req.method==="POST"?(await req.formData()):new URL(req.url).searchParams;
  const {q,total,page,pages,clients}=await loadAdminClientDirectory(db,{query:params.get("q")||"",page:params.get("page"),communication});
  const link=n=>{
    const p=new URLSearchParams();
    if(q)p.set("q",q);
    if(n>1)p.set("page",n);
    return escape(path+(p.size?"?"+p.toString():""));
  };
  const paging=(n,label,rel)=>q
    ? `<form class="inline" action="${path}" method="post" style="display:inline"><input type="hidden" name="q" value="${escape(q)}"><button name="page" value="${n}">${label}</button></form>`
    : `<a rel="${rel}" href="${link(n)}">${label}</a>`;
  const localDate=val=>val?escape(formatDate(val.replace(" ","T")+"Z")):"—";
  const directory=`<div class="table-scroll" role="region" aria-label="Client directory" tabindex="0"><table>
    <thead><tr>${["Name","Email","Phone","Visits","Last visit","Next visit"].map(x=>`<th scope="col">${x}</th>`).join("")}</tr></thead>
    <tbody>${clients.length?clients.map(x=>`<tr><th scope="row">${profileId.test(x.id)?`<a href="${path}/${encodeURIComponent(x.id)}">${escape(x.name||"Unnamed client")}</a>`:escape(x.name||"Unnamed client")}</th>
      <td>${communication?contactLink("client",x.id,x.email,"email"):escape(x.email||"—")}</td><td>${renderPhoneEditor(x,escape,communication&&profileId.test(x.id)?`<a class="client-phone-call" aria-label="Call ${escape(x.name||"client")}" href="/admin/contact?kind=client&amp;id=${encodeURIComponent(x.id)}&amp;tab=call"${x.phone?"":" hidden"}>Call</a>`:"")}</td><td>${escape(x.visits)}</td><td>${localDate(x.last_visit)}</td><td>${localDate(x.next_visit)}</td></tr>`).join(""):`<tr><td colspan="6">${q?"No clients match that search.":"No clients are recorded yet."}</td></tr>`}</tbody></table></div>`;
  return `<section class="client-section" data-client-directory-page="${escape(page)}"><h1>Clients</h1>
    <form action="${path}" method="post"><label for="client-query">Search by name or email</label>
    <input id="client-query" name="q" value="${escape(q)}" maxlength="100" type="search"><button>Search</button>${q?` <a href="${path}">Clear search</a>`:""}</form>
    <p class="muted">${escape(total)} ${total===1?"client":"clients"} · Visits count confirmed appointments, excluding cancellations.</p>
    ${directory}${pages>1?`<nav aria-label="Client pages">${page>1?`${paging(page-1,"Previous","prev")} · `:""} Page ${page} of ${pages}${page<pages?` · ${paging(page+1,"Next","next")}`:""}</nav>`:""}
    </section>`;
}
