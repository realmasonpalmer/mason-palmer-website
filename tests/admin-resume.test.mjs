import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {adminResumeScript,clientResumeScript,validCalendarPosition} from "../src/admin-resume.mjs";

const store=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};};
test("Calendar resumes the rendered date and mode, never a malformed destination",()=>{
 const sessionStorage=store(),a={};
 const screen=calendar=>vm.runInNewContext(adminResumeScript,{sessionStorage,document:{querySelector:()=>calendar,querySelectorAll:()=>[a]},window:{addEventListener(){}},URLSearchParams});
 screen({dataset:{calendarDate:"2026-12-23",calendarView:"month"}});
 screen(null);
 assert.equal(a.href,"/admin?quickDate=2026-12-23&quickView=month#quick-booking");
 screen({dataset:{calendarDate:"2026-12-11",calendarView:"month"}});
 screen(null);
 assert.equal(a.href,"/admin?quickDate=2026-12-11&quickView=month#quick-booking");
 assert.equal(validCalendarPosition("2026-02-30","day"),null);
 assert.equal(validCalendarPosition("2026-12-11","https://example.invalid"),null);
});
test("Back to Clients restores search through same-origin POST and Clear drops it",()=>{
 const sessionStorage=store(), forms=[];let click;
 const doc=directory=>({querySelector:()=>directory,addEventListener:(type,cb)=>{click=cb;},createElement:()=>({children:[],append(n){this.children.push(n);},submit(){forms.push(this);}}),body:{append(){}}});
 const enter=(q,page)=>vm.runInNewContext(clientResumeScript,{sessionStorage,document:doc(q===null?null:{dataset:{clientDirectoryPage:String(page)},querySelector:()=>({defaultValue:q})})});
 enter("Sample & Co",2);
 enter(null);
 let prevented=0;const e={target:{closest:()=>({})},button:0,preventDefault(){prevented++;}};click(e);
 assert.equal(prevented,1);assert.equal(forms[0].method,"post");assert.equal(forms[0].action,"/admin/clients");
 assert.deepEqual(forms[0].children.map(x=>[x.name,x.value]),[["q","Sample & Co"],["page","2"]]);
 click({...e,metaKey:true});assert.equal(forms.length,1);
 enter("",1);enter(null);click(e);assert.equal(forms.length,1);
});

test("automatic calendar does not pin the rendered week when navigating away",()=>{
 const sessionStorage=store(),a={};
 const screen=calendar=>vm.runInNewContext(adminResumeScript,{sessionStorage,document:{querySelector:()=>calendar,querySelectorAll:()=>[a]},window:{addEventListener(){}},URLSearchParams});
 screen({dataset:{calendarDate:"2090-12-23",calendarView:"week",calendarAuto:"true"}});
 screen(null);
 assert.equal(a.href,"/admin");
 screen({dataset:{calendarDate:"2090-12-30",calendarView:"week"}});
 screen(null);
 assert.equal(a.href,"/admin?quickDate=2090-12-30&quickView=week#quick-booking");
 screen({dataset:{calendarDate:"2026-01-01",calendarView:"week"}});
 screen(null);
 assert.equal(a.href,"/admin");
});
