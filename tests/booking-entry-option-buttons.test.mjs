import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
const markup=await readFile(new URL('../public/book/index.html',import.meta.url),'utf8');
const start=markup.indexOf('// Each Continue button');
const end=markup.indexOf('function canOpenDialog',start);
const script=markup.slice(start,end);
function fixture(){
 const nodes=new Map(),posts=[],destinations=[];
 const node=()=>({hidden:true,textContent:'',dataset:{},value:'',disabled:false,readOnly:false,classList:{add(){}},append(){},focus(){this.focused=true}});
 const $=s=>{if(!nodes.has(s))nodes.set(s,node());return nodes.get(s)};
 const buttons=['6','12','single'].map(option=>({...node(),dataset:{option},textContent:'Continue'}));
 const input={...node(),value:'5035550111'};
 const form=$('#entry-form');form.elements={phone:input};form.querySelectorAll=s=>s==='input'?[input]:[...buttons,$('#entry-submit')];
 const data={first:'Sample',last:'Client',email:'sample@example.invalid',phone:'5035550111'};
 let next=0,fail=false;
 const context={$,state:{options:true},performance:{now:()=>100},entryAttempt:null,entryId:null,requested:null,gift:null,source:'booking-direct',validPhone:p=>p==='5035550111',crypto:{randomUUID:()=>String(++next)},FormData:function(){return Object.entries(data)},entryMessage:t=>$('#entry-status').textContent=t,buyingPackage:()=>context.requested!=='single',beginBooking:()=>destinations.push(context.requested),fetch:async(_,options)=>{posts.push(JSON.parse(options.body));if(fail)throw Error('temporary');return {ok:true,json:async()=>({saved:true})}}};
 runInNewContext(script+'\nshowOptions();',context);
 const submit=button=>{if(button.dataset?.option)$('#options').onclick({target:{closest:()=>button}});return form.onsubmit({preventDefault(){},currentTarget:form,submitter:button})};
 return {$,buttons,posts,destinations,submit,setFail:v=>fail=v,data,context};
}
test('contact fields precede the three per-offer submit buttons',()=>{
 const entry=markup.slice(markup.indexOf('<form id="entry-form">'),markup.indexOf('id="entry-gift-fallback"'));
 for(const field of ['first','last','email','phone'])assert.ok(entry.indexOf('name="'+field+'"')<entry.indexOf('id="options"'));
 assert.equal([...entry.matchAll(/<button type="submit" class="go" data-option="(6|12|single)"/g)].length,3);
 const f=fixture();assert.equal(f.$('#entry-submit').hidden,true);assert.equal(f.$('#details-heading').hidden,false);
});
for(const option of ['6','12','single'])test('Continue saves the lead and routes '+option+' without an additional selection',async()=>{
 const f=fixture();await f.submit(f.buttons.find(b=>b.dataset.option===option));assert.equal(f.posts.length,1);assert.equal(f.posts[0].option,option);assert.equal(f.posts[0].email,'sample@example.invalid');assert.equal(f.posts[0].clicks[0][0],option);assert.deepEqual(f.destinations,[option]);assert.equal(f.$('#first-name').value,'Sample');
});
test('missing selection or invalid phone never posts a lead; same-option retry is idempotent',async()=>{
 const f=fixture();await f.submit(f.$('#entry-submit'));assert.equal(f.posts.length,0);
 f.data.phone='123';await f.submit(f.buttons[0]);assert.equal(f.posts.length,0);f.data.phone='5035550111';f.setFail(true);await f.submit(f.buttons[0]);assert.equal(f.posts.length,1);f.setFail(false);await f.submit(f.buttons[0]);assert.equal(f.posts.length,2);assert.equal(f.posts[0].id,f.posts[1].id);
});
