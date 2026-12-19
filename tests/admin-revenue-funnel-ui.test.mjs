import assert from "node:assert/strict";
import vm from "node:vm";
import {kanbanDashboardMarkup,revenueActionsScript} from "../src/admin-kanban-dashboard.mjs";
class Node{
 constructor(){this.textContent="";this.children=[];this.listeners={};this.classList={toggle(){}};this.open=false;this.hidden=false;this.style={};}
 addEventListener(k,f){this.listeners[k]=f;}
 fire(k,e={}){return this.listeners[k]?.(e);}
 showModal(){this.open=true}
 close(){this.open=false;this.fire("close")}
 focus(){}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes}
 querySelector(s){return this.nodes?.[s]}
}
const names=["total","free","packages","cash","period","status","body","note","breakdown","close","cancelled","paid","band-0","band-1","band-2","band-3","ratio-1","ratio-2","ratio-3","per-action","action-mix"];
assert.doesNotMatch(kanbanDashboardMarkup,/Contact records reached/);
for(const id of names)assert.match(kanbanDashboardMarkup,new RegExp("data-history-"+id+"(?:[ >])"));
const history=new Node(),drawer=new Node(),trigger=new Node(),open=new Node();
history.nodes=Object.fromEntries(names.map(k=>["[data-history-"+k+"]",new Node()]));
history.nodes["[data-history-period]"].value="30";
const form=new Node();form.elements={category:new Node(),quantity:new Node()};
drawer.nodes={"[data-revenue-form]":form,"[data-revenue-summary]":new Node(),"[data-revenue-status]":new Node(),"[data-revenue-breakdown]":new Node(),"[data-revenue-close]":new Node()};
trigger.nodes={"[data-revenue-total]":new Node()};
const report={total:420,knownContacts:185,appointmentsBooked:24,freeBookings:12,verifiedPaidBookings:9,packageVisitBookings:2,otherBookings:1,appointmentsCanceled:2,freeCanceled:1,packagesSold:3,cashCents:350099,unattributed:30,through:"2026-12-17",from:"2026-11-18",breakdown:{dm:270,email:80,text:40,call:20,social:5,stage:5,other:0}};
const requests=[];
const document={querySelector(s){return ({"[data-kd-revenue]":trigger,"[data-revenue-drawer]":drawer,"[data-kd-history]":open,"[data-history-drawer]":history})[s]},createElement(){return new Node()},addEventListener(){}};
const context={document,window:{addEventListener(){},setInterval(){}},AbortSignal,URLSearchParams,Intl,encodeURIComponent,Number,fetch:async url=>{requests.push(url);return {ok:true,json:async()=>url.includes("history=")?report:{total:40,goal:100,breakdown:{}}}},crypto};
vm.runInNewContext(revenueActionsScript,context);
open.fire("click");
await new Promise(r=>setImmediate(r));
assert.equal(history.open,true);assert.equal(history.nodes["[data-history-body]"].hidden,false);
assert.equal(history.nodes["[data-history-cash]"].textContent,"$3,500.99");
assert.equal(history.nodes["[data-history-packages]"].textContent,"3");
assert.equal(history.nodes["[data-history-per-action]"].hidden,false);
assert.equal(history.nodes["[data-history-per-action]"].children[0].textContent,"$8.34");
assert.equal(history.nodes["[data-history-free]"].textContent,"12");
assert.equal(history.nodes["[data-history-paid]"].textContent,"9");
assert.match(history.nodes["[data-history-note]"].textContent,/2 package-credit visits · 1 other\/unpaid visits/);
assert.equal(history.nodes["[data-history-cancelled]"].textContent,"1 later canceled");
assert.equal(history.nodes["[data-history-ratio-1]"].textContent,"2.9% of revenue actions");
assert.equal(history.nodes["[data-history-ratio-2]"].textContent,"75.0% of free appointments");
assert.equal(history.nodes["[data-history-ratio-3]"].textContent,"33.3% of paid appointments");
const band0=history.nodes["[data-history-band-0]"].style.clipPath;
assert.match(band0,/^polygon\(0% 0,100% 0,/);
const band3=history.nodes["[data-history-band-3]"].style.clipPath;
assert.ok(band3.startsWith("polygon(49."));
report.total=10;report.freeBookings=5;report.verifiedPaidBookings=8;report.packagesSold=0;
await history.nodes["[data-history-period]"].fire("change");
assert.equal(history.nodes["[data-history-ratio-2]"].textContent,"160.0% of free appointments");
assert.equal(history.nodes["[data-history-ratio-3]"].textContent,"0.0% of paid appointments");
report.total=0;report.freeBookings=0;report.verifiedPaidBookings=0;report.packagesSold=0;
await history.nodes["[data-history-period]"].fire("change");
assert.equal(history.nodes["[data-history-ratio-1]"].textContent,"Ratio unavailable");
assert.equal(history.nodes["[data-history-per-action]"].hidden,true);
assert.equal(history.nodes["[data-history-band-0]"].style.clipPath,"polygon(50% 0,50% 0,50% 100%,50% 100%)");
history.nodes["[data-history-period]"].value="all";await history.nodes["[data-history-period]"].fire("change");
assert.ok(requests.some(x=>x.includes("history=all")));
history.nodes["[data-history-close]"].fire("click");assert.equal(history.open,false);
console.log("Funnel button, range change, results, and close passed with DOM fixture.");
