// The client portal as it will look on someone's first day, for the portal slide. It is drawn by the
// portal's own screens from published lessons, so the slide can't promise something the portal isn't.
// No client's record is read, and nothing is marked as done.
import {PROGRAMS} from "./content-curriculum.mjs";
import {liveItems,liveWeeks} from "./course-publish.mjs";
import {ITEM,WEEK} from "./course-media.mjs";
import {loadEvery} from "./job-record-store.mjs";
import {accessFor,scheduleFrom,localDay,HOME_ZONE} from "./portal-rules.mjs";
import {opensFrom} from "./portal-admin.mjs";
import {clientScreen,clientFrame,clientCss} from "./portal-view.mjs";

export function portalPreview({first="",program="",items=[],texts=new Map(),opens=new Map(),now=Date.now()}={}){
 const program_id=PROGRAMS[program]?program:"neck_shoulders",starts_on=localDay(now,HOME_ZONE);
 const client={id:"preview",name:first,email:"",program_id,stage:"continuing",starts_on,ends_on:"",dates:scheduleFrom(starts_on,opens),time_zone:HOME_ZONE};
 const m={client,a:accessFor(client,now),items,texts,marks:new Map(),visits:null,preview:true,to:()=>"#",toggle:()=>"#",photo:x=>`/admin/course?photo=${x.media_id}`,file:()=>"#"};
 // Until lesson 1 is published, show the program outline rather than an empty week.
 const ready=items.some(x=>x.program_id===program_id&&x.week_number===1&&x.role==="lesson");
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/practice-type.css"><style>${clientCss}html{overflow:hidden}</style></head><body>${clientFrame(m,clientScreen(m,new URLSearchParams(ready?"":"screen=program")))}</body></html>`;
}
// A course that can't be read never keeps the deck from opening.
export async function loadPortalPreview(db,{first,program}){
 try{
  const [items,weeks]=await Promise.all([loadEvery(db,ITEM),loadEvery(db,WEEK)]),known=PROGRAMS[program]?program:"neck_shoulders";
  return portalPreview({first,program,items:liveItems(items),texts:liveWeeks(weeks),opens:opensFrom(new Map(weeks.map(w=>[w.key,w])))(known)});
 }catch{return portalPreview({first,program});}
}
