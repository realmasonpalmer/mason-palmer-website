// Makes a Plan of Care deck in Google Slides: copy the owner's template, then fill in its {{tags}}.
// Decks live only in Google Drive. Nothing about them is saved on this site.
export const TEMPLATE_ID="1uaCGpy94RtYBaBB06CTQtYpN4N7J6YSkDEDsVz4bpaA";
const SCOPE="https://www.googleapis.com/auth/drive";
const drive="https://www.googleapis.com/drive/v3/files",slides="https://slides.googleapis.com/v1/presentations/";
const EMU=12700; // per point
const fileId=/^[A-Za-z0-9_-]{10,200}$/;
export const deckUrl=id=>"https://docs.google.com/presentation/d/"+id+"/edit";

// `reason` says what the owner can do about it.
export class SlidesError extends Error{constructor(reason){super("slides_"+reason);this.reason=reason;}}
const reasonFor=(status,text)=>/SERVICE_DISABLED|accessNotConfigured/.test(text)?"apis_off":/storageQuotaExceeded/.test(text)?"not_shared_drive":[401,403,404].includes(status)?"no_access":"unavailable";

const tagPattern=()=>/\{\{\s*(\w+)\s*\}\}/g;
const textOf=text=>(text?.textElements||[]).map(x=>x.textRun?.content||"").join("");
const tagsIn=text=>[...text.matchAll(tagPattern())].map(m=>({literal:m[0],name:m[1].toLowerCase()}));
// Shapes on a slide with their drawn size in points, looking inside groups.
function shapesIn(elements=[],sx=1,sy=1){
 return elements.flatMap(e=>{
  const x=sx*(e.transform?.scaleX??1),y=sy*(e.transform?.scaleY??1);
  if(e.elementGroup)return shapesIn(e.elementGroup.children,x,y);
  return e.shape?[{id:e.objectId,text:e.shape.text,w:Math.abs(x)*(e.size?.width?.magnitude||0)/EMU,h:Math.abs(y)*(e.size?.height?.magnitude||0)/EMU}]:[];
 });
}
const cellTexts=elements=>(elements||[]).flatMap(e=>e.elementGroup?cellTexts(e.elementGroup.children):(e.table?.tableRows||[]).flatMap(r=>(r.tableCells||[]).map(c=>textOf(c.text))));
// Slides never shrinks text by itself. Estimate the height, and step the size down only when the
// filled text needs more room than both its box and the template's own wording.
const heightOf=(text,size,w)=>text.replace(/\n$/,"").split("\n").reduce((n,line)=>n+Math.max(1,Math.ceil(line.length*size*.5/w)),0)*size*1.2;
const widest=text=>Math.max(...text.split(/\s+/).map(x=>x.length));
export function fitSize(before,after,size,{w,h}){
 if(!(w>0&&h>0&&size>0))return size;
 const room=Math.max(h,heightOf(before,size,w)),floor=Math.min(size,12);
 let s=size;
 while(s>floor&&(heightOf(after,s,w)>room||widest(after)*s*.58>w))s--;
 return Math.max(s,floor);
}
// The edits that turn a fresh copy of the template into one client's deck.
export function fillRequests(presentation,tags){
 const known=t=>Object.hasOwn(tags,t.name),value=t=>tags[t.name],remove=[],resize=[],literals=new Map();
 for(const slide of presentation.slides||[]){
  const shapes=shapesIn(slide.pageElements).map(s=>({...s,full:textOf(s.text)})).map(s=>({...s,tags:tagsIn(s.full).filter(known)}));
  const cells=cellTexts(slide.pageElements).flatMap(tagsIn).filter(known),all=[...shapes.flatMap(s=>s.tags),...cells];
  if(!all.length)continue;
  // A slide built only from answers the client left blank has nothing to say.
  if(all.every(t=>!value(t))){remove.push({deleteObject:{objectId:slide.objectId}});continue;}
  for(const t of cells)literals.set(t.literal,value(t));
  for(const s of shapes){
   if(!s.tags.length)continue;
   if(s.tags.every(t=>!value(t))){remove.push({deleteObject:{objectId:s.id}});continue;}
   for(const t of s.tags)literals.set(t.literal,value(t));
   const after=s.full.replace(tagPattern(),(m,n)=>Object.hasOwn(tags,n.toLowerCase())?tags[n.toLowerCase()]:m);
   for(const e of s.text.textElements){
    const size=e.textRun?.style?.fontSize?.magnitude;
    if(!size||!tagsIn(e.textRun.content).some(known))continue;
    const fit=fitSize(s.full,after,size,s);
    if(fit<size)resize.push({updateTextStyle:{objectId:s.id,textRange:{type:"FIXED_RANGE",startIndex:e.startIndex||0,endIndex:e.endIndex},style:{fontSize:{magnitude:fit,unit:"PT"}},fields:"fontSize"}});
   }
  }
 }
 // An answer that itself contains a tag must not be filled a second time.
 const plain=v=>String(v).replace(/\{\{|\}\}/g,"");
 return [...remove,...resize,...[...literals].map(([text,v])=>({replaceAllText:{containsText:{text,matchCase:true},replaceText:plain(v)}}))];
}

// `token(scope, signal)` returns an access token for the site's own Google service account.
export function slidesClient(token,{templateId=TEMPLATE_ID}={}){
 const signal=()=>AbortSignal.timeout(20000);
 let auth;
 const call=async(url,init={})=>{
  let r;
  try{
   auth||=token(SCOPE,signal());
   r=await fetch(url,{...init,signal:signal(),headers:{Authorization:"Bearer "+await auth,...(init.body?{"Content-Type":"application/json"}:{})}});
  }catch{throw new SlidesError("unavailable");}
  if(!r.ok)throw new SlidesError(reasonFor(r.status,await r.text().catch(()=>"")));
  return r.json();
 };
 return {
  templateId,
  // Says why a deck can't be made yet, before the owner tries.
  async check(){
   const t=await call(`${drive}/${templateId}?supportsAllDrives=true&fields=driveId,trashed`);
   if(t.trashed)throw new SlidesError("no_access");
   if(!t.driveId)throw new SlidesError("not_shared_drive");
  },
  async decks(intakeId){
   if(!/^[A-Za-z0-9-]{1,64}$/.test(intakeId))return [];
   const q=new URLSearchParams({q:`appProperties has { key='intake' and value='${intakeId}' } and trashed=false`,orderBy:"createdTime desc",pageSize:"20",fields:"files(id,name,createdTime)",supportsAllDrives:"true",includeItemsFromAllDrives:"true",corpora:"allDrives"});
   return ((await call(drive+"?"+q)).files||[]).filter(f=>fileId.test(f.id));
  },
  // Always starts from the template as it is right now, so the owner's latest edits are used.
  async make(row,tags,now=new Date()){
   const day=new Intl.DateTimeFormat("en-US",{timeZone:"America/Los_Angeles",month:"short",day:"numeric",year:"numeric"}).format(now);
   const copy=await call(`${drive}/${templateId}/copy?supportsAllDrives=true&fields=id`,{method:"POST",body:JSON.stringify({name:"Plan of Care · "+String(row.name||"Client").trim()+" · "+day,appProperties:{intake:row.id}})});
   if(!fileId.test(copy.id||"")||copy.id===templateId)throw new SlidesError("unavailable");
   try{
    const requests=fillRequests(await call(slides+copy.id),tags);
    if(requests.length)await call(slides+copy.id+":batchUpdate",{method:"POST",body:JSON.stringify({requests})});
   }catch(e){
    // Never leave a half-filled deck beside the finished ones.
    await call(`${drive}/${copy.id}?supportsAllDrives=true&fields=id`,{method:"PATCH",body:JSON.stringify({trashed:true})}).catch(()=>{});
    throw e;
   }
   return copy.id;
  },
 };
}
