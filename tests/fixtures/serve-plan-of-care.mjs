// node tests/fixtures/serve-plan-of-care.mjs
// Plan of Care decks for made-up clients: http://localhost:18795/ lists them.
// Everything is in memory. Nothing here can reach the live site.
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {fixtureDb,ownerWorker,origin} from "./content-board.mjs";
import {demoCourse} from "./course.mjs";
import {createFullIntakeTable} from "../../src/public-full-intake.mjs";
const db=fixtureDb(),port=18795;
await demoCourse(db);
await db.prepare(createFullIntakeTable.replace(" REFERENCES clients(id)","")).run();
const long="Get back to hiking Dog Mountain with my daughters without planning the whole day around my back, and still have the energy to cook dinner afterward";
const people=[
 ["Jordan Sample",[{area:"Neck and right shoulder",score:7},{area:"Upper back",score:4}],["Since spring, worse at my desk","Picking up my son","Paddle on the river again","My son turns five in June and wants to come along"]],
 ["MARGUERITE-ANNE Example",[{area:"Lower back, mostly on the left side after sitting for a long time",score:8},{area:"Left hip",score:5},{area:"Right knee",score:3}],["It started after moving house two years ago and is worse when I drive","Long car trips, gardening for more than twenty minutes and sleeping through the night",long,"I miss being the one who says yes when my family wants to go somewhere"]],
 ["Alex",[],["","","",""]],
];
const links=[];
for(const [i,[name,issues,goals]] of people.entries()){
 const id=`1234567${i}-1234-4abc-abcd-0123456789ab`;
 await db.prepare("INSERT INTO practice_full_intakes(id,version,name,email,phone,appointment_date,answers,signature) VALUES(?,?,?,?,?,?,?,?)").bind(id,3,name,`fixture${i}@example.test`,"+15035550100","",JSON.stringify({issues,goals}),'{"mode":"type","value":"Fixture"}').run();
 links.push(`<li><a href="/admin/intake-form?plan=${id}">${name}</a></li>`);
}
const {worker,token,env,fetch:stub}=await ownerWorker();globalThis.fetch=stub;
createServer(async(q,s)=>{
 try{
  const path=q.url.split("?")[0],type={css:"text/css",woff2:"font/woff2",webp:"image/webp"}[path.split(".").pop()];
  if(path==="/"){s.setHeader("Content-Type","text/html");s.end("<ul>"+links.join("")+"</ul>");return;}
  if(type&&!path.includes("..")){s.setHeader("Content-Type",type);s.end(await readFile(new URL("../../public"+path,import.meta.url)));return;}
  const chunks=[];for await(const c of q)chunks.push(c);
  const headers=new Headers({"Cf-Access-Jwt-Assertion":token});
  for(const k of ["content-type","content-length","sec-fetch-site"])if(q.headers[k])headers.set(k,q.headers[k]);
  if(q.headers.origin==="http://localhost:"+port)headers.set("Origin",origin);
  const r=await worker.fetch(new Request(origin+q.url,{method:q.method,headers,redirect:"manual",body:chunks.length?Buffer.concat(chunks):undefined}),{...env,PRACTICE_DB:db},{waitUntil(){}});
  s.statusCode=r.status;for(const [k,v] of r.headers)s.appendHeader(k,v);
  s.end(Buffer.from(await r.arrayBuffer()));
 }catch(error){console.error(error);s.statusCode=500;s.end("Fixture server error");}
}).listen(port,"127.0.0.1");
console.log("Decks: http://localhost:"+port+"/");
