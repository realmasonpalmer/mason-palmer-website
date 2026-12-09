import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {findQuickLeads,loadQuickLead} from "../src/admin-lead-picker.mjs";
import {prepareQuickClient,quickPackages} from "../src/admin-quick-booking.mjs";
const giftId="ee45b746-a9bf-472c-90a2-ef50decbe4f6", duplicateId="205decdf8da648819e3d4e1030235789", oldId="ad45b746a9bf472c90a2ef50decbe4f6";
function fixture(){
 const sql=new DatabaseSync(":memory:");
 for(const f of ["0001_practice.sql","0013_checkout_leads.sql","0015_admin_quick_booking.sql"]){
  if(f==="0015_admin_quick_booking.sql")break;
  sql.exec(readFileSync(new URL("../migrations/"+f,import.meta.url),"utf8"));
 }
 sql.exec("INSERT INTO clients(id,name,email) VALUES('client-1','Taylor Client','client@example.invalid');");
 const insert=sql.prepare("INSERT INTO practice_checkout_leads(id,plan,starts_at,name,email,phone,created_at) VALUES(?,?,'',?,?,'',datetime('now',?))");
 insert.run(giftId,"gift-500","Jordan Example","jordan@example.invalid","-1 day");
 insert.run(duplicateId,"single","Alternate Alias","client@example.invalid","-1 day");
 insert.run(oldId,"single","Retired Record","old@example.invalid","-31 days");
 const db={prepare(q){return {bind(...args){return {first:()=>sql.prepare(q).get(...args),all:()=>({results:sql.prepare(q).all(...args)})}}}}};
 return {db,sql};
}
test("search finds leads with fuzzy names, rejects stale records, and prefers a matching established client",async()=>{
 const {db}=fixture();
 assert.deepEqual(await findQuickLeads(db,"Jordon"),[{id:giftId,name:"Jordan Example",email:"jordan@example.invalid",kind:"Lead"}]);
 assert.deepEqual(await findQuickLeads(db,"Alternate"),[{id:"client-1",name:"Taylor Client",email:"client@example.invalid",kind:"Client"}]);
 assert.deepEqual(await findQuickLeads(db,"Retired"),[]);
 assert.equal(await loadQuickLead(db,oldId),null);
 assert.equal(await loadQuickLead(db,"' OR 1=1 --"),null);
});
test("reviewing a gift lead allocates no record, plan or package; duplicate email resolves to the established client",async()=>{
 const {db,sql}=fixture();
 const lead=await loadQuickLead(db,giftId);
 assert.deepEqual({...lead},{name:"Jordan Example",email:"jordan@example.invalid",phone:""});
 const draft=await prepareQuickClient(db,lead);
 assert.equal(draft.id,undefined);assert.equal(draft.plan,undefined);
 assert.deepEqual(await quickPackages(db,draft.id,new Date().toISOString()),[]);
 assert.equal(sql.prepare("SELECT count(*) n FROM clients").get().n,1);
 assert.equal((await prepareQuickClient(db,await loadQuickLead(db,duplicateId))).id,"client-1");
 sql.exec("DROP TABLE practice_checkout_leads;");
 assert.deepEqual(await findQuickLeads(db,"Jordan"),[]);
 assert.equal(await loadQuickLead(db,giftId),null);
});
