import {test} from "node:test";
import assert from "node:assert/strict";
import {runInNewContext} from "node:vm";
import {clientDrawerMarkup,clientDrawerCss,clientDrawerScript} from "../src/admin-client-drawer.mjs";
function fixture(connected=true){
 const docEvents={},boxEvents={},frameEvents={},footer={hidden:true,replaceChildren(...children){this.children=children;}},buttons=[...clientDrawerMarkup.matchAll(/data-client-section="([^"]+)"/g)].map(([,key])=>({dataset:{clientSection:key},addEventListener(_,cb){this.click=cb},setAttribute(k,v){this[k]=v}}));
 const methods={hidden:true},methodButtons=[...clientDrawerMarkup.matchAll(/data-client-channel="([^"]+)"/g)].map(([,key])=>({dataset:{clientChannel:key},addEventListener(_,cb){this.click=cb},setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]}}));
 let active,reloads=0;
 const frame={contentDocument:null,style:{},addEventListener:(k,f)=>frameEvents[k]=f,removeAttribute(){this.src=""}};
 const box={dataset:{communications:connected?"enabled":""},querySelector:()=>frame,querySelectorAll:sel=>sel==="[data-client-channel]"?methodButtons:buttons,addEventListener:(k,f)=>boxEvents[k]=f,
  showModal(){this.open=true},close(){this.open=false;boxEvents.close()}};
 const node=()=>({focus(opts){active={node:this,opts}}});
 const close=node(),title=node(),note=node();
 const visitTab={hidden:true,addEventListener(_,cb){this.click=cb},setAttribute(k,v){this[k]=v}};
 const doc={getElementById:k=>({"client-workspace":box,"client-workspace-visit-tab":visitTab,"client-workspace-close":close,"client-workspace-name":title,"client-workspace-status":note,"client-workspace-payment":footer,"client-workspace-channels":methods})[k],addEventListener:(k,f)=>docEvents[k]=f};
 runInNewContext(clientDrawerScript,{document:doc,location:{origin:"https://masonpalmer.co",href:"https://masonpalmer.co/admin?quickDate=2026-12-28#quick-booking",reload(){reloads++;}},URL,URLSearchParams});
 const click=(href,extra={})=>{
  const {data,...flags}=extra;
  const link={...node(),href,dataset:data,closest:()=>({querySelector:()=>({textContent:"Example Person"})})};
  const result={link,prevented:false};
  docEvents.click({target:{closest:()=>link},button:0,preventDefault:()=>result.prevented=true,...flags});
  return result;
 };
 return {frame,box,visitTab,note,close,buttons,click,title,footer,methods,methodButtons,load:()=>frameEvents.load(),active:()=>active,reloads:()=>reloads};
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

test("Calendar and Payments open the same drawer in Appointments and preserve the source link",()=>{
 const t=fixture(),origin="https://masonpalmer.co";
 const c=t.click(origin+"/admin/clients/ex?tab=appointments",{data:{clientAppointment:"visit-7",clientName:"Calendar Guest"}});
 assert.equal(c.prevented,true);assert.equal(t.title.textContent,"Calendar Guest");
 const url=new URL(t.frame.src);
 assert.equal(url.pathname,"/admin/clients/ex");
 assert.equal(url.searchParams.get("tab"),"appointments");assert.equal(url.searchParams.get("panel"),"client");
 assert.equal(url.hash,"#client-appointment-visit-7");
 t.close.onclick();
 assert.equal(t.active().node,c.link);assert.equal(t.active().opts.preventScroll,true);
 const p=t.click(origin+"/admin/clients/ex?tab=billing");
 assert.equal(p.prevented,true);assert.equal(new URL(t.frame.src).searchParams.get("tab"),"billing");
 t.close.onclick();
 const i=t.click(origin+"/admin/clients/ex/intake/visit-7?from=today");
 assert.equal(i.prevented,true);
 assert.equal(new URL(t.frame.src).pathname,"/admin/clients/ex/intake/visit-7");
 assert.equal(new URL(t.frame.src).searchParams.get("tab"),"intake");
 assert.equal(new URL(t.frame.src).searchParams.get("from"),"today");
 t.close.onclick();
 for(const path of ["/admin/clients","/admin/clients/phone","/admin/appointments","/admin/contact?kind=b2c&id=lead-1","/admin/contact?kind=client&id=ex&activity=gmail"]){
  assert.equal(t.click(origin+path).prevented,false,path);
 }
});

test("an eligible selected visit puts checkout in the pinned footer and clears it on close",()=>{
 const t=fixture(),owner="https://masonpalmer.co";
 const clone={action:"/admin/actions/appointment-checkout"}, form={cloneNode:()=>clone};
 const row={querySelector:()=>form,setAttribute(){},scrollIntoView(){}};
 t.click(owner+"/admin/clients/ex?tab=appointments",{data:{clientAppointment:"visit-7"}});
 assert.equal(t.footer.hidden,true);
 t.frame.contentDocument={URL:t.frame.src,querySelector:()=>null,addEventListener(){},getElementById:k=>({"admin-content":{getBoundingClientRect:()=>({height:420})},"client-appointment-visit-7":row})[k]};
 t.load();
 assert.equal(t.footer.hidden,false);assert.deepEqual(t.footer.children,[clone]);assert.equal(form.hidden,true);
 t.close.onclick();assert.equal(t.footer.hidden,true);assert.deepEqual(t.footer.children,[]);
});

test("calendar appointment URLs open only that visit and clear focused mode on close",()=>{
 const t=fixture(),origin="https://masonpalmer.co",id="b".repeat(32);
 const r=t.click(origin+"/admin/clients/ex?appointment="+id,{data:{clientAppointment:id,clientName:"Calendar Guest"}});
 assert.equal(r.prevented,true);
 assert.equal(t.title.textContent,"Appointment");
 assert.equal(t.box.dataset.visit,"");
 const u=new URL(t.frame.src);
 assert.equal(u.pathname,"/admin/clients/ex");
 assert.equal(u.searchParams.get("appointment"),id);
 assert.equal(u.searchParams.get("panel"),"client");
 assert.equal(u.searchParams.get("tab"),null);
 assert.equal(u.hash,"");
 t.close.onclick();
 assert.equal(t.box.dataset.visit,undefined);
 assert.equal(t.active().node,r.link);
});


test("a saved type stays in the appointment drawer and refreshes the calendar only on close",()=>{
 const t=fixture(),owner="https://masonpalmer.co",id="b".repeat(32);
 const r=t.click(owner+"/admin/clients/ex?appointment="+id);
 const clone={action:"/admin/actions/appointment-checkout"}, form={cloneNode:()=>clone};
 const load=(mode)=>{
  const selected={querySelector:sel=>sel==="[data-appointment-type-saved]"?(mode==="saved"?{}:null):sel==="[data-plan-checkout]"?null:form};
  t.frame.contentDocument={URL:t.frame.src,querySelector:()=>null,addEventListener(){},getElementById:key=>key==="admin-content"?{
    getBoundingClientRect:()=>({height:420}),querySelector:()=>mode==="review"?null:selected
  }:null};
  t.load();
 };
 load("initial"); assert.equal(t.footer.hidden,false);
 load("review"); assert.equal(t.footer.hidden,true);
 load("saved"); assert.equal(t.footer.hidden,false);
 assert.equal(t.box.open,true); assert.equal(t.reloads(),0);
 t.close.onclick();
 assert.equal(t.reloads(),1);
 assert.equal(t.active().node,r.link);
});

test("client Activity pins Call, Text, and Email to the drawer and changes only the composer",()=>{
 const t=fixture(),origin="https://masonpalmer.co";
 const activity=t.buttons.find(b=>b.dataset.clientSection==="activity");
 const mode=key=>t.methodButtons.find(b=>b.dataset.clientChannel===key);
 assert.match(clientDrawerMarkup,/aria-label="Contact methods"/);
 assert.match(clientDrawerCss,/client-workspace-channels\[hidden\]\{display:none\}/);
 assert.match(clientDrawerCss,/\.client-workspace-top\{position:sticky;top:0/);
 t.click(origin+"/admin/clients/ex");
 assert.equal(t.methods.hidden,false);
 assert.equal(mode("email")["aria-pressed"],"true");
 for(const key of ["text","call","email"]){
  mode(key).click();
  const u=new URL(t.frame.src);
  assert.equal(u.pathname,"/admin/contact");
  assert.equal(u.searchParams.get("id"),"ex");
  assert.equal(u.searchParams.get("tab"),key);
  assert.equal(u.searchParams.get("layout"),"full");
  assert.equal(activity["aria-pressed"],"true");
  assert.deepEqual(t.methodButtons.filter(b=>b["aria-pressed"]==="true"),[mode(key)]);
 }
 t.buttons.find(b=>b.dataset.clientSection==="overview").click();
 assert.equal(t.methods.hidden,true);
 activity.click();
 assert.equal(t.methods.hidden,false);
 t.click(origin+"/admin/clients/ex?appointment="+"b".repeat(32));
 assert.equal(t.methods.hidden,true);
 t.close.onclick();
 assert.equal(t.methods.hidden,true);
 const unavailable=fixture(false);
 unavailable.click(origin+"/admin/clients/ex");
 assert.equal(unavailable.methods.hidden,true);
});

test("channel buttons do not navigate away during an active call or send",()=>{
 const t=fixture(),origin="https://masonpalmer.co";
 t.click(origin+"/admin/contact?kind=client&id=ex&tab=call");
 const href=t.frame.src;
 t.frame.contentDocument={getElementById:key=>key==="dial-end"?{matches:()=>true}:null};
 t.methodButtons.find(b=>b.dataset.clientChannel==="text").click();
 assert.equal(t.frame.src,href);
 t.frame.contentDocument={getElementById:key=>key==="contact-send"?{disabled:true}:null};
 t.methodButtons.find(b=>b.dataset.clientChannel==="email").click();
 assert.equal(t.frame.src,href);
});

test("an appointment opens with the client tabs and can be returned to",()=>{
 const t=fixture(),origin="https://masonpalmer.co",id="b".repeat(32),tab=key=>t.buttons.find(b=>b.dataset.clientSection===key);
 assert.doesNotMatch(clientDrawerCss,/\[data-visit\] nav\{display:none/);
 t.click(origin+"/admin/clients/ex?appointment="+id,{data:{clientName:"Calendar Guest"}});
 const visit=t.frame.src;
 assert.equal(t.visitTab.hidden,false);assert.equal(t.visitTab["aria-pressed"],"true");
 assert.ok(t.buttons.every(b=>b["aria-pressed"]==="false"));
 for(const key of ["overview","appointments","intake","billing","activity"]){
  tab(key).click();
  const u=new URL(t.frame.src);
  assert.equal(u.searchParams.get("appointment"),null);
  assert.equal(u.pathname,key==="activity"?"/admin/contact":"/admin/clients/ex");
  assert.equal(t.box.dataset.visit,undefined);assert.equal(t.title.textContent,"Calendar Guest");
  assert.equal(tab(key)["aria-pressed"],"true");assert.equal(t.visitTab["aria-pressed"],"false");
  t.visitTab.click();
  assert.equal(t.frame.src,visit);assert.equal(t.box.dataset.visit,"");assert.equal(t.methods.hidden,true);
 }
 t.close.onclick();assert.equal(t.visitTab.hidden,true);
 t.click(origin+"/admin/clients/ex");assert.equal(t.visitTab.hidden,true);
});

test("tabs do not discard open appointment edits",()=>{
 const t=fixture(),edits={hidden:false};
 t.click("https://masonpalmer.co/admin/clients/ex?appointment="+"b".repeat(32));
 const visit=t.frame.src;
 t.frame.contentDocument={getElementById:k=>k==="visit-edit"?edits:null,querySelector:()=>null};
 t.buttons.find(b=>b.dataset.clientSection==="billing").click();
 assert.equal(t.frame.src,visit);assert.match(t.note.textContent,/Save or cancel your edits/);
 edits.hidden=true;t.buttons.find(b=>b.dataset.clientSection==="billing").click();
 assert.notEqual(t.frame.src,visit);
});
