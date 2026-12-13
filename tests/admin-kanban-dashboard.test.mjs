import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {generateKeyPairSync,sign} from "node:crypto";
import {kanbanDashboardMarkup,kanbanDashboardScript,revenueActionsScript,rankOutreachCandidates,slotOutreachDraft} from "../src/admin-kanban-dashboard.mjs";

const source=(await readFile(new URL("../worker.js",import.meta.url),"utf8")).replace(/from "\.\/src\/([^"]+)"/g,(_,n)=>'from "'+new URL("../src/"+n,import.meta.url).href+'"');
const {default:worker}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));

test("dashboard has exactly three glance elements, with additional metrics in drawers",()=>{
 const section=kanbanDashboardMarkup.split("</section>")[0];
 assert.equal((section.match(/<button\b/g)||[]).length,3);
 assert.match(section,/Cash this year/);
 assert.match(section,/Revenue actions today/);
 assert.match(section,/Log action/);
 assert.doesNotMatch(section,/\$24,750|Gift cards|Behind pace|percent/);
 assert.match(kanbanDashboardMarkup,/<dialog[^>]*data-kd-drawer/);
 assert.doesNotThrow(()=>new Function(kanbanDashboardScript));
 assert.doesNotThrow(()=>new Function(revenueActionsScript));
});

test("opening outreach ranks due clients first and does not promote closed or unreachable leads",()=>{
 const all=[
  {id:"new",kind:"b2c",stage:"new",tools:true,email:"safe@example.invalid"},
  {id:"b2b",kind:"b2b",stage:"new",tools:true,phone:"555"},
  {id:"follow",kind:"b2c",type:"Facebook",stage:"contacted",socialAvailable:true},
  {id:"missing-profile",kind:"b2c",type:"Facebook",stage:"contacted",socialAvailable:false},
  {id:"closed",kind:"instagram",type:"Instagram",stage:"closed",socialAvailable:true},
  {id:"warm",kind:"instagram",type:"Instagram",stage:"replied",socialAvailable:true},
  {id:"due",kind:"client",rebookingDue:true},
 ];
 assert.deepEqual(rankOutreachCandidates(all).map(x=>x.id),["due","warm","follow","new"]);
 assert.match(slotOutreachDraft("Sarah Practice","2027-01-06T00:00:00.000Z"),/^Hey Sarah! .*Tuesday.*4:00 PM.*90-minute/);
 assert.match(slotOutreachDraft("@not-a-name","2027-01-06T00:00:00.000Z"),/^Hey!/);
});

test("dashboard endpoint is owner-only, read-only, and treats unavailable Stripe as unknown rather than zero",async t=>{
 const auth="https://test-dashboard.cloudflareaccess.com", audience="test-audience";
 const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
 const encode=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const data=encode({alg:"RS256",kid:"dashboard"})+"."+encode({iss:auth,aud:[audience],email:"hello@masonpalmer.co",exp:Date.now()/1000+120});
 const token=data+"."+sign("RSA-SHA256",Buffer.from(data),privateKey).toString("base64url");
 t.mock.method(globalThis,"fetch",async raw=>{
  const url=String(raw);
  if(url===auth+"/cdn-cgi/access/certs")return Response.json({keys:[{...publicKey.export({format:"jwk"}),kid:"dashboard"}]});
  throw Error("External fetch must not occur for these cases");
 });
 const env={ADMIN_ACCESS_ISSUER:auth,ADMIN_ACCESS_AUD:audience,STRIPE_SECRET_KEY:"sk_test_mock",PRACTICE_DB:{}};
 const req=(qs="",method="GET",jwt=token)=>worker.fetch(new Request("https://masonpalmer.co/admin/api/kanban-dashboard"+qs,{method,headers:jwt?{"Cf-Access-Jwt-Assertion":jwt}:{}}),env);
 assert.equal((await req("","GET",null)).status,403);
 assert.equal((await req("","POST")).status,405);
 assert.equal((await req("?part=slot&offset=14")).status,400);
 const r=await req("?part=cash");assert.equal(r.status,200);
 assert.match(r.headers.get("cache-control"),/no-store/);
 assert.deepEqual(await r.json().then(j=>[j.cash.status,j.cash.cashCents,j.cash.goalCents]),["unavailable",null,10000000]);
});
