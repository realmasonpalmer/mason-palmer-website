import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {generateKeyPairSync,sign} from "node:crypto";
import {DatabaseSync} from "node:sqlite";

const source=(await readFile(new URL("../worker.js",import.meta.url),"utf8")).replace(/from "\.\/src\/([^"]+)"/g,(_,n)=>'from "'+new URL("../src/"+n,import.meta.url).href+'"');
const {default:worker,BookingLock}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const origin="https://masonpalmer.co", issuer="https://test-confirmation-editor.cloudflareaccess.com", audience="confirmation-edit-audience";
const keys=generateKeyPairSync("rsa",{modulusLength:2048});
const encode=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
const assertion=encode({alg:"RS256",kid:"confirm-edit"})+"."+encode({iss:issuer,aud:[audience],email:"hello@masonpalmer.co",exp:Date.now()/1000+300});
const token=assertion+"."+sign("RSA-SHA256",Buffer.from(assertion),keys.privateKey).toString("base64url");
const getProof=(html,action)=>html.match(new RegExp('action="/admin/actions/'+action+'" method="post"><input type="hidden" name="proof" value="([^"]+)"'))?.[1];
function setup(t){
 const sql=new DatabaseSync(":memory:");
 t.after(()=>sql.close());
 sql.exec("CREATE TABLE email_templates (id TEXT PRIMARY KEY,subject TEXT NOT NULL,body TEXT NOT NULL,updated_at TEXT NOT NULL)");
 const db={prepare(query){return {bind(...args){return {
  async first(){return sql.prepare(query).get(...args)},
  async run(){const s=sql.prepare(query);return s.columns().length?{results:s.all(...args)}:{meta:s.run(...args)}}
 }}}}};
 t.mock.method(globalThis,"fetch",async url=>{
  if(String(url)===issuer+"/cdn-cgi/access/certs")return Response.json({keys:[{...keys.publicKey.export({format:"jwk"}),kid:"confirm-edit"}]});
  assert.fail("Preview and template save must not reach any delivery provider");
 });
 const env={ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:audience,PRACTICE_DB:db,PRACTICE_ADMIN_ACTIONS:"enabled",
 PRACTICE_SMS_OPT_IN:"enabled",PRACTICE_TWILIO_SMS:"enabled",TWILIO_ACCOUNT_SID:"AC"+"a".repeat(32),
 TWILIO_MESSAGING_SERVICE_SID:"MG"+"b".repeat(32),TWILIO_AUTH_TOKEN:"fixture"};
 const lock=new BookingLock(null,env); env.BOOKING_LOCK={idFromName:x=>x,get:()=>lock};
 const auth={"Cf-Access-Jwt-Assertion":token};
 const open=(query="")=>worker.fetch(new Request(origin+"/admin/automations/confirmations"+query,{headers:auth}),env);
 const post=(action,fields,overrides={})=>worker.fetch(new Request(origin+"/admin/actions/"+action,{
  method:"POST",headers:{...auth,Origin:origin,...overrides},body:new URLSearchParams(fields)}),env);
 return {sql,open,post};
}

test("email preview names missing fields, keeps the unsaved draft, and saves only the reviewed version",async t=>{
 const {sql,open,post}=setup(t);
 const proof=getProof(await (await open()).text(),"template-preview");
 assert.ok(proof);
 assert.equal((await post("template-preview",{proof,subject:"Test",body:"Test"},{Origin:"https://wrong.invalid"})).status,403);
 const invalid=await post("template-preview",{proof,subject:"A new hello",body:"My revised copy only."});
 assert.equal(invalid.status,400);
 const html=await invalid.text();
 assert.match(html,/Put \{\{appointment_date\}\} and \{\{location\}\}/);
 assert.match(html,/My revised copy only\./);
 assert.doesNotMatch(html,/Check the appointment or payment status/);
 assert.equal(sql.prepare("select count(*) as n from email_templates").get().n,0);
 const retry=getProof(html,"template-preview");
 const body="My revised copy.\r\nWhen: {{appointment_date}}\r\nWhere: {{location}}";
 const preview=await post("template-preview",{proof:retry,subject:"A new hello",body});
 assert.equal(preview.status,200);
 const rendered=await preview.text();
 assert.match(rendered,/Sample Studio/);
 const saved=await post("template-save",{proof:getProof(rendered,"template-save"),body:"Not the reviewed version"});
 assert.equal(saved.status,200);
 assert.match(sql.prepare("select body from email_templates").get().body,/My revised copy\.\nWhen:/);
 assert.match(await (await open()).text(),/A new hello/);
});

test("a long Unicode draft can be previewed and saved",async t=>{
 const {sql,open,post}=setup(t);
 const proof=getProof(await (await open()).text(),"template-preview");
 const body="界".repeat(3600)+"\nWhen: {{appointment_date}}\nWhere: {{location}}";
 const preview=await post("template-preview",{proof,subject:"Unicode booking note",body});
 assert.equal(preview.status,200);
 const saveProof=getProof(await preview.text(),"template-save");
 assert.ok(saveProof.length>7000);
 assert.equal((await post("template-save",{proof:saveProof})).status,200);
 assert.ok(sql.prepare("select body from email_templates").get().body.startsWith(body));
});

test("booking text accepts browser line endings and keeps the draft on validation errors",async t=>{
 const {sql,open,post}=setup(t);
 const path="?template=booking_confirmation&channel=sms";
 const proof=getProof(await (await open(path)).text(),"booking-sms-save");
 assert.ok(proof);
 const invalid=await post("booking-sms-save",{proof,body:"See you soon.",enabled:"yes"});
 assert.equal(invalid.status,400);
 const html=await invalid.text();
 assert.match(html,/Include \{\{appointment_date\}\}/);
 assert.match(html,/See you soon\./);
 const body="See you soon.\r\nWhen: {{appointment_date}}\r\nWhere: {{location}}";
 const saved=await post("booking-sms-save",{proof:getProof(html,"booking-sms-save"),body,enabled:"yes"});
 assert.equal(saved.status,303);
 assert.match(saved.headers.get("Location"),/channel=sms&saved=1$/);
 const row=sql.prepare("select body,enabled_at from practice_booking_sms_settings").get();
 assert.ok(row.body.startsWith(body.replaceAll("\r\n","\n")));
 assert.ok(row.enabled_at);
});
