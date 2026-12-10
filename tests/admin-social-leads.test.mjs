import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {parseAdminLead,adminSourceLabel} from "../src/admin-social-leads.mjs";
import {insertBookingLead} from "../src/booking-lead-gate.mjs";
import {checkoutLeads} from "../src/checkout-leads.mjs";
const phone=v=>/^\+?[0-9 ()-]{10,}$/.test(v)?"+1"+v.replace(/\D/g,"").slice(-10):null;
const id=n=>"aaaaaaaa-aaaa-4aaa-8aaa-"+String(n).padStart(12,"0");
test("social sources need only a name; Admin source keeps email and phone required",()=>{
 assert.deepEqual(parseAdminLead({id:id(1),source:"admin-facebook",first:" Sam ",last:"Lee"},phone),{id:id(1),source:"admin-facebook",first:"Sam",last:"Lee",email:"",phone:"",plan:"browse"});
 assert.equal(parseAdminLead({id:id(2),source:"admin-manual",first:"Sam",last:"Lee"},phone),null);
 assert.equal(parseAdminLead({id:id(3),source:"admin-instagram",first:"Sam",last:"Lee",email:"bad"},phone),null);
 assert.equal(parseAdminLead({id:id(4),source:"admin-instagram",first:"Sam",last:"Lee",phone:"12"},phone),null);
 assert.equal(parseAdminLead({id:id(5),source:"booking-direct",first:"Sam",last:"Lee"},phone),null);
 assert.equal(parseAdminLead({id:id(6),source:"admin-facebook",first:"Sam",last:""},phone),null);
 assert.equal(adminSourceLabel("admin-instagram"),"Instagram");
});
test("social leads without email stay separate and stay listed after 30 days",async()=>{
 const sql=new DatabaseSync(":memory:");
 for(const p of ["0001_practice","0004_single_booking_admin","0013_checkout_leads","0018_public_booking_lead_gate"])sql.exec(readFileSync(new URL("../migrations/"+p+".sql",import.meta.url),"utf8"));
 const db={prepare(q){const st=sql.prepare(q);const x=(...a)=>({all:async()=>({results:st.all(...a)}),run:async()=>({meta:{changes:st.run(...a).changes}}),first:async()=>st.get(...a)??null});return{...x(),bind:x};}};
 for(const [n,src] of [[1,"admin-facebook"],[2,"admin-facebook"],[3,"admin-instagram"]])assert.equal(await insertBookingLead(db,parseAdminLead({id:id(n),source:src,first:"Pat",last:"N"+String.fromCharCode(64+n)},phone)),true);
 sql.prepare("UPDATE practice_checkout_leads SET created_at=datetime('now','-90 days') WHERE id=?").run(id(3));
 const rows=await checkoutLeads(db,true,false);
 assert.equal(rows.length,3);
 assert.ok(rows.some(r=>r.id===id(3)&&r.entry_cta==="admin-instagram"));
});
