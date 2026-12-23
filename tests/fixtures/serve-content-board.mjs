// node tests/fixtures/serve-content-board.mjs
// Old board: http://localhost:18791/admin/content   New board: http://localhost:18792/admin/content
// Both read the same in-memory records. Nothing here can reach the live site.
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {fixtureDb,seed,ownerWorker,origin} from "./content-board.mjs";
const db=fixtureDb();seed(db);
const {worker,token,env,fetch:stub}=await ownerWorker();
globalThis.fetch=stub;
for(const [port,flag] of [[18791,"disabled"],[18792,"enabled"]])createServer(async(q,s)=>{
 try{
  if(["/outside-close.js","/images/mp-monogram.webp"].includes(q.url)){s.setHeader("Content-Type",q.url.endsWith("js")?"text/javascript":"image/webp");s.end(await readFile(new URL("../../public"+q.url,import.meta.url)));return;}
  const chunks=[];for await(const c of q)chunks.push(c);
  const headers=new Headers({"Cf-Access-Jwt-Assertion":token});
  for(const k of ["content-type","content-length","cookie","sec-fetch-site","accept"])if(q.headers[k])headers.set(k,q.headers[k]);
  if(q.headers.origin==="http://localhost:"+port)headers.set("Origin",origin);
  const r=await worker.fetch(new Request(origin+q.url,{method:q.method,headers,redirect:"manual",body:chunks.length?Buffer.concat(chunks):undefined}),{...env,PRACTICE_DB:db,PRACTICE_CONTENT_CURRICULUM:flag},{waitUntil(){}});
  s.statusCode=r.status;for(const [k,v] of r.headers)s.appendHeader(k,v);
  s.end(Buffer.from(await r.arrayBuffer()));
 }catch(error){console.error(error);s.statusCode=500;s.end("Fixture server error");}
}).listen(port,"127.0.0.1");
console.log("Old board http://localhost:18791/admin/content · New board http://localhost:18792/admin/content");
