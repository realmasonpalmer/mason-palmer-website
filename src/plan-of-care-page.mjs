// One intake's Google Slides decks: open one, or make a new one from the template.
// Called only after the owner's identity is verified.
import {safeAdminPost} from "./admin-action-forms.mjs";
import {deckTags} from "./plan-of-care.mjs";
import {deckUrl} from "./plan-of-care-slides.mjs";

const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const problems={
 apis_off:"Turn on the Google Drive API and the Google Slides API in the site’s Google Cloud project, then reload.",
 not_shared_drive:"Move the template into a shared drive, then reload. Google doesn’t let the site save new decks anywhere else.",
 no_access:"The site can’t open the template. Add this address to the template’s shared drive as a Content manager, then reload:",
};
const link=(href,text,look="")=>`<a${look} target="_blank" rel="noopener noreferrer" href="${esc(href)}">${text}</a>`;
// Returns null when this intake can't fill a deck. GET, HEAD or POST only; the caller refuses the rest.
export async function planOfCarePage(req,row,{origin,back,slides,account="",render,when}){
 const tags=deckTags(row);
 if(!tags)return null;
 const problem=e=>problems[e?.reason]?`<p>${problems[e.reason]}</p>`+(e.reason==="no_access"&&account?`<p><strong>${esc(account)}</strong></p>`:""):"<p>Google Slides didn’t answer. Try again in a minute.</p>";
 const page=(body,status=200)=>render(`<p><a href="${esc(back)}">Back</a></p><h1>Plan of Care</h1><p>${esc(row.name)} · intake from ${esc(when(row.submitted_at))}</p>${body}<p>${link(deckUrl(slides.templateId),"Edit the template")}</p>`,status);
 if(req.method==="POST"){
  if(!safeAdminPost(req,origin))return page("<p>No deck was made. Reload this page and try again.</p>",403);
  try{await slides.make(row,tags);}
  catch(e){return page("<h2>No deck was made</h2>"+problem(e),503);}
  return new Response(null,{status:303,headers:{Location:new URL(req.url).pathname+new URL(req.url).search,"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
 }
 try{
  const [decks]=await Promise.all([slides.decks(row.id),slides.check()]);
  const list=decks.length?`<ul class="record-list">${decks.map(d=>`<li><strong>${esc(d.name)}</strong> · made ${esc(when(d.createdTime))} · ${link(deckUrl(d.id),"Open in Google Slides",' class="primary"')}</li>`).join("")}</ul>`:"<p>No deck yet.</p>";
  return page(`${list}<form method="post"><button class="primary">${decks.length?"Make another deck":"Make the deck"}</button></form><p class="muted">Copies your template as it is now and fills in this intake form’s answers. Edits you make to a deck stay in Google Slides.</p>`);
 }catch(e){return page("<h2>Google Slides isn’t ready</h2>"+problem(e),503);}
}
