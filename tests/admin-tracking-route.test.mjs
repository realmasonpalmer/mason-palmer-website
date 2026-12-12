import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {generateKeyPairSync,sign} from "node:crypto";
import {DatabaseSync} from "node:sqlite";

const source=(await readFile(new URL("../worker.js",import.meta.url),"utf8")).replace(/from "\.\/src\/([^"]+)"/g,(_,n)=>'from "'+new URL("../src/"+n,import.meta.url).href+'"');
const {default:worker}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const path="https://masonpalmer.co";
const keypair=generateKeyPairSync("rsa",{modulusLength:2048});
const audience="tracking-route-aud",issuer="https://test-tracking.cloudflareaccess.com";
const enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
const assertion=enc({alg:"RS256",kid:"tracking-route"})+"."+enc({iss:issuer,aud:[audience],email:"hello@masonpalmer.co",exp:Date.now()/1000+300});
const token=assertion+"."+sign("RSA-SHA256",Buffer.from(assertion),keypair.privateKey).toString("base64url");
test("marketing reports require owner access and no magnet is public by default",async t=>{
 const sql=new DatabaseSync(":memory:");t.after(()=>sql.close());
 sql.exec(await readFile(new URL("../migrations/0046_lead_magnets.sql",import.meta.url),"utf8"));
 sql.exec("CREATE TABLE practice_communications (provider_id TEXT,subject TEXT,created_at INTEGER,channel TEXT,status TEXT)");
 const db={prepare(query){const call=(...args)=>({async all(){return {results:sql.prepare(query).all(...args)};},async first(){return sql.prepare(query).get(...args)??null;},async run(){const s=sql.prepare(query);return s.columns().length?{results:s.all(...args)}:{meta:s.run(...args)};}});return {...call(),bind:call};}};
 t.mock.method(globalThis,"fetch",async url=>{
  if(String(url)===issuer+"/cdn-cgi/access/certs")return Response.json({keys:[{...keypair.publicKey.export({format:"jwk"}),kid:"tracking-route"}]});
  throw Error("No provider calls expected");
 });
 const env={ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:audience,PRACTICE_DB:db};
 const get=(q,own=true,method="GET")=>worker.fetch(new Request(path+q,{method,headers:own?{"Cf-Access-Jwt-Assertion":token}:{}}),env);
 const track="/admin/automations/email-tracking",magnets="/admin/automations/lead-magnets";
 for(const page of [track,magnets])assert.equal((await get(page,false)).status,403);
 const report=await get(track+"?days=7");assert.equal(report.status,200);
 assert.match(await report.text(),/Webhook not connected/);
 const magnetList=await get(magnets);assert.equal(magnetList.status,200);
 assert.match(await magnetList.text(),/Lead Magnets/);
 assert.equal((await get("/lead-magnets/unpublished",false)).status,404);
 assert.equal((await get("/api/resend/tracking",false,"POST")).status,404);
 assert.equal(sql.prepare("SELECT COUNT(*) AS total FROM practice_lead_magnets").get().total,0);
});
