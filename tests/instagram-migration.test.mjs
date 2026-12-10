import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";

test("migration 0035 copies Instagram-source B2C leads that have a profile URL",()=>{
 const sql=new DatabaseSync(":memory:");
 for(const p of ["0001_practice","0004_single_booking_admin","0013_checkout_leads","0018_public_booking_lead_gate","0021_lead_pipelines","0031_instagram_leads","0032_instagram_warm_leads","0033_checkout_lead_social_urls"])sql.exec(readFileSync(new URL("../migrations/"+p+".sql",import.meta.url),"utf8"));
 const ins=sql.prepare("INSERT INTO practice_checkout_leads(id,name,email,phone,plan,starts_at,entry_cta,instagram_url) VALUES(?,?,?,?,?,?,?,?)");
 const mk=(i,name,cta,url)=>ins.run(i.repeat(32),name,"","","browse","",cta,url);
 mk("a","Ann Lee","admin-instagram","https://www.instagram.com/Ann.Lee/?hl=en");
 mk("b","Bo Kim","admin-instagram-engaged","https://instagram.com/bo_kim");
 mk("c","No Url","admin-instagram","");
 mk("d","Fay Book","admin-facebook","https://instagram.com/fay");
 mk("e","Bad Url","admin-instagram","https://instagram.com/bad handle!");
 sql.prepare("INSERT INTO practice_lead_pipeline_stages(segment,lead_id,stage) VALUES('b2c',?,'contacted')").run("a".repeat(32));
 const run=()=>sql.exec(readFileSync(new URL("../migrations/0035_move_instagram_b2c_leads.sql",import.meta.url),"utf8"));
 run();run();
 const rows=sql.prepare("SELECT handle,display_name,warm,stage FROM practice_instagram_leads ORDER BY handle").all().map(r=>({...r}));
 assert.deepEqual(rows,[{handle:"ann.lee",display_name:"Ann Lee",warm:0,stage:"dmed"},{handle:"bo_kim",display_name:"Bo Kim",warm:1,stage:"new"}]);
});
