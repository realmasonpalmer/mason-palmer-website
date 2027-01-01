// The spoken words of a saved original. Jobs often stored a paraphrase or a
// one-line hook. A remake needs the real transcript, or it has to stop.
function youtubeId(value){
 try{
  const u=new URL(value),host=u.hostname.replace(/^(www|m)\./,"");
  if(u.protocol!=="https:")return "";
  const id=host==="youtu.be"?u.pathname.slice(1):host==="youtube.com"?u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)\/?$/)?.[1]||u.searchParams.get("v"):"";
  return /^[\w-]{11}$/.test(id||"")?id:"";
 }catch{return "";}
}

const text=v=>typeof v==="string"?v.trim():typeof v==="number"?String(v):"";
export const TRANSCRIPT_FIELDS=["original_script","transcript","full_transcript","spoken_transcript","captions","caption_text","youtube_transcript","auto_transcript"];
const SUMMARY=/beat breakdown|paraphrased|not word for word|only the opening line|full transcript (?:is )?at|later speech i|opening line is verbatim|says:\s|shows:\s|cta:\s/i;
const PARTIAL=/auto-caption|spoken hook not verified|audio not heard|\(partial\)/i;

export function isSummary(value){
 const s=text(value);
 return Boolean(s&&(SUMMARY.test(s)||PARTIAL.test(s)));
}
export function isUsableTranscript(value){
 const s=text(value);
 if(s.length<80||isSummary(s))return false;
 const words=s.split(/\s+/).filter(Boolean);
 return words.length>=18;
}
export function savedTranscript(...rows){
 const found=[];
 for(const row of rows){
  if(!row)continue;
  for(const key of TRANSCRIPT_FIELDS)if(text(row[key]))found.push(text(row[key]));
 }
 const usable=found.filter(isUsableTranscript).sort((a,b)=>b.length-a.length)[0]||"";
 const summary=found.find(isSummary)||"";
 return {usable,summary,any:found[0]||""};
}
export function transcriptState(...rows){
 const saved=savedTranscript(...rows);
 if(saved.usable)return {state:"full",text:saved.usable};
 if(saved.summary||saved.any)return {state:"summary",text:saved.summary||saved.any};
 return {state:"missing",text:""};
}
const captionText=data=>{
 if(!data||typeof data!=="object")return "";
 if(Array.isArray(data.events)){
  return data.events.flatMap(e=>e.segs||[]).map(s=>s.utf8||"").join(" ").replace(/\s+/g," ").trim();
 }
 return "";
};
const xmlText=raw=>String(raw||"").replace(/<[^>]+>/g," ").replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g," ").trim();
async function readBody(r){
 const raw=await r.text();
 if(!raw)return "";
 try{return captionText(JSON.parse(raw))||"";}catch{return xmlText(raw);}
}
async function captionsFromPlayer(videoId,fetcher){
 const r=await fetcher("https://www.youtube.com/youtubei/v1/player?prettyPrint=false",{
  method:"POST",redirect:"manual",signal:AbortSignal.timeout(12000),
  headers:{"Content-Type":"application/json","User-Agent":"com.google.android.youtube/19.29.37 (Linux; U; Android 14) gzip"},
  body:JSON.stringify({context:{client:{clientName:"ANDROID",clientVersion:"19.29.37",hl:"en",gl:"US",androidSdkVersion:34}},videoId}),
 });
 if(!r.ok)return "";
 let data;
 try{data=await r.json();}catch{return "";}
 const tracks=data?.captions?.playerCaptionsTracklistRenderer?.captionTracks||[];
 const track=tracks.find(t=>t.languageCode==="en"&&t.kind!=="asr")||tracks.find(t=>t.languageCode==="en")||tracks[0];
 if(!track?.baseUrl||!/^https:\/\/www\.youtube\.com\//.test(track.baseUrl))return "";
 const cap=await fetcher(track.baseUrl+(track.baseUrl.includes("?")?"&":"?")+"fmt=json3",{redirect:"manual",signal:AbortSignal.timeout(12000)});
 return cap.ok?readBody(cap):"";
}
async function captionsFromTimedText(videoId,fetcher){
 for(const q of [`v=${videoId}&lang=en&fmt=json3`,`v=${videoId}&lang=en&kind=asr&fmt=json3`,`v=${videoId}&lang=en`]){
  try{
   const r=await fetcher("https://www.youtube.com/api/timedtext?"+q,{redirect:"manual",signal:AbortSignal.timeout(8000)});
   if(!r.ok)continue;
   const got=await readBody(r);
   if(isUsableTranscript(got))return got;
  }catch{/* Try the next caption address. */}
 }
 return "";
}
export async function fetchYoutubeTranscript(url,fetcher=fetch){
 const id=youtubeId(url);
 if(!id)return "";
 try{
  const fromPlayer=await captionsFromPlayer(id,fetcher);
  if(isUsableTranscript(fromPlayer))return fromPlayer;
 }catch{/* The watch captions are a second try. */}
 try{return await captionsFromTimedText(id,fetcher);}catch{return "";}
}
export const MISSING_TRANSCRIPT="The full original script isn’t available. What was saved is missing or only a summary, so a matching script can’t be written. Open the original, copy the transcript, paste it as Original script on the source card, then try again. Nothing was created.";
export async function resolveTranscript({rows=[],urls=[],fetcher=fetch}={}){
 const saved=savedTranscript(...rows);
 if(saved.usable)return {text:saved.usable,from:"saved"};
 for(const url of [...new Set(urls.filter(Boolean))]){
  const got=await fetchYoutubeTranscript(url,fetcher);
  if(isUsableTranscript(got))return {text:got,from:"youtube"};
 }
 return {missing:true,reason:saved.summary||saved.any?"summary":"missing",message:MISSING_TRANSCRIPT};
}
