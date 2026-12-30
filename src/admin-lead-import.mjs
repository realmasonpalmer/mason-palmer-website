import {signAdminForm,verifyAdminForm,safeAdminPost} from "./admin-action-forms.mjs";
import {leadUrl,facebookUrl} from "./admin-lead-pipelines.mjs";
import {IMPORT_SOURCE} from "./admin-social-leads.mjs";
// Import a list of leads from a CSV file or pasted rows. Preview first, then
// confirm. Each row needs an email or a phone number; everything else is optional.
// Existing leads are never changed and nothing is sent.
export const leadImportPath="/admin/leads/import";
// There is no limit on the number of leads. The size guard only keeps one request
// inside the Worker's memory; it is far above any normal contact list.
const MAX_TEXT=2_500_000,MAX_BODY=10_000_000,LOOKUP_CHUNK=5000,SAVE_CHUNK=1000,PREVIEW_ROWS=300;
const chunks=(list,size)=>Array.from({length:Math.ceil(list.length/size)},(_,i)=>list.slice(i*size,(i+1)*size));
const TYPES={
 b2c:{label:"People (B2C)",source:IMPORT_SOURCE,home:leadUrl("b2c")},
 facebook:{label:"Facebook leads",source:"admin-facebook",home:facebookUrl("list")},
 b2b:{label:"Businesses (B2B)",home:leadUrl("b2b")},
};
const e=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const EMAIL=/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const text=v=>String(v??"").replace(/[\u0000-\u001f\u007f]+/g," ").replace(/\s+/g," ").trim();
const digits=v=>String(v||"").replace(/\D/g,"").replace(/^1(?=\d{10}$)/,"");

// Browsers submit textarea line breaks as CRLF, so normalize before hashing.
export const importText=v=>String(v??"").replace(/^\uFEFF/,"").replace(/\r\n?/g,"\n").replace(/^\n+|\n+$/g,"");

export function parseRows(input){
 const first=input.split("\n",1)[0].replace(/"[^"]*"/g,"");
 const count=c=>first.split(c).length-1;
 const sep=["\t",",",";"].reduce((best,c)=>count(c)>count(best)?c:best);
 const rows=[];let row=[],cell="",quoted=false,line=1,start=1;
 const endRow=()=>{row.push(cell);if(row.some(x=>x.trim()))rows.push({line:start,cells:row});row=[];cell="";};
 for(let i=0;i<input.length;i++){
  const c=input[i];
  if(c==="\n")line++;
  if(quoted){
   if(c!=='"')cell+=c;
   else if(input[i+1]==='"'){cell+='"';i++;}
   else quoted=false;
  }else if(c==='"'&&!cell.trim()){quoted=true;cell="";}
  else if(c===sep){row.push(cell);cell="";}
  else if(c==="\n"){endRow();start=line;}
  else cell+=c;
 }
 endRow();
 return rows;
}

// Covers plain spreadsheets plus Google Contacts and Facebook lead exports.
const HEADERS=[
 ["first",/^(first|given)( name)?$/],["last",/^(last|family|sur) ?(name)?$/],
 ["name",/^((full|contact|client|customer|lead) ?)?name$|^(contact|client|lead)$/],
 ["email",/^(primary |work |personal |home )?e ?mail( address)?( 1)?( value)?$/],
 ["phone",/^(primary |work |home |mobile |cell )?(phone|telephone|tel|mobile|cell)( phone)?( number| no)?( 1)?( value)?$/],
 ["company",/^(company|business|organi[sz]ation)( name)?$/],
];
const headerKey=v=>{const h=text(v).toLowerCase().replace(/[^a-z0-9]+/g," ").trim();return HEADERS.find(([,re])=>re.test(h))?.[0]||"";};
// Google Contacts joins several values with ":::"; Facebook prefixes phones with "p:".
const single=v=>text(String(v??"").split(":::")[0]);
const phoneText=v=>single(v).replace(/^(p|tel):\s*/i,"").replace(/\.0$/,"").replace(/\s*(?:x|ext\.?)\s*\d+$/i,"");
const emailText=v=>single(v).replace(/^mailto:/i,"").toLowerCase();

// A pasted line with no separators, such as "Pat Chen 503-555-0125".
const loose=line=>{
 const parts=[];
 const rest=line.replace(/[^\s@<>,;]+@[^\s@<>,;]+/,m=>{parts.push(m);return " ";}).replace(/[+(]?\d[\d(). -]{5,}\d/,m=>{parts.push(m);return " ";});
 return [...parts,rest.replace(/^[\s<>|:–—-]+|[\s<>|:–—-]+$/g,"")];
};

export function readLeads(input,type,phoneParser){
 const rows=parseRows(importText(input));
 if(!rows.length)return {leads:[],ignored:[]};
 const keys=rows[0].cells.map(headerKey);
 const isData=v=>EMAIL.test(emailText(v))||Boolean(phoneParser(phoneText(v)));
 const headed=keys.some(Boolean)&&!rows[0].cells.some(isData);
 const ignored=headed?rows[0].cells.filter((v,i)=>!keys[i]&&text(v)).map(text):[];
 const leads=(headed?rows.slice(1):rows).map(({line,cells})=>{
  const raw={};
  if(headed)cells.forEach((v,i)=>{if(keys[i]&&!raw[keys[i]]&&text(v))raw[keys[i]]=v;});
  else{
   const words=[];
   for(const v of cells.length>1?cells:loose(cells[0])){
    if(!text(v))continue;
    if(!raw.email&&v.includes("@"))raw.email=v;
    else if(!raw.phone&&/^[+(]?\d[\d(). -]{5,}/.test(phoneText(v)))raw.phone=v;
    else words.push(text(v));
   }
   if(type==="b2b")[raw.name,raw.company]=words;
   else raw.name=words.length>1&&!/\s/.test(words[0]+words[1])?words[0]+" "+words[1]:words[0];
  }
  const email=emailText(raw.email),phoneRaw=phoneText(raw.phone),phone=phoneRaw?phoneParser(phoneRaw)||"":"";
  const goodEmail=email.length<=120&&EMAIL.test(email)?email:"";
  const name=(text(raw.name)||[text(raw.first),text(raw.last)].filter(Boolean).join(" ")).slice(0,80).trim();
  const company=type==="b2b"?text(raw.company).slice(0,120).trim():"";
  const notes=[];
  if(email&&!goodEmail)notes.push("email isn’t valid: "+email.slice(0,60));
  if(phoneRaw&&!phone)notes.push("phone isn’t valid: "+phoneRaw.slice(0,40));
  const lead={line,name,company,email:goodEmail,phone,notes,status:"ready"};
  if(!goodEmail&&!phone){lead.status="invalid";if(!notes.length)notes.push("no email or phone number");}
  return lead;
 });
 return {leads,ignored};
}

// Same email is the same lead. A shared phone is too, unless the emails differ
// (a household); businesses share main lines, so there a different name also counts.
const same=(a,b,type)=>{
 if(a.email&&b.email&&a.email===b.email)return true;
 const names=a.name.toLowerCase()===b.name.toLowerCase();
 if(a.phone&&b.phone&&digits(a.phone)===digits(b.phone)&&!(a.email&&b.email)&&!(type==="b2b"&&a.name&&b.name&&!names))return true;
 return type==="b2b"&&Boolean(a.name&&a.company)&&names&&a.company.toLowerCase()===b.company.toLowerCase();
};
export async function markDuplicates(db,leads,type){
 const ready=leads.filter(l=>l.status==="ready");
 if(!ready.length)return leads;
 const b2b=type==="b2b",table=b2b?"practice_business_leads":"practice_checkout_leads",company=b2b?"company":"''";
 const plain="REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(phone,'+',''),'(',''),')',''),' ',''),'-',''),'.','')";
 // Index by each thing that can match, so a long list isn't compared pair by pair.
 const seen=new Map(),keys=l=>[l.email&&"e:"+l.email,l.phone&&"p:"+digits(l.phone),b2b&&l.name&&l.company&&"n:"+JSON.stringify([l.name.toLowerCase(),l.company.toLowerCase()])].filter(Boolean);
 const remember=(l,existing)=>{for(const k of keys(l)){if(!seen.has(k))seen.set(k,[]);seen.get(k).push({l,existing});}};
 for(const part of chunks(ready,LOOKUP_CHUNK)){
 const phones=part.flatMap(l=>l.phone?[digits(l.phone),"1"+digits(l.phone)]:[]);
 const {results=[]}=await db.prepare(`SELECT name,${company} AS company,email,phone FROM ${table}
  WHERE lower(trim(email)) IN (SELECT value FROM json_each(?)) OR ${plain} IN (SELECT value FROM json_each(?))
  ${b2b?"OR lower(trim(company)) IN (SELECT value FROM json_each(?))":""}`)
  .bind(JSON.stringify(part.map(l=>l.email).filter(Boolean)),JSON.stringify(phones),...(b2b?[JSON.stringify(part.map(l=>l.company.toLowerCase()).filter(Boolean))]:[])).all();
 for(const x of results)remember({name:text(x.name),company:text(x.company),email:text(x.email).toLowerCase(),phone:x.phone||""},true);
 }
 for(const l of ready){
  const hits=keys(l).flatMap(k=>(seen.get(k)||[]).filter(s=>same(l,s.l,type)));
  if(!hits.length){remember(l,false);continue;}
  l.status="duplicate";l.notes.push(hits.some(h=>h.existing)?"already in your leads":"repeated in this list");
 }
 return leads;
}

const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
const sha=async v=>hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v)));
// One ID per form and line, so submitting the same form twice cannot add twice.
async function rowId(batch,line){
 const h=await sha(batch+":"+line);
 return [h.slice(0,8),h.slice(8,12),"4"+h.slice(13,16),"8"+h.slice(17,20),h.slice(20,32)].join("-");
}
export async function saveLeads(db,leads,type,batch){
 const toRow=async l=>{
  // Without a name, show the best thing we have. Greetings treat these as "there".
  const name=l.name||(l.company?"General business contact":l.email||l.phone),cut=l.name.indexOf(" ");
  return {id:await rowId(batch,l.line),name,company:l.company,email:l.email,phone:l.phone,
   first:cut<0?l.name:l.name.slice(0,cut),last:cut<0?"":l.name.slice(cut+1)};
 };
 const col=k=>"json_extract(value,'$."+k+"')",cols=(...keys)=>keys.map(col).join(",");
 const sql=type==="b2b"
  ?`INSERT INTO practice_business_leads(id,name,company,email,phone) SELECT ${cols("id","name","company","email","phone")} FROM json_each(?) WHERE true ON CONFLICT(id) DO NOTHING`
  :`INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone,entry_cta,entry_plan,first_name,last_name)
   SELECT ${col("id")},'browse','',${cols("name","email","phone")},?,'browse',${cols("first","last")} FROM json_each(?) WHERE true ON CONFLICT(id) DO NOTHING`;
 const args=type==="b2b"?[]:[TYPES[type].source];
 let added=0;
 for(const part of chunks(leads.filter(l=>l.status==="ready"),SAVE_CHUNK)){
  const rows=await Promise.all(part.map(toRow));
  added+=Number((await db.prepare(sql).bind(...args,JSON.stringify(rows)).run()).meta?.changes||0);
 }
 return added;
}

export const leadImportScript=`(()=>{
const file=document.querySelector("[data-import-file]"),box=document.querySelector("[data-import-text]"),note=document.querySelector("[data-import-note]");
if(!file||!box)return;
file.closest("[data-import-picker]").hidden=false;
file.addEventListener("change",async()=>{
 const f=file.files[0];if(!f)return;
 note.textContent="";
 if(/\\.(xlsx?|numbers|ods|pdf)$/i.test(f.name)){note.textContent="Save that file as CSV first, then choose it here.";file.value="";return;}
 if(f.size>${MAX_TEXT*2}){note.textContent="That file is too big to load at once. Split it into smaller files.";file.value="";return;}
 try{
  const bytes=new Uint8Array(await f.arrayBuffer());
  let type=bytes[0]===255&&bytes[1]===254?"utf-16le":bytes[0]===254&&bytes[1]===255?"utf-16be":"utf-8",out;
  try{out=new TextDecoder(type,{fatal:true}).decode(bytes);}catch{out=new TextDecoder("windows-1252").decode(bytes);}
  box.value=out;note.textContent=f.name+" loaded. Select Preview to check it.";
 }catch{note.textContent="Could not read that file. Paste the rows instead.";}
});
})();`;
const css=`.import-form textarea{width:100%;min-height:11rem;font:.9rem/1.5 ui-monospace,monospace;box-sizing:border-box}.import-form label,.import-form fieldset label{display:block;margin:.35rem 0}.import-form fieldset{border:1px solid #ded7ca;border-radius:9px;margin:0 0 1rem;padding:.6rem 1rem}.import-form [hidden]{display:none}
.import-counts{display:flex;gap:.5rem 1.5rem;flex-wrap:wrap;list-style:none;padding:0}.import-counts strong{font-size:1.3rem}.import-actions{display:flex;gap:1rem;align-items:center;flex-wrap:wrap;margin:1rem 0}.import-skip td{color:#6b6158}`;
const wrap=html=>"<style>"+css+"</style>"+html;
const plural=(n,word="lead")=>n+" "+word+(n===1?"":"s");

export async function leadImportPage(req,{db,origin,phoneParser,render}){
 const back='<p><a href="/admin/leads">← Leads</a></p>';
 const form=async(d={},notice="",status=200)=>{
  const proof=await signAdminForm(req,{action:"lead-import-preview"}),type=Object.hasOwn(TYPES,d.type||"")?d.type:"b2c";
  return render(wrap(back+'<h1>Import leads</h1>'+(notice?'<p role="alert">'+e(notice)+'</p>':"")+
   '<section><form class="import-form" action="'+leadImportPath+'" method="post"><input type="hidden" name="proof" value="'+e(proof)+'"><input type="hidden" name="step" value="preview">'+
   '<fieldset><legend>What kind of leads?</legend>'+Object.entries(TYPES).map(([k,t])=>'<label><input type="radio" name="type" value="'+k+'"'+(k===type?" checked":"")+'> '+e(t.label)+'</label>').join("")+'</fieldset>'+
   '<div data-import-picker hidden><label>CSV file <input type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" data-import-file></label><p role="status" data-import-note></p></div>'+
   '<label>Or paste rows, one lead per line <textarea name="rows" required data-import-text spellcheck="false" placeholder="Name, Phone, Email&#10;Pat Chen, 503-555-0125, pat@example.com&#10;Sam Lee, 503-555-0126&#10;lee@example.com">'+(d.rows?"\n"+e(d.rows):"")+'</textarea></label>'+
   '<p>Each lead needs an email or a phone number. A name is optional.</p>'+
   '<button>Preview</button></form></section>'),status);
 };
 if(["GET","HEAD"].includes(req.method))return form({type:new URL(req.url).searchParams.get("type")});
 if(req.method!=="POST")return render(back+"<h1>Import leads</h1><p>Method not allowed.</p>",405);
 if(!safeAdminPost(req,origin))return render(back+"<h1>Import leads</h1><p>Form not available.</p>",403);
 const tooBig=()=>form({},"That list is too big to load at once. Split it into smaller lists.",413);
 if(Number(req.headers.get("Content-Length")||0)>MAX_BODY)return tooBig();
 const body=await req.text();
 if(body.length>MAX_BODY)return tooBig();
 const f=new URLSearchParams(body),type=f.get("type"),rows=importText(f.get("rows")),confirm=f.get("step")==="import";
 if(rows.length>MAX_TEXT)return tooBig();
 const d={type,rows};
 const proof=await verifyAdminForm(req,f.get("proof"),confirm?"lead-import":"lead-import-preview");
 if(!proof)return form(d,"That page expired. Select Preview again.",403);
 if(!Object.hasOwn(TYPES,type||""))return form(d,"Choose what kind of leads these are.",400);
 const hash=await sha(type+"\n"+rows);
 if(confirm&&proof.hash!==hash)return form(d,"The list changed. Preview it again.",409);
 const {leads,ignored}=readLeads(rows,type,phoneParser);
 if(!leads.length)return form(d,"No leads found in that list.",400);
 try{
  await markDuplicates(db,leads,type);
  const total=s=>leads.filter(l=>l.status===s).length,ready=total("ready"),dupes=total("duplicate"),bad=total("invalid"),home=TYPES[type].home;
  if(confirm){
   const added=await saveLeads(db,leads,type,proof.batch);
   return render(wrap(back+'<h1>'+plural(added)+' imported</h1><section><p role="status">'+(added?"They’re in “New - warm website leads” on the "+e(TYPES[type].label)+" board. No messages were sent.":"Nothing new was added.")+
    (dupes+bad?" "+plural(dupes+bad,"row")+" skipped ("+dupes+" already in your leads or repeated, "+bad+" without a usable email or phone).":"")+'</p><p class="import-actions"><a class="primary" href="'+home+'">View leads</a><a href="'+leadImportPath+'">Import another list</a></p></section>'),200);
  }
  const names={ready:"Will import",duplicate:"Skip: duplicate",invalid:"Skip: can’t contact"};
  const signed=ready?await signAdminForm(req,{action:"lead-import",hash,batch:crypto.randomUUID()}):"";
  const b2b=type==="b2b";
  // Skipped rows come first on a long list, since those are the ones to check.
  const long=leads.length>PREVIEW_ROWS,shown=long?[...leads.filter(l=>l.status!=="ready"),...leads.filter(l=>l.status==="ready")].slice(0,PREVIEW_ROWS):leads;
  return render(wrap(back+'<h1>Check your import</h1><section><p>'+e(TYPES[type].label)+'. Nothing is saved yet.</p>'+
   '<ul class="import-counts"><li><strong>'+ready+'</strong> will import</li><li><strong>'+dupes+'</strong> duplicate'+(dupes===1?"":"s")+'</li><li><strong>'+bad+'</strong> can’t import</li></ul>'+
   (ignored.length?'<p>Columns not imported: '+e(ignored.slice(0,20).join(", "))+(ignored.length>20?" and "+(ignored.length-20)+" more":"")+'</p>':"")+
   '<div class="import-actions">'+(ready?'<form class="import-form" action="'+leadImportPath+'" method="post"><input type="hidden" name="proof" value="'+e(signed)+'"><input type="hidden" name="step" value="import"><input type="hidden" name="type" value="'+type+'"><textarea name="rows" hidden>\n'+e(rows)+'</textarea><button>Import '+plural(ready)+'</button></form>':"")+
   '<a href="'+leadImportPath+'?type='+type+'">Start over</a></div></section>'+
   (long?'<p>Showing '+PREVIEW_ROWS+' of '+leads.length+' rows, skipped rows first. '+(ready?"All "+ready+" ready leads will import.":"")+'</p>':"")+
   '<div class="table-scroll" tabindex="0" aria-label="Import preview"><table><thead><tr>'+["Line","Name",...(b2b?["Company"]:[]),"Email","Phone","Result"].map(h=>'<th scope="col">'+h+'</th>').join("")+'</tr></thead><tbody>'+
   shown.map(l=>'<tr'+(l.status==="ready"?"":' class="import-skip"')+'>'+[l.line,l.name,...(b2b?[l.company]:[]),l.email,l.phone].map(v=>'<td>'+(e(v)||"—")+'</td>').join("")+'<td>'+names[l.status]+(l.notes.length?'<br><small>'+e(l.notes.join("; "))+'</small>':"")+'</td></tr>').join("")+'</tbody></table></div>'),200);
 }catch{
  console.error("Lead import unavailable");
  return form(d,confirm?"The import didn’t finish. Preview the list again to see what still needs importing.":"Your leads couldn’t be checked right now. Try again.",503);
 }
}
