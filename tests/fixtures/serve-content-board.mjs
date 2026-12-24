// node tests/fixtures/serve-content-board.mjs
// Old board: http://localhost:18791/admin/content   New board: http://localhost:18792/admin/content
// Both read the same in-memory records. Nothing here can reach the live site.
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {fixtureDb,seed,ownerWorker,origin} from "./content-board.mjs";
import {fakeStream,said,uses,filed,HOST} from "./course.mjs";
const db=fixtureDb();seed(db);
const {worker,token,env,fetch:stub}=await ownerWorker();
// A stand-in for Claude, so the AI button can be tried without a key or a bill.
const spun={title:"Counter stand",spoken_hook:"Watch your feet at the counter.",on_screen_hook:"Try this while you cook",script:"Watch your feet at the counter.\nLet one hip soften.\nShift side to side, then stand tall.",visual_direction:"Knee height, then wide",setup:"Kitchen counter",cta:"Save this for later",caption:"While the kettle boils.",runtime_seconds:31};
// One upload link that goes nowhere: the page's upload is answered here.
const stream=fakeStream();let filedCount=0;
const places=[["lesson",1,"body_scan","Heavy shoulders"],["practice",1,"breathwork","Slow breath reset"],["practice",2,"somatic_awareness","Shoulder drops"]];
globalThis.fetch=async(url,init)=>{
 if(String(url).startsWith("https://"+HOST))return new Response(new Uint8Array([255,216,255]),{headers:{"Content-Type":"image/jpeg"}});
 if(!String(url).startsWith("https://api.anthropic.com/"))return stub(url,init);
 const body=JSON.parse(init.body);await new Promise(r=>setTimeout(r,1500));
 if(body.tools)return body.messages.length===1?uses(["search_library",{query:"",kind:"script"}]):body.messages.length===3?uses(["write_week",{week_id:"N01",overview:"This week is about noticing. Nothing to fix, just a lighter way to reach.",practice:"Pick one movement a day. Two minutes is plenty.",checkin:"Hi, it’s Mason. When did your shoulders feel lightest this week?"}],["write_week",{week_id:"N02",overview:"Catch your shoulders on the way up."}]):said("I wrote weeks 1 and 2 for Neck & Shoulders, including a check-in message. Week 1 still needs a lesson video.");
 if(JSON.stringify(body.system).includes("You file videos")){const [role,week_number,sub_pillar,title]=places[filedCount++%places.length];return said({...filed,role,week_number,sub_pillar,title,sure:filedCount!==3});}
 return said(spun);
};
for(const [port,flag] of [[18791,"disabled"],[18792,"enabled"]])createServer(async(q,s)=>{
 try{
  if(["/outside-close.js","/images/mp-monogram.webp"].includes(q.url)){s.setHeader("Content-Type",q.url.endsWith("js")?"text/javascript":"image/webp");s.end(await readFile(new URL("../../public"+q.url,import.meta.url)));return;}
  const chunks=[];for await(const c of q)chunks.push(c);
  const headers=new Headers({"Cf-Access-Jwt-Assertion":token});
  for(const k of ["content-type","content-length","cookie","sec-fetch-site","accept"])if(q.headers[k])headers.set(k,q.headers[k]);
  if(q.headers.origin==="http://localhost:"+port)headers.set("Origin",origin);
  const r=await worker.fetch(new Request(origin+q.url,{method:q.method,headers,redirect:"manual",body:chunks.length?Buffer.concat(chunks):undefined}),{...env,PRACTICE_DB:db,STREAM:stream.binding,PRACTICE_CONTENT_CURRICULUM:flag,ANTHROPIC_API_KEY:"fixture"},{waitUntil(){}});
  s.statusCode=r.status;for(const [k,v] of r.headers)s.appendHeader(k,v);
  s.end(Buffer.from(await r.arrayBuffer()));
 }catch(error){console.error(error);s.statusCode=500;s.end("Fixture server error");}
}).listen(port,"127.0.0.1");
console.log("Old board http://localhost:18791/admin/content · New board http://localhost:18792/admin/content");
