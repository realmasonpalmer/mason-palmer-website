// Local stand-ins for the Content board. Invented records, no real leads or clients.
import {DatabaseSync} from "node:sqlite";
import {generateKeyPairSync,sign} from "node:crypto";
import {readFile} from "node:fs/promises";

export const origin="https://masonpalmer.co";
export function fixtureDb(){
 const sql=new DatabaseSync(":memory:");
 const stmt=(q,args=[])=>({bind:(...a)=>stmt(q,a),all:async()=>({results:sql.prepare(q).all(...args)}),first:async()=>sql.prepare(q).get(...args)??null,run:async()=>({meta:{changes:Number(sql.prepare(q).run(...args).changes)}})});
 return {sql,prepare:q=>stmt(q),batch:async items=>{const out=[];for(const x of items)out.push(await x.run());return out;}};
}
const lesson=(program,week,sub,role="client_lesson",state="confirmed")=>({curriculum_version:1,program_id:program,pillar:week<5?"listen":week<9?"lengthen":"strengthen",sub_pillar:sub,week_number:week,lesson_id:(program==="lower_back"?"B":"N")+String(week).padStart(2,"0"),slot_id:(program==="lower_back"?"B":"N")+String(week).padStart(2,"0")+"-"+sub,asset_role:role,classification_state:state});
export const RECORDS={
 video:[{key:"V-1",video_title:"Why your back hates chairs",creator_handle:"@movewell",views:412000,outlier_ratio:"9.1",direct_video_url:"https://www.youtube.com/shorts/aqz-KE-bpKQ",original_script:"You are standing up wrong.\nMost people rock back and throw their hands out.\nPause when you reach the front of the chair.\nThen let your feet take the weight and stand up.",qualification_status:"ROUTE A",curriculum_version:1,program_id:"lower_back",pillar:"listen",sub_pillar:"somatic_awareness",asset_role:"source",classification_state:"proposed",classification_reason:"Notices effort while standing up"}],
 hook:[
  {key:"H-1",video_id:"V-1",source_url:"https://www.youtube.com/shorts/aqz-KE-bpKQ",creator:"@movewell",views:412000,outlier_ratio:"9.1",visual_opening:"Feet on the floor, camera at knee height",original_spoken_hook:"You are standing up wrong",original_on_screen_hook:"Stop doing this",original_script:"You are standing up wrong.\nMost people rock back and throw their hands out.\nPause when you reach the front of the chair.\nThen let your feet take the weight and stand up.",hook_verification_method:"Watched first 7 seconds",hook_pattern:"Name a daily habit, then show one small change",beats:"Habit, pause, small change, try it",...lesson("lower_back",1,"somatic_awareness","hook")},
  {key:"H-2",source_url:"https://example.test/not-a-video",creator:"@unknown",original_spoken_hook:"Nobody tells you this",classification_state:"universal",curriculum_version:1},
  {key:"H-3",adapted_hook:"Old hook, no labels"},
 ],
 script:[
  {key:"S-1",title:"Stand up like you mean it",spoken_hook:"Notice what your hands do when you stand.",on_screen_hook:"Watch your hands",script:"Notice what your hands do when you stand.\nSit near the front of the chair.\nLet your feet take the weight, then stand.",visual_direction:"Side view, full body",setup:"Chair by the window",runtime:32,cta:"Save this for later",caption:"One small change.",status:"READY TO FILM",quality_score:88,source_hook_id:"H-1",...lesson("lower_back",1,"somatic_awareness")},
  {key:"S-2",title:"Morning back scan",spoken_hook:"Before you get up, check in.",script_text:"Before you get up, check in.\nMove your attention from your hips to your ribs.",estimated_duration:"40 seconds",status:"ready_to_film",quality_score:81,setup:"Bed",...lesson("lower_back",2,"body_scan")},
  {key:"S-3",title:"Desk back in 30 seconds",spoken_hook:"Long sit? Try this.",full_script:"Long sit? Try this.",runtime:"30 seconds",status:"READY TO FILM",quality_score:95,setup:"Chair by the window",...lesson("lower_back",6,"mobility","social_short")},
  {key:"S-4",title:"Carry the groceries",spoken_hook:"Two bags, one easy walk.",script:"Two bags, one easy walk.",status:"READY TO FILM",quality_score:70,...lesson("lower_back",9,"functional_strength")},
  {key:"S-5",title:"Shoulders creep up",spoken_hook:"Where are your shoulders right now?",script:"Where are your shoulders right now?",status:"FILMED",...lesson("neck_shoulders",2,"somatic_awareness")},
  {key:"S-6",title:"Neck turn check",spoken_hook:"Look left. Now look right.",script:"Look left. Now look right.",status:"DRAFT",...lesson("neck_shoulders",3,"self_assessment")},
  {key:"S-7",title:"Old card <img src=x onerror=alert(1)>",status:"Needs revisions",source_hook_id:"H-GONE"},
  {key:"N01-1",title:"Legacy numbered clip",script_body:"Kept as it was",status:"POSTED",published_url:"https://youtube.com/shorts/aqz-KE-bpKQ",custom_note:"unknown field stays"},
 ],
 creator:[{key:"C-1",creator_name:"Move Well",handle:"@movewell",priority:"HIGH"}],
 run:[{key:"run-1",job_name:"Discovery",status:"COMPLETE",outcome:"20 videos"}],
 config:[{key:"max_videos",value:"25"}],
};
export function seed(db,records=RECORDS){
 db.sql.exec("CREATE TABLE IF NOT EXISTS practice_job_records (kind TEXT NOT NULL, key TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(kind,key))");
 const put=db.sql.prepare("INSERT INTO practice_job_records(kind,key,data,created_at) VALUES(?,?,?,?)");
 for(const [kind,rows] of Object.entries(records))for(const [i,{key,...data}] of rows.entries())put.run(kind,key,JSON.stringify(data),"2026-12-"+String(10+(i%18)).padStart(2,"0")+" 08:00:00");
}
// The real Worker with a throwaway sign-in, so pages include the real shell and security headers.
export async function ownerWorker(){
 const source=(await readFile(new URL("../../worker.js",import.meta.url),"utf8")).replace(/from "\.\/src\/([^"]+)"/g,(_,n)=>'from "'+new URL("../../src/"+n,import.meta.url).href+'"');
 const {default:worker}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
 const pair=generateKeyPairSync("rsa",{modulusLength:2048}),aud="content-fixture",iss="https://content-fixture.cloudflareaccess.com";
 const enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const claim=(more={})=>{const head=enc({alg:"RS256",kid:"content-fixture"})+"."+enc({iss,aud:[aud],email:"hello@masonpalmer.co",exp:Date.now()/1000+86400,...more});return head+"."+sign("RSA-SHA256",Buffer.from(head),pair.privateKey).toString("base64url");};
 return {worker,token:claim(),claim,env:{ADMIN_ACCESS_ISSUER:iss,ADMIN_ACCESS_AUD:aud},
  fetch:async url=>{if(String(url)===iss+"/cdn-cgi/access/certs")return Response.json({keys:[{...pair.publicKey.export({format:"jwk"}),kid:"content-fixture"}]});throw Error("No outside calls in fixtures: "+url);}};
}
