// One menu for the whole job, shared by Content and the Course portal, in the order the work happens.
// Research is other people's work, kept with credit. Everything after it is Mason's own.
const e=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const content=params=>"/admin/content?"+new URLSearchParams(params);
export const RESEARCH=[["hooks","Hooks"],["videos","Videos"],["creators","Creators"]];
// Records the scheduled jobs write. Still here, just not in the way.
const BEHIND=[["settings","Job settings"],["runs","Job log"],["results","Results"],["brief","Brief"]];
// on: research, scripts, film, course, clients, or a tab under More. at(tab,view) keeps the current filters.
export function flowNav(on,{program="",at}={}){
 const go=at||((tab,view)=>content({tab,...(program?{program}:{}),...(view?{view}:{})})),course=program&&program!=="all"&&program!=="unassigned"&&program!=="universal"?"&program="+program:"";
 const steps=[["research","Research",go("hooks")],["scripts","Scripts",go("scripts")],["film","Film",go("scripts","film")],["course","Course","/admin/course"+(course?"?"+course.slice(1):"")],["clients","Clients","/admin/course?view=clients"+course]];
 const here=BEHIND.find(([k])=>k===on);
 return `<nav class="cb-nav" aria-label="Program work">${steps.map(([k,l,href])=>`<a ${k===on?'aria-current="page" ':""}href="${e(href)}">${l}</a>`).join("")}<details class="cb-pop" name="cb-pop"><summary${here?' data-on="yes"':""}>${here?here[1]:"More"}</summary><div class="cb-menu"><small>For the content jobs</small>${BEHIND.map(([k,l])=>`<a ${k===on?'aria-current="page" ':""}href="${e(content({tab:k}))}">${l}</a>`).join("")}</div></details></nav>`;
}
// The line under the menu: what this place holds, and its two or three views.
const line=(words,links)=>`<div class="cb-sub"><p>${words}</p><nav aria-label="Show">${links.map(([l,href,on])=>`<a ${on?'aria-current="true" ':""}href="${e(href)}">${l}</a>`).join("")}</nav></div>`;
export function flowNote(tab,view,at=(t,v)=>content({tab:t,...(v?{view:v}:{})})){
 if(RESEARCH.some(([k])=>k===tab))return line("Other people’s work, kept with credit. Clients never see it.",RESEARCH.map(([k,l])=>[l,k==="creators"?content({tab:k}):at(k),k===tab]));
 if(tab==="scripts"&&view!=="film")return line("Your own scripts.",[["Board",at("scripts"),view!=="coverage"],["By lesson",at("scripts","coverage"),view==="coverage"]]);
 return "";
}
export const flowCss=`
.cb-nav{flex-wrap:wrap;gap:.2rem clamp(1rem,2.4vw,1.6rem)}.cb-menu small{display:block;padding:.3rem .8rem;color:#625951}
.cb-sub{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.2rem 1.4rem;margin:-.5rem 0 1.1rem;color:#625951}.cb-sub p{margin:0}.cb-sub nav{display:flex;gap:1.3rem}.cb-sub a{display:flex;align-items:center;min-height:44px;color:#625951;font-weight:600;text-decoration:none;border-bottom:2px solid transparent}.cb-sub a[aria-current]{color:#292723;border-color:#292723}
@media(max-width:680px){.cb-nav{justify-content:flex-start!important;gap:.1rem 1.15rem!important}.cb-pop>.cb-menu{right:auto;left:0}}
`;
