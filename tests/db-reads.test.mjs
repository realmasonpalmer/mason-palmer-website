import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {defineRead,tableCheck,trackDb,trackEnv,writtenTables} from "../src/db-reads.mjs";
import {readRevenueActions} from "../src/admin-revenue-actions.mjs";
import {leadPriorityApi} from "../src/admin-lead-priority.mjs";

const notes=defineRead("test-notes",["test_notes"]);
function fixture(){
 const sql=new DatabaseSync(":memory:"),log=[];
 sql.exec("CREATE TABLE test_notes(id INTEGER PRIMARY KEY,body TEXT)");
 const stmt=(q,args=[])=>({bind:(...a)=>stmt(q,a),
  first:async()=>{log.push(q);return sql.prepare(q).get(...args)??null;},
  all:async()=>{log.push(q);return {results:sql.prepare(q).all(...args),meta:{}};},
  run:async()=>{log.push(q);return {results:[],meta:{changes:Number(sql.prepare(q).run(...args).changes)}};},
  any:async()=>/^\s*(SELECT|WITH)/i.test(q)?stmt(q,args).all():stmt(q,args).run()});
 const base={prepare:q=>stmt(q),batch:async items=>{const out=[];for(const x of items)out.push(await x.any());return out;}};
 return {sql,log,base,db:trackDb(base)};
}
const load=(db,count)=>notes(db,async()=>{count.n++;return (await db.prepare("SELECT id,body FROM test_notes ORDER BY id").all()).results;});

test("a cached read repeats only after one of its tables changes, by run, batch or first",async()=>{
 const {db}=fixture(),count={n:0};
 await load(db,count);await load(db,count);const before=count.n;
 await load(db,count);assert.equal(count.n,before);
 await db.prepare("INSERT INTO test_notes(body) VALUES(?)").bind("one").run();
 assert.deepEqual((await load(db,count)).map(x=>x.body),["one"]);
 await db.batch([db.prepare("UPDATE test_notes SET body=?").bind("two")]);
 assert.deepEqual((await load(db,count)).map(x=>x.body),["two"]);
 await db.prepare("DELETE FROM test_notes WHERE body=? RETURNING id").bind("two").first();
 assert.deepEqual(await load(db,count),[]);
 const settled=count.n;
 await db.prepare("UPDATE test_notes SET body='x' WHERE id=99").bind().run();
 await load(db,count);assert.equal(count.n,settled,"a write that changed nothing keeps the cache");
});
test("a write during a load is not hidden by the value being saved",async()=>{
 const {db}=fixture();await notes(db,async()=>[]);
 await db.prepare("INSERT INTO test_notes(body) VALUES('first')").run();
 await notes(db,async()=>{const old=(await db.prepare("SELECT body FROM test_notes").all()).results;await db.prepare("INSERT INTO test_notes(body) VALUES('during')").run();return old;});
 assert.equal((await load(db,{n:0})).length,2);
});
test("entries expire, honor their tag, and skip values marked not to keep",async()=>{
 const {db}=fixture();let n=0;const read=(o)=>notes(db,async()=>++n,o);
 await read({now:1000});await read({now:1000});const base=n;
 await read({now:2000});assert.equal(n,base);
 await read({now:2000,tag:"tomorrow"});assert.equal(n,base+1);
 await read({now:2000+16*60000,tag:"tomorrow"});assert.equal(n,base+2);
 await read({tag:"skip",keep:()=>false});await read({tag:"skip",keep:()=>false});assert.equal(n,base+4);
});
test("a cache failure never fails or misreports the original write",async t=>{
 t.mock.method(console,"error",()=>{});
 const {base,sql}=fixture();
 const broken={...base,prepare:q=>{if(/practice_table_versions/.test(q))throw Error("quota");return base.prepare(q);}};
 const result=await trackDb(broken).prepare("INSERT INTO test_notes(body) VALUES('kept')").run();
 assert.equal(result.meta.changes,1);assert.equal(sql.prepare("SELECT COUNT(*) n FROM test_notes").get().n,1);
});
test("table checks share one list and notice a newly created table",async()=>{
 const {db,log}=fixture(),check=()=>db.prepare("SELECT 1 AS present FROM sqlite_schema WHERE type='table' AND name=?").bind("later").first();
 assert.equal(await check(),null);assert.equal(await check(),null);
 assert.deepEqual((await db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name IN ('test_notes','later')").all()).results,[{name:"test_notes"}]);
 assert.equal(log.filter(q=>/sqlite_schema/.test(q)).length,1);
 await db.prepare("CREATE TABLE later(id TEXT)").run();
 assert.deepEqual(await check(),{present:1});
 assert.equal(tableCheck("SELECT sql FROM sqlite_schema WHERE type='table' AND name='practice_gift_cards'"),null);
 assert.equal(tableCheck("SELECT sql FROM sqlite_schema WHERE type='view' AND name='x'"),null);
});
test("writes are recognized, and nothing changes while the setting is off",()=>{
 assert.deepEqual(writtenTables("INSERT INTO test_notes(body) SELECT 1 ON CONFLICT(id) DO UPDATE SET body=1"),["test_notes"]);
 assert.deepEqual(writtenTables("SELECT * FROM test_notes"),[]);
 const env={PRACTICE_DB:fixture().base};assert.equal(trackEnv(env),env);
});
test("the counter and notification feed show new activity at once",async()=>{
 const {db,sql}=fixture(),now=Date.now();
 sql.exec("CREATE TABLE practice_communications(id TEXT PRIMARY KEY,kind TEXT,contact_id TEXT,channel TEXT,destination TEXT,subject TEXT,body TEXT,status TEXT,provider_id TEXT,created_at INTEGER)");
 const feed=async()=>(await leadPriorityApi(new Request("https://x.test/admin/api/lead-priorities"),db)).json();
 const add=(id,status,at)=>db.prepare("INSERT INTO practice_communications VALUES(?,'b2c','lead1','sms','d',NULL,'Hello',?,'SM1',?)").bind(id,status,at).run();
 for(let i=0;i<2;i++){assert.equal((await readRevenueActions(db)).total,0);assert.equal((await feed()).signals.length,0);}
 await add("a","sent",now-5);assert.equal((await readRevenueActions(db)).total,1);
 await add("inbound-1","received",now-4);const next=await feed();
 assert.equal(next.signals[0].smsPreview.body,"Hello");assert.ok(next.asOf>=now);
 assert.equal((await readRevenueActions(db)).total,1);
});
