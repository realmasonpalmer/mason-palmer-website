import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {pipelineScript} from "../src/admin-lead-pipelines.mjs";
import {nextTask,taskScript} from "../src/next-task.mjs";
import {approvedProfile,approvedPost,kanbanCard} from "../src/kanban-inline.mjs";

function fixture(leads,{view="kanban",mockFetch,audio=false,prefs=new Map(),stageValue}={}){
 const elements=[],calls=[],handlers={};let focused,focusOptions;
 const list=view==="list",scroller={scrollLeft:120,scrollTop:25};
 const browser={scrollX:15,scrollY:545,open:(...args)=>calls.push(["external",...args]),scrollTo(x,y){this.scrollX=x;this.scrollY=y;}};
 if(audio){
  browser.localStorage={getItem:k=>prefs.get(k)??null,setItem:(k,v)=>prefs.set(k,v)};
  browser.AudioContext=class {
   state="suspended";currentTime=1;destination={};
   resume(){this.state="running";return Promise.resolve();}
   createOscillator(){return {frequency:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},start:()=>calls.push(["sound"]),stop(){}};}
   createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}};}
  };
 }
 const make=tag=>{
  const events={},attrs={},classes=new Set();
  const node={tag,attrs,dataset:{},children:[],hidden:false,open:false,classList:{add:v=>classes.add(v),remove:v=>classes.delete(v),contains:v=>classes.has(v),toggle:(v,on)=>on?classes.add(v):classes.delete(v)},
   setAttribute(k,v){attrs[k]=v;},removeAttribute(k){delete attrs[k];},addEventListener(k,fn){events[k]=fn;},append(...x){this.children.push(...x);},
   scrollIntoView(){},replaceChildren(){this.children=[];},showModal(){this.open=true;},close(){this.open=false;},focus(options){focused=this;focusOptions=options;},
   querySelector(s){if(s===".kanban-hide-contact")return find(this,e=>e.className==="kanban-hide-contact");if(s==="button")return find(this,e=>e.tag==="button");return null;},
   dispatch(k,ev={}){events[k]?.(ev);}
  };elements.push(node);return node;
 };
 const find=(e,p)=>e.children.flatMap(n=>[n,...walk(n)]).find(p);
 const walk=e=>e.children.flatMap(n=>[n,...walk(n)]);
 const cards=leads.map(x=>{
  const slot=make("div"),toggle=make("button"),data=make(list?"tr":"article"),booking=make("details");
  const stage=make("form"),archive=make("form");
  stage.cloneNode=()=>Object.assign(make("form"),{className:"stage-clone"});
  if(stageValue){
   const select={options:[{value:"new"},{value:stageValue}],value:"new"};
   stage.querySelector=s=>s==="select"?select:null;
   stage.requestSubmit=()=>calls.push(["move",select.value]);
  }
  archive.cloneNode=()=>Object.assign(make("form"),{className:"archive-clone"});
  booking.className="booking-fixture";
  data.dataset.task=JSON.stringify(nextTask(x));data.hasAttribute=v=>!list&&v==="data-kanban-inline";
  data.closest=s=>s==="[hidden]"&&data.hidden?data:list&&s===".lead-table-wrap"?scroller:null;
  data.querySelector=k=>({"[data-kanban-actions]":slot,"[data-kanban-toggle]":!list&&toggle,"[data-kanban-toggle],[data-task-open]":toggle,"[data-task-open]":list&&toggle,
   ".pipe-move:not([data-lead-archive-form])":list&&stage,"[data-lead-archive-form]":list&&archive,
   "[data-kanban-content]":!list&&{content:{cloneNode:()=>({querySelector:s=>s.startsWith(".pipe-card-history")?booking:stageValue&&s.startsWith(".pipe-move")?stage:null})}}})[k]||null;
  function click(k){const action=k==="action", target=action?slot.children[0]:toggle;
   const finder=action?"[data-kanban-next]":list?"[data-task-open]":"[data-kanban-toggle]";
   handlers.click({target:{closest:q=>q==="[data-task]"?data:q===finder?target:null},button:0});}
  function clickEmail(tab="email",quick=false){
   const link=Object.assign(make("a"),{href:"https://masonpalmer.co/admin/contact?kind="+x.kind+"&id="+x.id+"&tab="+tab});
   if(quick)link.classList.add("kanban-phone");
   const event={target:{closest:q=>q==="[data-task]"?data:q.startsWith("a[href")?link:null},button:0,preventDefault(){this.prevented=true;},stopPropagation(){}};
   handlers.click(event);
   return {link,event};
  }
  toggle.click=()=>click();
  return {slot,toggle,data,click,clickEmail};
 });
 const ctx={
  document:{createElement:make,body:make("body"),querySelector:()=>null,querySelectorAll:sel=>sel==="[data-task]"?cards.map(c=>c.data):list?[]:cards.map(({slot,toggle,click},i)=>({dataset:{task:JSON.stringify(nextTask(leads[i]))},querySelector:()=>slot})),addEventListener:(k,fn)=>{handlers[k]=fn;}},
  navigator:{clipboard:{writeText:async v=>calls.push(["copy",v])}},
  window:browser,
  location:{origin:"https://masonpalmer.co"},fetch:async(url,options)=>{calls.push([options?.method||"GET",url]);return mockFetch?mockFetch(url,options):{ok:false};},
  URL,URLSearchParams,setTimeout(){},clearTimeout(){},
 };
 vm.runInNewContext(taskScript,ctx);
 const box=()=>elements.find(x=>x.tag==="dialog");
 const elm=p=>find(box(),p);
 return {cards,calls,box,elm,browser,scroller,focused:()=>focused,focusOptions:()=>focusOptions};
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

test("Instagram shows one draft and opens only the selected comment’s exact post",()=>{
 const t=fixture([{kind:"instagram",handle:"example",id:"example",name:"Example",stage:"liked",dm_draft:"DM draft",comments:[
  {comment:"Draft A",post:"https://www.instagram.com/p/CorrectA/"},
  {comment:"Draft B",post:"https://www.instagram.com/reel/CorrectB/"}
 ]}]);
 t.cards[0].click("action");
 assert.equal(t.elm(e=>e.tag==="textarea").value,"Draft A");
 t.elm(e=>e.textContent==="Comment 2").onclick();
 assert.equal(t.elm(e=>e.tag==="textarea").value,"Draft B");
 t.elm(e=>e.textContent==="Copy comment & open post ↗").onclick();
 assert.deepEqual(t.calls.filter(c=>c[0]!=="GET"),[["copy","Draft B"],["external","https://www.instagram.com/reel/CorrectB/","_blank","noopener,noreferrer"]]);
 assert.ok(t.elm(e=>e.textContent==="Details & history"));
 assert.equal(t.elm(e=>e.className==="kanban-social-pane"),undefined);
 t.elm(e=>e.attrs["aria-label"]==="Close lead drawer").onclick();
 assert.equal(t.focused(),t.cards[0].slot.children[0]);
});
test("Facebook copies and opens the saved profile, or copies only with no exact URL",()=>{
 const sample={kind:"b2c",id:"abc",name:"Sample",stage:"new",facebook:true,dm_draft:"Fictional draft"};
 for(const url of ["https://www.facebook.com/saved.profile","https://www.facebook.com/search/people/?q=Sample",""]){
  const t=fixture([{...sample,facebook_url:url}]);t.cards[0].click();
  const exact=url.includes("saved.profile");
  t.elm(e=>e.textContent===(exact?"Copy DM & open profile ↗":"Copy DM")).onclick();
  const calls=[["copy","Fictional draft"]];
  if(exact)calls.push(["external","https://www.facebook.com/saved.profile","_blank","noopener,noreferrer"]);
  assert.deepEqual(t.calls.filter(c=>c[0]!=="GET"),calls);
  assert.ok(t.elm(e=>e.textContent==="Details & history"));
  assert.ok(t.elm(e=>e.className==="social-details"&&!e.open));
  assert.equal(t.box().open,true);
 }
});
test("Complete & Next logs one explicit action and skips hidden and completed leads",async()=>{
 const receipts=new Map([["completed",["dm"]]]),posted=[];
 const t=fixture(["first","filtered","completed","next"].map(id=>({kind:"b2c",id,name:id,stage:"new",facebook:true,dm_draft:"Draft for "+id})),{mockFetch:(u,opt)=>{
  const id=opt?.method==="POST"?opt.body.get("id"):new URL(u,"https://masonpalmer.co").searchParams.get("id");
  if(opt?.method==="POST"){posted.push(Object.fromEntries(opt.body));receipts.set(id,[opt.body.get("task")]);}
  return {ok:true,json:async()=>({completedTasks:receipts.get(id)||[],log:[]})};
 }});
 t.cards[1].data.hidden=true;
 t.cards[0].click();
 const button=t.elm(e=>e.textContent==="Complete & Next →");
 await Promise.all([button.onclick(),button.onclick()]);
 assert.equal(t.box().attrs["aria-label"],"next");
 assert.deepEqual(posted,[{action:"social-complete",kind:"b2c",id:"first",task:"dm"}]);
 assert.ok(!t.calls.some(c=>c[0]==="external"));
});
test("completion sound plays once after a new receipt, never on copy, repeats or failure",async()=>{
 const lead={kind:"instagram",handle:"a",id:"a",name:"A",stage:"commented",dm_draft:"draft"};
 for(const outcome of ["saved","duplicate","error"]){
  let confirm;
  const t=fixture([lead],{audio:true,mockFetch:(_,options)=>options?.method==="POST"?new Promise(resolve=>{confirm=()=>resolve(outcome==="error"?{ok:false}:{ok:true,json:async()=>({completed:outcome==="saved",completedTasks:["dm"]})});}):{ok:false}});
  t.cards[0].click();
  t.elm(e=>e.className==="social-copy").onclick();
  const b=t.elm(e=>e.className==="social-complete"),pending=b.onclick();
  void b.onclick();
  assert.equal(t.calls.filter(c=>c[0]==="sound").length,0);
  confirm();await pending;
  assert.equal(t.calls.filter(c=>c[0]==="sound").length,outcome==="saved"?1:0);
 }
});
test("muting completion sound persists while completion still advances",async()=>{
 const leads=["first","second"].map(handle=>({kind:"instagram",handle,id:handle,name:handle,stage:"commented",dm_draft:"draft"}));
 const prefs=new Map(),mockFetch=(_,options)=>({ok:true,json:async()=>options?.method==="POST"?{completed:true,completedTasks:["dm"]}:{completedTasks:[]}});
 const t=fixture(leads,{audio:true,prefs,mockFetch});
 t.cards[0].click();const checkbox=t.elm(e=>e.type==="checkbox");assert.equal(checkbox.checked,true);
 checkbox.checked=false;checkbox.dispatch("change");
 const reloaded=fixture(leads,{audio:true,prefs,mockFetch});
 reloaded.cards[0].click();assert.equal(reloaded.elm(e=>e.type==="checkbox").checked,false);
 await reloaded.elm(e=>e.className==="social-complete").onclick();
 assert.equal(reloaded.box().attrs["aria-label"],"second");
 assert.ok(!reloaded.calls.some(c=>c[0]==="sound"));
});

test("a failed completion leaves the current draft and card in place",async()=>{
 const t=fixture([{kind:"instagram",id:"a",handle:"a",name:"a",stage:"commented",dm_draft:"draft"}],{mockFetch:()=>({ok:false})});
 t.cards[0].click();const button=t.elm(e=>e.textContent==="Complete & Next →");
 await button.onclick();
 assert.equal(t.box().attrs["aria-label"],"a");assert.equal(button.disabled,false);
 assert.ok(t.elm(e=>e.textContent==="Could not mark complete. Try again."));
});

test("profile and post inputs reject non-profile routes and external lookalikes",()=>{
 assert.equal(approvedProfile("https://instagram.com.evil.example/alice","Instagram"),null);
 assert.equal(approvedProfile("https://www.facebook.com/search/people/?q=alice","Facebook"),null);
 assert.equal(approvedProfile("https://www.facebook.com/profile.php?id=42","Facebook")?.id,"Profile 42");
 assert.equal(approvedProfile("https://www.instagram.com/direct/","Instagram"),null);
 assert.equal(approvedPost("http://instagram.com/p/Example/"),null);
 assert.equal(approvedPost("https://www.instagram.com/fictional.user/p/CorrectPost/?igsh=tracking")?.url,"https://www.instagram.com/fictional.user/p/CorrectPost/");
 assert.equal(approvedPost("https://www.instagram.com/fictional.user/reel/CorrectReel/")?.id,"CorrectReel");
 assert.equal(approvedPost("https://www.instagram.com/fictional.user/reels/CorrectReel/"),null);
 assert.match(kanbanCard({key:"a",name:"Example",content:"<form></form>"}),/<template data-kanban-content><form>/);
});

test("drag still submits the server-signed form from a card template",()=>{
 const boardHandlers={},submissions=[];
 const select={value:"new",options:[{value:"new"},{value:"contacted"},{value:"engaged"},{value:"",disabled:true}]};
 const form={isConnected:false,querySelector:()=>select,requestSubmit(){submissions.push(select.value);}};
 const card={querySelector:key=>key==="[data-kanban-content]"?{content:{querySelector:key=>{assert.equal(key,"form.pipe-move:not([data-lead-archive-form])");return {querySelector:()=>select,cloneNode:()=>form};}}}:null,append(f){f.isConnected=true;}};
 const board={addEventListener:(event,fn)=>{boardHandlers[event]=fn;},querySelectorAll:()=>[]};
 vm.runInNewContext(pipelineScript,{document:{addEventListener(){},querySelector:q=>q===".pipe-board"?board:null,
  createElement:()=>({dataset:{},setAttribute(){},removeAttribute(){},addEventListener(){}}),body:{append(){}}},URL,URLSearchParams});
 boardHandlers.dragstart({target:{closest:()=>card},dataTransfer:{setData(){}}});
 const lane={dataset:{dropStage:"social"}},dataTransfer={};
 boardHandlers.dragover({target:{closest:()=>lane},dataTransfer,preventDefault(){assert.fail("disabled destination accepted");}});
 assert.equal(dataTransfer.dropEffect,"none");
 assert.deepEqual(submissions,[]);
 lane.dataset.dropStage="engaged";
 boardHandlers.dragover({target:{closest:()=>lane},dataTransfer,preventDefault(){}});
 assert.equal(dataTransfer.dropEffect,"move");
 boardHandlers.drop({target:{closest:()=>lane},preventDefault(){}});
 assert.deepEqual(submissions,["engaged"]);
 boardHandlers.dragstart({target:{closest:()=>card},dataTransfer:{setData(){}}});
 lane.dataset.dropStage="contacted";
 boardHandlers.dragover({target:{closest:()=>lane},dataTransfer,preventDefault(){}});
 assert.equal(dataTransfer.dropEffect,"move");
 boardHandlers.drop({target:{closest:()=>lane},preventDefault(){}});
 assert.deepEqual(submissions,["engaged","contacted"]);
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

test("B2B List opens the Kanban conversation directly and folds secondary controls",()=>{
 const t=fixture([{kind:"b2b",id:"biz",name:"Example Studio",stage:"new",email:"sample@example.test",communication:true}],{view:"list"});
 t.cards[0].click();
 assert.equal(t.box().open,true);
 const right=t.elm(e=>e.classList.contains("lead-conversation-first"));
 assert.equal(right.children[1].className,"lead-contact-pane");
 const src=new URL(t.elm(e=>e.tag==="iframe").src);
 assert.deepEqual([src.searchParams.get("layout"),src.searchParams.get("panel"),src.searchParams.get("tab"),src.searchParams.get("draft")],["full","dialer","email","coffee"]);
 assert.equal(t.elm(e=>e.textContent==="Next action"),undefined);
 assert.equal(t.elm(e=>e.textContent==="Hide contact tools"),undefined);
 assert.equal(t.elm(e=>e.className==="lead-drawer-secondary").open,false);
 assert.ok(t.elm(e=>e.textContent==="Contact and stage"));
 assert.ok(t.elm(e=>e.className==="task-add"));
 assert.ok(t.elm(e=>e.className==="stage-clone"));
 assert.ok(t.elm(e=>e.className==="archive-clone"));
 assert.ok(t.calls.every(c=>c[0]==="GET"));
 t.scroller.scrollLeft=0;t.scroller.scrollTop=0;t.browser.scrollX=0;t.browser.scrollY=0;
 let canceled=false;t.box().dispatch("cancel",{preventDefault(){canceled=true;}});
 assert.equal(canceled,true);assert.equal(t.box().open,false);
 assert.equal(t.focused(),t.cards[0].toggle);
 assert.equal(t.focusOptions().preventScroll,true);
 assert.deepEqual([t.scroller.scrollLeft,t.scroller.scrollTop,t.browser.scrollX,t.browser.scrollY],[120,25,15,545]);
});

test("B2C List defaults to Text, honors explicit Email, and returns focus to the triggering link",()=>{
 const t=fixture([{kind:"b2c",id:"person",name:"Sample",stage:"checkout",phone:"5035550100",email:"sample@example.test",communication:true}],{view:"list"});
 t.cards[0].click();
 assert.match(t.elm(e=>e.tag==="iframe").src,/tab=text/);
 t.elm(e=>e.attrs["aria-label"]==="Close lead drawer").onclick();
 const {link,event}=t.cards[0].clickEmail();
 assert.equal(event.prevented,true);
 assert.match(t.elm(e=>e.tag==="iframe").src,/tab=email/);
 t.elm(e=>e.attrs["aria-label"]==="Close lead drawer").onclick();
 assert.equal(t.focused(),link);
 assert.ok(t.calls.every(c=>c[0]==="GET"));
});

test("List uses the compact social drawer while no-contact B2B retains its fallback",()=>{
 const social=fixture([{kind:"b2c",id:"s",name:"Facebook sample",stage:"new",facebook:true,dm_draft:"Hey!"}],{view:"list"});
 social.cards[0].click();
 assert.equal(social.box().attrs["aria-label"],"Facebook sample");
 assert.ok(social.elm(e=>e.className==="social-work"));
 assert.ok(social.elm(e=>e.className==="task-add"));
 const missing=fixture([{kind:"b2b",id:"m",name:"No contacts",stage:"new",communication:true}],{view:"list"});
 missing.cards[0].click();
 assert.equal(missing.box().attrs["aria-label"],"Next task");
 assert.ok(missing.elm(e=>e.className==="task-add"));
});


test("Review DM gives a stuck Instagram lead a direct Contacted move without a second completion",async()=>{
 for(const stageValue of ["contacted","dmed"]){
  const t=fixture([{kind:"instagram",id:"stuck",handle:"stuck",name:"Stuck",stage:"new",dm_draft:"Draft"}],{
   stageValue,mockFetch:()=>({ok:true,json:async()=>({completedTasks:["dm"]})})
  });
  t.cards[0].click("action");
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(t.elm(e=>e.textContent==="DM already logged. Move this lead to Contacted."));
  t.elm(e=>e.textContent==="Move to Contacted").onclick();
  assert.deepEqual(t.calls.filter(c=>c[0]!=="GET"),[["move",stageValue]]);
 }
});


test("quick-call link opens the in-app dialer even on a Facebook card",()=>{
 for(const facebook of [false,true]){
  const t=fixture([{kind:"b2c",id:"abc",name:"Sample",stage:"new",phone:"5035550100",communication:true,facebook}]);
  const {event}=t.cards[0].clickEmail("call",true);
  assert.equal(event.prevented,true);assert.equal(t.box().open,true);
  const frame=t.elm(e=>e.tag==="iframe");assert.ok(frame);
  assert.equal(new URL(frame.src).searchParams.get("tab"),"call");
  assert.equal(new URL(frame.src).searchParams.get("id"),"abc");
  assert.equal(t.calls.some(([method])=>method==="POST"),false);
 }
});
