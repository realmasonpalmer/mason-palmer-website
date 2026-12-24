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
