// Keeps D1 row reads proportional to change instead of page views and polling.
// 1. "Does this table exist?" checks are answered from one shared table list.
// 2. Every write bumps a version for the tables it touches, so an expensive read
//    is repeated only when one of its tables has actually changed.
// Cached values live in the same private database as the records they came from.
const VERSIONS="practice_table_versions",CACHE="practice_read_cache";
const ABSENT_TTL=60_000,MAX_AGE=15*60_000,MAX_VALUE=1_500_000;
const raw=new WeakMap(),wrapped=new WeakMap(),watched=new Set();
const SCHEMA=[
 `CREATE TABLE IF NOT EXISTS ${VERSIONS}(name TEXT PRIMARY KEY NOT NULL,version INTEGER NOT NULL) WITHOUT ROWID`,
 `CREATE TABLE IF NOT EXISTS ${CACHE}(name TEXT PRIMARY KEY NOT NULL,fingerprint TEXT NOT NULL,stored_at INTEGER NOT NULL,value TEXT NOT NULL)`
];
const missing=err=>/no such table/i.test(String(err?.message||err));

export function writtenTables(sql){
 const names=[];
 for(const m of String(sql).matchAll(/\b(?:INSERT\s+(?:OR\s+\w+\s+)?INTO|REPLACE\s+INTO|UPDATE(?:\s+OR\s+\w+)?|DELETE\s+FROM)\s+["`[]?(\w+)/gi))names.push(m[1].toLowerCase());
 return names.filter(name=>watched.has(name));
}
// Only plain table-existence checks. Anything that reads a definition or a view
// still goes to the database.
export function tableCheck(sql,args=[]){
 const m=/^\s*SELECT\s+(1|name)(?:\s+AS\s+(\w+))?\s+FROM\s+sqlite_schema\s+WHERE\s+type='table'\s+AND\s+name\s*(?:=\s*(\?|'\w+')|IN\s*\(([^()]*)\))\s*$/i.exec(sql);
 if(!m)return null;
 let next=0;
 const names=(m[3]||m[4]).split(",").map(part=>{const s=part.trim();return s==="?"?args[next++]:/^'\w+'$/.test(s)?s.slice(1,-1):undefined;});
 if(next!==args.length||names.some(name=>typeof name!=="string"))return null;
 return {names,row:name=>({[m[2]||m[1]]:m[1]==="1"?1:name})};
}

async function bump(db,names){
 const tables=[...new Set(names)];if(!tables.length)return;
 const write=()=>db.prepare(`INSERT INTO ${VERSIONS}(name,version) VALUES ${tables.map(()=>"(?,1)").join(",")} ON CONFLICT(name) DO UPDATE SET version=version+1`).bind(...tables).run();
 // The caller's write has already succeeded and must not be reported as failed.
 try{
  try{await write();}catch(err){if(!missing(err))throw err;await db.batch(SCHEMA.map(s=>db.prepare(s)));await write();}
 }catch{console.error("Read cache version could not be updated");}
}
const wrote=(sql,result)=>result?.meta?.changes===0?[]:writtenTables(sql);

export function trackDb(db){
 if(!db||raw.has(db))return db;
 if(wrapped.has(db))return wrapped.get(db);
 const statements=new WeakMap();
 let tables=null,listedAt=0,listing=null;
 const list=()=>listing||=(async()=>{
  const {results=[]}=await db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all();
  tables=new Set(results.map(r=>r.name));listedAt=Date.now();
 })().finally(()=>{listing=null;});
 const present=async check=>{
  if(!tables||Date.now()-listedAt>ABSENT_TTL&&check.names.some(name=>!tables.has(name)))await list();
  return [...new Set(check.names)].filter(name=>tables.has(name)).map(check.row);
 };
 const defines=sql=>{if(/\b(?:CREATE|DROP|ALTER)\s+(?:TEMP\w*\s+)?TABLE\b/i.test(sql))tables=null;};
 const wrap=(stmt,sql,args)=>{
  const check=/sqlite_schema/i.test(sql)?tableCheck(sql,args):null;
  const call=async(method,params)=>{
   const result=await stmt[method](...params);
   defines(sql);await bump(db,wrote(sql,result));return result;
  };
  const self={
   bind:(...next)=>wrap(stmt.bind(...next),sql,next),
   run:()=>call("run",[]),
   all:async()=>check?{success:true,results:await present(check),meta:{changes:0,rows_read:0,rows_written:0}}:call("all",[]),
   first:async column=>{
    if(!check)return call("first",column===undefined?[]:[column]);
    const row=(await present(check))[0]??null;return column===undefined?row:row?.[column]??null;
   },
   raw:(...params)=>call("raw",params),
  };
  statements.set(self,{stmt,sql});return self;
 };
 const tracked={
  prepare:sql=>wrap(db.prepare(sql),sql,[]),
  async batch(list){
   const items=list.map(s=>statements.get(s)||{stmt:s,sql:""});
   const results=await db.batch(items.map(x=>x.stmt));
   items.forEach(x=>defines(x.sql));
   await bump(db,items.flatMap((x,i)=>wrote(x.sql,results?.[i])));
   return results;
  },
 };
 raw.set(tracked,db);wrapped.set(db,tracked);return tracked;
}
export const trackEnv=env=>env?.PRACTICE_READ_CACHE==="enabled"&&env.PRACTICE_DB?{...env,PRACTICE_DB:trackDb(env.PRACTICE_DB)}:env;

// tables must list every table the read depends on. A direct edit made outside
// this Worker is picked up within MAX_AGE. Without tracking, load always runs.
export function defineRead(name,tables){
 for(const table of tables)watched.add(table);
 return async(db,load,{tag="",keep=()=>true,now=Date.now()}={})=>{
  const base=raw.get(db);
  if(!base)return load();
  let fingerprint=null;
  try{
   const [versions,saved]=await base.batch([
    base.prepare(`SELECT name,version FROM ${VERSIONS} WHERE name IN (${tables.map(()=>"?").join(",")}) ORDER BY name`).bind(...tables),
    base.prepare(`SELECT fingerprint,stored_at,value FROM ${CACHE} WHERE name=?`).bind(name)]);
   fingerprint=JSON.stringify([tag,(versions.results||[]).map(r=>[r.name,r.version])]);
   const hit=saved.results?.[0];
   if(hit&&hit.fingerprint===fingerprint&&now>=hit.stored_at&&now-hit.stored_at<MAX_AGE)return JSON.parse(hit.value);
  }catch(err){
   if(missing(err))try{await base.batch(SCHEMA.map(s=>base.prepare(s)));}catch{}
   return load();
  }
  // The version was read before loading, so a write that lands meanwhile makes
  // this entry stale instead of hiding the change.
  const value=await load();
  try{
   const text=JSON.stringify(value);
   if(keep(value)&&text.length<=MAX_VALUE)await base.prepare(`INSERT INTO ${CACHE}(name,fingerprint,stored_at,value) VALUES(?,?,?,?) ON CONFLICT(name) DO UPDATE SET fingerprint=excluded.fingerprint,stored_at=excluded.stored_at,value=excluded.value`).bind(name,fingerprint,now,text).run();
  }catch{console.error("Read cache could not be saved");}
  return value;
 };
}
