import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {leadMagnetsPath,leadMagnetsAdmin,leadMagnetPublic,parseLeadMagnet,magnetDestination} from "../src/admin-lead-magnets.mjs";

const origin="https://masonpalmer.co";
const sample={slug:"self-care-guide",title:"<Guide>",description:"Learn how to feel better.\nAt your own pace.",cta:"Get the guide",destination:"/downloads/self-care.pdf"};
const render=(body,status)=>new Response(body,{status});
const now=Date.parse("2027-01-01T01:00:00.000Z");
const publicUrl=origin+"/lead-magnets/"+sample.slug;
const landing=(e,opts={},suffix="")=>leadMagnetPublic(new Request(publicUrl+suffix,opts),e,{origin,now});
const renderAdmin=(e,opts={},query="")=>leadMagnetsAdmin(new Request(origin+leadMagnetsPath+query,{...opts,headers:{"Cf-Access-Jwt-Assertion":"fake-owner-signed-fixture","Origin":origin,...opts.headers}}),e,{origin,render});
const form=(action,proof,body={})=>({method:"POST",body:new URLSearchParams({action,proof,...body})});
const proof=html=>/name="proof" value="([-.A-Za-z0-9_]+)"/.exec(html)?.[1];
const publishedProof=html=>[...html.matchAll(/name="proof" value="([-.A-Za-z0-9_]+)"/g)].map(x=>x[1]).at(-1);

function fixture(){
 const sql=new DatabaseSync(":memory:");
 sql.exec(readFileSync(new URL("../migrations/0046_lead_magnets.sql",import.meta.url),"utf8"));
 const db={prepare(q){return {bind(...args){return {async run(){
   const s=sql.prepare(q);
   return s.columns().length?{results:s.all(...args)}:{meta:s.run(...args)};
 }};}};}};
 return {sql,env:{PRACTICE_DB:db}};
}

test("only public same-site pages and bounded downloads are redirectable",()=>{
 for(const safe of ["/","/book/","/promo","/downloads/guide.pdf","/massage-therapy-portland-oregon/"])assert.equal(magnetDestination(safe),safe);
 for(const bad of ["https://masonpalmer.co/book/","//evil.test","/book?a=https://evil.test","/../book","/downloads/../../book","/downloads/guide.svg","/downloads/x%2fpdf.pdf","/book#x","/admin","/api/leads","/lead-magnets/a","/\\evil.com"])assert.equal(magnetDestination(bad),null,bad);
 assert.deepEqual(parseLeadMagnet(sample),sample);
 assert.equal(parseLeadMagnet({...sample,slug:"<unsafe>"}),null);
});

test("signed draft stays private until explicit publish; revisions reject stale writes",async()=>{
 const {sql,env}=fixture();
 assert.match(await renderAdmin(env).then(r=>r.text()),/New lead magnet/);
 const draft=await renderAdmin(env,{},"?new=1").then(r=>r.text());
 assert.doesNotMatch(draft,/Publish landing page/);
 assert.equal((await renderAdmin(env,form("save","forged",sample))).status,403);
 const signed=proof(draft);assert.ok(signed);
 const saved=await renderAdmin(env,form("save",signed,sample));assert.equal(saved.status,303);
 assert.equal((await renderAdmin(env,form("save",signed,sample))).status,409);
 const query=new URL(saved.headers.get("Location"),origin).search;
 assert.equal((await landing(env)).status,404);
 const edit=await renderAdmin(env,{},query).then(r=>r.text());
 assert.match(edit,/&lt;Guide&gt;/);assert.doesNotMatch(edit,/<Guide>/);
 assert.match(edit,/Preview landing page/);
 const unsafe=await renderAdmin(env,form("save",proof(edit),{...sample,slug:'<svg onload=alert(1)>'}));
 assert.equal(unsafe.status,400);
 const unsafeHtml=await unsafe.text();assert.doesNotMatch(unsafeHtml,/<svg|Publish landing page/);
 const publish=publishedProof(edit);
 assert.equal((await renderAdmin(env,form("publish",publish))).status,403);
 assert.equal((await renderAdmin({...env,PRACTICE_LEAD_MAGNETS_PUBLIC:"disabled"},form("publish",publish,{confirm:"yes"}))).status,403);
 assert.equal((await renderAdmin(env,form("publish",publish,{confirm:"yes"}))).status,303);
 assert.equal((await renderAdmin(env,form("save",proof(edit),sample))).status,409);
 const live=await landing(env);assert.equal(live.status,200);
 assert.match(await live.text(),/method="post"/);
 assert.equal((await landing({...env,PRACTICE_LEAD_MAGNETS_PUBLIC:"disabled"})).status,404);
 const published=await renderAdmin(env,{},query).then(r=>r.text());
 assert.doesNotMatch(published,/name="destination"/);
 assert.equal((await renderAdmin(env,form("unpublish",proof(published)))).status,303);
 assert.equal((await landing(env)).status,404);
 assert.equal(sql.prepare("SELECT status FROM practice_lead_magnets").get().status,"draft");
});
test("counts only anonymous daily page views and actual same-origin CTA submissions",async()=>{
 const {sql,env}=fixture();
 sql.prepare("INSERT INTO practice_lead_magnets (id,slug,title,description,cta,destination,status) VALUES(?,?,?,?,?,?,?)")
 .run("fixture",sample.slug,sample.title,sample.description,sample.cta,sample.destination,"published");
 for(const opts of [{method:"HEAD"},{headers:{"Sec-Purpose":"prefetch;prerender"}},{headers:{Purpose:"prefetch"}}])
   assert.equal((await landing(env,opts)).status,200);
 assert.equal(sql.prepare("SELECT COUNT(*) n FROM practice_lead_magnet_days").get().n,0);
 assert.equal((await landing(env)).status,200);
 assert.equal((await landing(env)).status,200);
 assert.equal((await landing(env,{},"/open")).status,405);
 const headers={Origin:origin,"Sec-Fetch-Site":"same-origin"};
 const click={method:"POST",headers,body:new URLSearchParams({target:"https://bad.test",email:"not-stored@example.com"})};
 assert.equal((await landing(env,{...click,headers:{...headers,Origin:"https://bad.test"}},"/open")).status,403);
 assert.equal((await landing(env,{...click,headers:{...headers,"Sec-Fetch-Site":"cross-site"}},"/open")).status,403);
 const redirect=await landing(env,click,"/open?destination=https://bad.test");
 assert.equal(redirect.status,303);assert.equal(redirect.headers.get("Location"),sample.destination);
 assert.deepEqual({...sql.prepare("SELECT * FROM practice_lead_magnet_days").get()},{magnet_id:"fixture",day:"2026-12-31",views:2,clicks:1});
 sql.prepare("UPDATE practice_lead_magnets SET destination=?").run("//evil.test");
 assert.equal((await landing(env,click,"/open")).status,404);
});
