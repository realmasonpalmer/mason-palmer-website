// Opens and saves one Plan of Care deck. Called only after the owner's identity is verified.
// The signed intake is never changed: the owner's wording is kept beside it, by intake id,
// so it stays with the deck when an unmatched intake is later matched to a client.
import {safeAdminPost} from "./admin-action-forms.mjs";
import {PROGRAMS} from "./content-curriculum.mjs";
import {renderPlanOfCare,planOfCareHeaders,deckValues,DECK_FIELDS,DECK_LIMITS,RESULTS} from "./plan-of-care.mjs";
import {loadPortalPreview} from "./plan-of-care-portal.mjs";

const table=`CREATE TABLE IF NOT EXISTS practice_deck_edits(
 intake_id TEXT PRIMARY KEY,data TEXT NOT NULL,revision INTEGER NOT NULL CHECK(revision>=1),updated_at TEXT NOT NULL)`;
const missing=e=>/no such table: (?:\w+\.)?practice_deck_edits\b/i.test(String(e));
const MAX=40000;

export async function readDeckEdits(db,intakeId){
 try{
  const r=await db.prepare("SELECT data,revision FROM practice_deck_edits WHERE intake_id=?").bind(intakeId).first();
  return r?{edits:JSON.parse(r.data),revision:r.revision}:{edits:null,revision:0};
 }catch(e){if(missing(e))return {edits:null,revision:0};throw e;}
}
// Every known field must be present, as text, within its limit. Returns null otherwise.
export function cleanDeck(values){
 if(!values||typeof values!=="object"||Array.isArray(values)||Object.keys(values).length!==DECK_FIELDS.length)return null;
 const out={};
 for(const k of DECK_FIELDS){
  if(typeof values[k]!=="string")return null;
  const x=values[k].replace(/\s+/g," ").trim();
  if(k==="program"?x&&!Object.hasOwn(PROGRAMS,x):k.startsWith("score")?!/^(|[1-9]|10)$/.test(x):k.startsWith("result")?x&&!Object.hasOwn(RESULTS,x):x.length>DECK_LIMITS[k])return null;
  out[k]=x;
 }
 return out;
}
async function save(req,db,row,origin){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
 if(!safeAdminPost(req,origin))return reply({error:"Not saved. Reload this page."},403);
 const raw=await req.text();
 if(raw.length>MAX)return reply({error:"Not saved. The text is too long."},413);
 const {revision:seen,...fields}=Object.fromEntries(new URLSearchParams(raw)),values=cleanDeck(fields),revision=Number(seen);
 if(!values||!/^\d{1,9}$/.test(seen||""))return reply({error:"Not saved. Reload this page."},400);
 // A result needs something to describe, or it would silently never show.
 for(const i of [1,2,3]){
  if((values["before"+i]||values["after"+i])&&!values["measure"+i])return reply({error:`Name measurement ${i}, or clear its results.`},400);
  if(values["note"+i]&&!values["finding"+i])return reply({error:`Add observation ${i}, or clear its note.`},400);
 }
 await db.prepare(table).run();
 const data=JSON.stringify(values),now=new Date().toISOString();
 const r=revision===0
  ?await db.prepare("INSERT INTO practice_deck_edits(intake_id,data,revision,updated_at) VALUES(?,?,1,?) ON CONFLICT DO NOTHING").bind(row.id,data,now).run()
  :await db.prepare("UPDATE practice_deck_edits SET data=?,revision=revision+1,updated_at=? WHERE intake_id=? AND revision=?").bind(data,now,row.id,revision).run();
 return r.meta?.changes===1?reply({ok:true}):reply({error:"Not saved. This deck changed in another tab. Copy your text, then reload."},409);
}
// Returns null when this intake has no deck. GET, HEAD or POST only; the caller refuses the rest.
export async function planOfCarePage(req,db,row,{origin,back,promo=null}){
 if(!deckValues(row))return null;
 if(req.method==="POST"){
  try{return await save(req,db,row,origin);}
  catch{return Response.json({error:"Not saved. Try again in a minute."},{status:503,headers:{"Cache-Control":"private, no-store"}});}
 }
 const {edits,revision}=await readDeckEdits(db,row.id),v=deckValues(row,edits);
 const page=renderPlanOfCare(row,{back,promo,edits,revision,portal:await loadPortalPreview(db,v)});
 return new Response(req.method==="HEAD"?null:page,{headers:planOfCareHeaders});
}
