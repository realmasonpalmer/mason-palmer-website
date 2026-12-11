import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {pipelineScript} from "../src/admin-lead-pipelines.mjs";
import {nextTask,taskScript} from "../src/next-task.mjs";
import {approvedProfile,approvedPost,kanbanCard} from "../src/kanban-inline.mjs";

function fixture(leads){
 const elements=[],calls=[],handlers={};let focused;
 const make=tag=>{
  const events={},attrs={},classes=new Set();
  const node={tag,attrs,dataset:{},children:[],hidden:false,open:false,classList:{add:v=>classes.add(v),remove:v=>classes.delete(v),contains:v=>classes.has(v),toggle:(v,on)=>on?classes.add(v):classes.delete(v)},
   setAttribute(k,v){attrs[k]=v;},removeAttribute(k){delete attrs[k];},addEventListener(k,fn){events[k]=fn;},append(...x){this.children.push(...x);},
   scrollIntoView(){},replaceChildren(){this.children=[];},showModal(){this.open=true;},close(){this.open=false;},focus(){focused=this;},
   querySelector(s){if(s===".kanban-hide-contact")return find(this,e=>e.className==="kanban-hide-contact");if(s==="button")return find(this,e=>e.tag==="button");return null;},
   dispatch(k,ev={}){events[k]?.(ev);}
  };elements.push(node);return node;
 };
 const find=(e,p)=>e.children.flatMap(n=>[n,...walk(n)]).find(p);
 const walk=e=>e.children.flatMap(n=>[n,...walk(n)]);
 const cards=leads.map(x=>{
  const slot=make("div"),toggle=make("button"),data=make("article"),booking=make("details");
  booking.className="booking-fixture";
  data.dataset.task=JSON.stringify(nextTask(x));data.hasAttribute=v=>v==="data-kanban-inline";
  data.querySelector=k=>({"[data-kanban-actions]":slot,"[data-kanban-toggle]":toggle,"[data-kanban-content]":{content:{cloneNode:()=>({querySelector:s=>s.startsWith(".pipe-card-history")?booking:null})}}})[k]||null;
  function click(k){const target=k==="action"?slot.children[0]:toggle;
   handlers.click({target:{closest:q=>q==="[data-task]"?data:q===(k==="action"?"[data-kanban-next]":"[data-kanban-toggle]")?target:null},button:0});}
  return {slot,toggle,click};
 });
 const ctx={
  document:{createElement:make,body:make("body"),querySelectorAll:()=>cards.map(({slot,toggle,click},i)=>({dataset:{task:JSON.stringify(nextTask(leads[i]))},querySelector:()=>slot})),addEventListener:(k,fn)=>{handlers[k]=fn;}},
  navigator:{clipboard:{writeText:async v=>calls.push(["copy",v])}},
  window:{open:(...args)=>calls.push(["external",...args])},
  location:{origin:"https://masonpalmer.co"},fetch:async(url,options)=>{calls.push([options?.method||"GET",url]);return {ok:false};},
  URL,URLSearchParams,setTimeout(){},clearTimeout(){},
 };
 vm.runInNewContext(taskScript,ctx);
 const box=()=>elements.find(x=>x.tag==="dialog");
 const elm=p=>find(box(),p);
 return {cards,calls,box,elm,focused:()=>focused};
}

test("clicking a card opens one drawer without expanding the card; the next action is already visible",()=>{
 const t=fixture([{kind:"b2c",id:"abc",name:"Sample",stage:"checkout",phone:"5035550100",communication:true}]);
 assert.equal(t.cards[0].slot.children[0].className,"kanban-primary");
 assert.equal(t.cards[0].slot.children[0].textContent,"Text them to finish booking");
 t.cards[0].click();
 assert.equal(t.box().open,true);
 assert.ok(t.elm(e=>e.textContent==="Booking"));
 assert.ok(t.elm(e=>e.textContent==="Contact details"));
 assert.equal(t.cards[0].toggle.attrs["aria-expanded"],undefined);
 assert.equal(t.cards[0].toggle.attrs["aria-current"],"true");
 t.elm(e=>e.attrs["aria-label"]==="Close lead drawer").onclick();
 assert.equal(t.box().open,false);
 assert.equal(t.focused(),t.cards[0].toggle);
});

test("Instagram copies the chosen comment and opens only its matching post in Chrome",async()=>{
 const t=fixture([{kind:"instagram",handle:"example",id:"example",name:"Example",stage:"liked",dm_draft:"DM draft",comments:[
  {comment:"Draft A",post:"https://www.instagram.com/p/CorrectA/"},
  {comment:"Draft B",post:"https://www.instagram.com/reel/CorrectB/"},
  {comment:"Draft C",post:"https://elsewhere.example/p/unsafe"}
 ]}]);
 t.cards[0].click("action");
 const draft=t.elm(e=>e.children.some(c=>c.textContent==="Comment 2"&&c.tag==="h3"));
 assert.ok(draft);
 draft.children.at(-1).onclick();
 assert.deepEqual(t.calls.filter(c=>c[0]!=="GET"),[["copy","Draft B"],["external","https://www.instagram.com/reel/CorrectB/","_blank","noopener,noreferrer"]]);
 assert.equal(t.box().open,true);
 assert.equal(t.elm(e=>e.tag==="a"&&e.textContent==="Instagram ↗").href,"https://www.instagram.com/example/");
 assert.equal(t.elm(e=>e.className==="kanban-social-pane"),undefined);
 t.elm(e=>e.attrs["aria-label"]==="Close lead drawer").onclick();
 assert.equal(t.focused(),t.cards[0].slot.children[0]);
});

test("Facebook opens the exact saved profile and copy-only never opens a search",()=>{
 const sample={kind:"b2c",id:"abc",name:"Sample",stage:"new",facebook:true,dm_draft:"Fictional draft"};
 for(const url of ["https://www.facebook.com/saved.profile","https://www.facebook.com/search/people/?q=Sample",""]){
  const t=fixture([{...sample,facebook_url:url}]);t.cards[0].click();
  const exact=url.includes("saved.profile");
  t.elm(e=>e.textContent===(exact?"Copy & open Facebook":"Copy DM")).onclick();
  const calls=[["copy","Fictional draft"]];
  if(exact)calls.push(["external",url,"_blank","noopener,noreferrer"]);
  assert.deepEqual(t.calls.filter(c=>c[0]!=="GET"),calls);
  const link=t.elm(e=>e.tag==="a"&&e.textContent==="Facebook ↗");
  if(exact){assert.equal(link.href,url);assert.equal(link.target,"_blank");}
  else{assert.equal(link,undefined);assert.ok(t.elm(e=>e.textContent==="No exact Facebook profile saved."));}
  assert.equal(t.box().open,true);
 }
});
test("profile and post inputs reject non-profile routes and external lookalikes",()=>{
 assert.equal(approvedProfile("https://instagram.com.evil.example/alice","Instagram"),null);
 assert.equal(approvedProfile("https://www.facebook.com/search/people/?q=alice","Facebook"),null);
 assert.equal(approvedProfile("https://www.facebook.com/profile.php?id=42","Facebook")?.id,"Profile 42");
 assert.equal(approvedProfile("https://www.instagram.com/direct/","Instagram"),null);
 assert.equal(approvedPost("http://instagram.com/p/Example/"),null);
 assert.match(kanbanCard({key:"a",name:"Example",content:"<form></form>"}),/<template data-kanban-content><form>/);
});

test("drag still submits the server-signed form from a card template",()=>{
 const boardHandlers={},submissions=[];
 const select={value:"new",options:[{value:"new"},{value:"contacted"}]};
 const form={isConnected:false,querySelector:()=>select,requestSubmit(){submissions.push(select.value);}};
 const card={querySelector:key=>key==="[data-kanban-content]"?{content:{querySelector:()=>({cloneNode:()=>form})}}:null,append(f){f.isConnected=true;}};
 const board={addEventListener:(event,fn)=>{boardHandlers[event]=fn;},querySelectorAll:()=>[]};
 vm.runInNewContext(pipelineScript,{document:{addEventListener(){},querySelector:q=>q===".pipe-board"?board:null,
  createElement:()=>({dataset:{},setAttribute(){},removeAttribute(){},addEventListener(){}}),body:{append(){}}},URL,URLSearchParams});
 boardHandlers.dragstart({target:{closest:()=>card},dataTransfer:{setData(){}}});
 boardHandlers.drop({target:{closest:()=>({dataset:{dropStage:"contacted"}})},preventDefault(){}});
 assert.deepEqual(submissions,["contacted"]);
 assert.equal(form.hidden,true);
});

test("opening a B2C card loads the full conversation first, with Text already chosen",()=>{
 const t=fixture([{kind:"b2c",id:"abc",name:"Sample",stage:"checkout",phone:"5035550100",email:"person@example.test",communication:true}]);
 t.cards[0].click();
 const right=t.elm(e=>e.classList.contains("lead-conversation-first"));
 assert.equal(right.children[1].className,"lead-contact-pane");
 const src=new URL(t.elm(e=>e.tag==="iframe").src);
 assert.equal(src.searchParams.get("tab"),"text");
 assert.equal(src.searchParams.get("layout"),"full");
 assert.equal(t.elm(e=>e.textContent==="Next action"),undefined);
 assert.equal(t.elm(e=>e.textContent==="Drafts"),undefined);
 assert.equal(t.elm(e=>e.className==="booking-fixture").open,false);
 assert.ok(t.calls.every(c=>c[0]==="GET"));
 t.elm(e=>e.attrs["aria-label"]==="Close lead drawer").onclick();
 assert.equal(t.focused(),t.cards[0].toggle);
});
test("opening a B2B card without a phone opens Email without dispatching",()=>{
 const t=fixture([{kind:"b2b",id:"biz",name:"Example Studio",stage:"new",email:"sample@example.test",communication:true}]);
 t.cards[0].click();
 const src=new URL(t.elm(e=>e.tag==="iframe").src);
 assert.equal(src.searchParams.get("tab"),"email");
 assert.ok(t.calls.every(c=>c[0]==="GET"));
});
