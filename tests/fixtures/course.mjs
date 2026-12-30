// Stand-ins for Cloudflare Stream and Claude, for the Course portal tests and the local preview.
export const HOST="customer-fixture.cloudflarestream.com";
export function fakeStream({ready=true,caption="ready",vtt="WEBVTT\n\n1\n00:00.000 --> 00:02.000\nLet your shoulders be heavy.\n\n2\n00:02.000 --> 00:04.000\nNow roll one <b>slowly</b>.",uploadURL="https://upload.videodelivery.net/one-time"}={}){
 const s={ready,caption,vtt,uploads:[],generated:[],off:false};
 s.binding={
  createDirectUpload:async p=>{if(s.off)throw Object.assign(Error("quota"),{name:"QuotaReachedError"});s.uploads.push(p);return {uploadURL,id:"vid"+s.uploads.length};},
  video:id=>({details:async()=>({id,readyToStream:s.ready,status:{state:s.ready===true?"ready":s.ready||"inprogress"},duration:42.4,hlsPlaybackUrl:`https://${HOST}/${id}/manifest/video.m3u8`}),generateToken:async()=>"signed."+id,
   captions:{generate:async()=>{s.generated.push(id);return {status:"inprogress"};},list:async()=>s.caption?[{language:"en",status:s.caption}]:[],get:async()=>new Response(s.vtt).body}}),
 };
 return s;
}
export const said=out=>Response.json({stop_reason:"end_turn",content:[{type:"thinking",thinking:"",signature:"sig"},{type:"text",text:typeof out==="string"?out:JSON.stringify(out)}]});
export const uses=(...calls)=>Response.json({stop_reason:"tool_use",content:[{type:"thinking",thinking:"",signature:"sig"},...calls.map(([name,input],i)=>({type:"tool_use",id:"tu"+i,name,input}))]});
export const filed={program_id:"neck_shoulders",sub_pillar:"body_scan",week_number:1,role:"lesson",title:"Heavy shoulders",description:"Notice how your shoulders rest.",script_id:"",sure:true,reason:"It scans the shoulders."};
// A made-up, part-built course: weeks 1 and 2 of Neck & Shoulders published, week 3 a draft, week 4 empty.
// The video is a public test film, so playback can be tried for real.
export async function demoCourse(db,now=Date.now()){
 const {ensureRecordTables,writeRecord}=await import("../../src/job-record-store.mjs"),{publishWeek}=await import("../../src/course-publish.mjs"),{placeOf}=await import("../../src/course-plan.mjs");
 await ensureRecordTables(db);
 const add=(id,role,program,week,sub,title,more={})=>writeRecord(db,"course_item","00000000-0000-4000-8000-0000000000"+id,{media:"video",youtube:"aqz-KE-bpKQ",state:"placed",role,...placeOf(program,week,sub).place,title,description:"Sample text. Move slowly and stop if anything feels sharp.",duration:240,...more});
 await add("01","lesson","neck_shoulders",1,"somatic_awareness","Notice your reach",{script_id:"S-5"});await add("02","practice","neck_shoulders",1,"breathwork","Slow breath reset");await add("03","practice","neck_shoulders",1,"body_scan","Shoulder scan");
 await add("04","lesson","neck_shoulders",2,"body_scan","When shoulders creep up");await add("05","practice","neck_shoulders",2,"somatic_awareness","Shoulder drops");
 await add("06","lesson","neck_shoulders",3,"self_assessment","Draft: looking to the side");
 await add("07","lesson","lower_back",1,"body_scan","Stand after sitting");await add("08","lesson","neck_shoulders",2,"anatomy","A short guide",{media:"text",role:"extra",youtube:null,duration:null});
 await writeRecord(db,"course_week","N01",{overview:"This week is about noticing. There is nothing to fix.",practice:"Pick one movement a day. Two minutes is plenty.",checkin:"How did reaching feel this week?"});
 for(const id of ["N01","N02","B01"])await publishWeek(db,id,now);
 // Two made-up clients who started 9 days ago: one has checked in, one has gone quiet.
 const {ensurePortalTables,saveClient,saveCheckin,setMark}=await import("../../src/portal-store.mjs"),{addDays,localDay,scheduleFrom,trialEnd,HOME_ZONE}=await import("../../src/portal-rules.mjs"),{checkinDue,didMark}=await import("../../src/portal-coach.mjs");
 await ensurePortalTables(db);const today=localDay(now,HOME_ZONE),start=addDays(today,-9);
 for(const [n,name,email] of [["91","Sam Sample","sam@example.test"],["92","Quinn Quiet","quinn@example.test"]]){
  const id="00000000-0000-4000-8000-0000000000"+n;await saveClient(db,id,{email,name,program_id:"neck_shoulders",stage:"trial",starts_on:start,ends_on:trialEnd(start),dates:scheduleFrom(start),time_zone:HOME_ZONE},now);
  if(n==="91"){for(const back of [1,2,4,5])await setMark(db,id,didMark(addDays(today,-back),1,"00000000-0000-4000-8000-000000000002"),now-back*86400000);await saveCheckin(db,id,checkinDue({starts_on:start},today),{feel:"easy",week:"better",block:"none",talk:"yes"},now);}
 }
}
