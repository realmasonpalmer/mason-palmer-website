import {test} from "node:test";
import assert from "node:assert/strict";
import {runInNewContext} from "node:vm";
import {clientDrawerMarkup,clientDrawerScript} from "../src/admin-client-drawer.mjs";
function fixture(){
 const docEvents={},boxEvents={},buttons=[...clientDrawerMarkup.matchAll(/data-client-section="([^"]+)"/g)].map(([,key])=>({dataset:{clientSection:key},addEventListener(_,cb){this.click=cb},setAttribute(k,v){this[k]=v}}));
 let active;
 const frame={contentDocument:null,style:{},addEventListener(){},removeAttribute(){this.src=""}};
 const box={dataset:{communications:"enabled"},querySelector:()=>frame,querySelectorAll:()=>buttons,addEventListener:(k,f)=>boxEvents[k]=f,
  showModal(){this.open=true},close(){this.open=false;boxEvents.close()}};
 const node=()=>({focus(opts){active={node:this,opts}}});
 const close=node(),title=node(),note=node();
 const doc={getElementById:k=>({"client-workspace":box,"client-workspace-close":close,"client-workspace-name":title,"client-workspace-status":note})[k],addEventListener:(k,f)=>docEvents[k]=f};
 runInNewContext(clientDrawerScript,{document:doc,location:{origin:"https://masonpalmer.co"},URL,URLSearchParams});
 const click=(href,extra={})=>{
  const link={...node(),href,closest:()=>({querySelector:()=>({textContent:"Example Person"})})};
  const result={link,prevented:false};
  docEvents.click({target:{closest:()=>link},button:0,preventDefault:()=>result.prevented=true,...extra});
  return result;
 };
 return {frame,box,close,buttons,click,active:()=>active};
}
test("client name, email and phone open a single in-place workspace",()=>{
 const t=fixture(),base="https://masonpalmer.co";
 for(const [href,tab] of [[base+"/admin/clients/ex","email"],[base+"/admin/contact?kind=client&id=ex&tab=email","email"],[base+"/admin/contact?kind=client&id=ex","call"]]){
  const r=t.click(href);
  assert.equal(r.prevented,true);assert.equal(t.box.open,true);
  const u=new URL(t.frame.src);
  assert.equal(u.searchParams.get("id"),"ex");assert.equal(u.searchParams.get("tab"),tab);
  assert.equal(u.searchParams.get("layout"),"full");
  for(const section of ["overview","appointments","intake","billing"]){
   t.buttons.find(b=>b.dataset.clientSection===section).click();
   const page=new URL(t.frame.src);assert.equal(page.pathname,"/admin/clients/ex");
   assert.equal(page.searchParams.get("panel"),"client");assert.equal(page.searchParams.get("tab"),section);
  }
  t.close.onclick();assert.equal(t.box.open,false);assert.equal(t.active().node,r.link);assert.equal(t.active().opts.preventScroll,true);
 }
 assert.equal(t.click(base+"/admin/clients/ex",{metaKey:true}).prevented,false);
 assert.equal(t.click("https://other.example/admin/clients/ex").prevented,false);
});
