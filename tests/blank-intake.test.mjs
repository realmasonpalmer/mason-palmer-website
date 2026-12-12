import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

test("blank intake shows the same questions but cannot submit a client record",()=>{
 const script=readFileSync(new URL("../public/book/intake.js",import.meta.url),"utf8");
 const submit={hidden:false}, print={hidden:true,addEventListener:(type,fn)=>{print[type]=fn;}}, note={hidden:true};
 const form={hidden:true,querySelector:()=>submit,addEventListener:(type,fn)=>{form[type]=fn;}};
 let printed=false,saved=false,url,warn=false;
 runInNewContext(script,{location:{hash:"",search:"?blank=1",pathname:"/book/intake/"},
  history:{replaceState:(_,__,path)=>{url=path;}},URLSearchParams,window:{print:()=>{printed=true;}},
  fetch:async()=>{saved=true;},document:{querySelector:id=>({"#intake-form":form,"#intake-status":{},"#intake-print":print,"#intake-blank-note":note})[id]}});
 assert.equal(url,"/book/intake/?blank=1");
 assert.equal(form.hidden,false);
 assert.equal(note.hidden,false);
 assert.equal(submit.hidden,true);
 form.submit({preventDefault(){warn=true;}});
 assert.equal(warn,true);
 assert.equal(saved,false);
 assert.equal(print.hidden,false);
 print.click();assert.equal(printed,true);
});
