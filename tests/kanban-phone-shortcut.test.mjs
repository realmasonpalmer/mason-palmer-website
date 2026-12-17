import assert from "node:assert/strict";
import vm from "node:vm";
import {nextTask,taskScript} from "../src/next-task.mjs";
import {kanbanPanelScript} from "../src/kanban-inline.mjs";
class N{constructor(tag){this.tag=tag;this.dataset={};this.children=[];this.attrs={}}append(...n){this.children.push(...n)}setAttribute(k,v){this.attrs[k]=v}}
const task=(x)=>nextTask({id:"example",name:"Demo contact",kind:"b2c",stage:"new",communication:true,...x});
const entries=[task({phone:"(503) 222-3333"}),task({kind:"b2b",phone:"+1 503 222 3333"}),task({facebook:true,phone:"5032223333"}),task({kind:"instagram",handle:"demo",phone:"5032223333"}),task({phone:""}),task({phone:"call me"}),task({phone:"1-900-555-1234"}),{kind:"record",name:"No phone"}];
const cards=entries.map(t=>{const slot=new N("slot"),phoneSlot=new N("phone-slot");return {dataset:{task:JSON.stringify(t)},slot,phoneSlot,querySelector:q=>q==="[data-kanban-phone-slot]"?phoneSlot:slot}});
const document={querySelectorAll:()=>cards};
vm.runInNewContext(kanbanPanelScript,{document,el:(tag,text,cls)=>Object.assign(new N(tag),{textContent:text,className:cls}),URL});
for(const c of cards.slice(0,3)){assert.equal(c.slot.children.length,1);assert.equal(c.phoneSlot.children.length,1);assert.match(c.phoneSlot.children[0].href,/^\/admin\/contact\?kind=b2[bc]&id=example&tab=call$/);assert.match(c.phoneSlot.children[0].attrs["aria-label"],/Open CRM dialer/)}
assert.equal(cards[3].phoneSlot.children[0].href,"tel:+15032223333");
for(const c of cards.slice(4)){assert.equal(c.slot.children.length,1);assert.equal(c.phoneSlot.children.length,0);}
assert.match(kanbanPanelScript,/if\(kanbanSocial\(t\)&&!quickCall\)/);
assert.match(kanbanPanelScript,/conversationFirst=opensConversation\(t\)\|\|quickCall/);
new Function(taskScript);
console.log("Green call shortcuts and existing card actions verified across lead types, invalid numbers excluded.");
