import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {contactCss,contactScript} from "../src/admin-contact-ui.mjs";

function composer({embedded=false}={}){
 const props=new Map(), classes=new Set();
 const view=new EventTarget(), mobile=new EventTarget();
 Object.assign(view,{offsetTop:0,height:844});
 mobile.matches=true;
 const host=Object.assign(new EventTarget(),{innerHeight:844,visualViewport:view,matchMedia:()=>mobile});
 let top=0;
 const window=embedded
  ?Object.assign(new EventTarget(),{parent:host,innerHeight:615,matchMedia:()=>{throw Error("Use the outer viewport, not the desktop drawer's width.");},frameElement:{getBoundingClientRect:()=>({top})}})
  :Object.assign(host,{parent:host});
 const form=new EventTarget(), dialog=new EventTarget();
 const nodes={"contact-email":form,"contact-confirm":dialog,"contact-send":{},"contact-cancel":{}};
 let pending;
 vm.runInNewContext(contactScript,{
  window,URLSearchParams,location:{search:""},
  requestAnimationFrame:fn=>{pending=fn;return 1;},
  cancelAnimationFrame:()=>{pending=null;},
  document:{getElementById:id=>nodes[id],documentElement:{
   classList:{toggle:(key,on)=>on?classes.add(key):classes.delete(key)},
   style:{setProperty:(key,value)=>props.set(key,value),removeProperty:key=>props.delete(key)}
  }}
 });
 return {props,classes,view,mobile,host,window,top:value=>{top=value;},flush:()=>{pending?.();pending=null;}};
}

test("mobile composers reserve the visual keyboard space rather than the layout viewport",()=>{
 assert.match(contactCss,/\.composer-mobile \.compose-actions\{position:sticky;bottom:var\(--composer-bottom/);
 const c=composer();
 Object.assign(c.view,{offsetTop:60,height:450});
 c.view.dispatchEvent(new Event("resize"));c.flush();
 assert.equal(c.props.get("--composer-bottom"),"336px");
 assert.equal(c.props.get("--composer-review-height"),"426px");
 assert.ok(c.classes.has("composer-mobile"));
});

test("embedded composers compensate for drawer position but stay unchanged on desktop",()=>{
 const c=composer({embedded:true});
 c.top(94);c.view.height=520;
 c.host.dispatchEvent(new Event("scroll"));c.flush();
 assert.equal(c.props.get("--composer-bottom"),"191px");
 assert.equal(c.props.get("--composer-review-height"),"402px");
 c.mobile.matches=false;
 c.mobile.dispatchEvent(new Event("change"));c.flush();
 assert.equal(c.props.size,0);
 assert.equal(c.classes.size,0);
});
