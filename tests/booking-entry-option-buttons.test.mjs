import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
const markup=await readFile(new URL('../public/book/index.html',import.meta.url),'utf8');
const start=markup.indexOf('// Pricing and contact information are separate navigable pages.');
const end=markup.indexOf('function canOpenDialog',start);
const script=markup.slice(start,end);
function fixture({requested=null,stored=new Map(),query=''}={}){
 const nodes=new Map(),posts=[],destinations=[],nav=[];
 const node=()=>({hidden:true,textContent:'',dataset:{},value:'',disabled:false,readOnly:false,classList:{add(){}},append(){},focus(){this.focused=true}});
 const $=s=>{if(!nodes.has(s))nodes.set(s,node());return nodes.get(s)};
 const prices={6:'$1,350',12:'$2,400',single:'$250'};
 const buttons=['6','12','single'].map(option=>({...node(),dataset:{option},textContent:option==='single'?'Choose a time':'Continue',closest:()=>({querySelector:s=>({textContent:s==='b'?(option==='single'?'1 session':option+' sessions'):prices[option]})})}));
 for(const b of buttons)nodes.set('#options button[data-option="'+b.dataset.option+'"]',b);
 const input={...node(),value:'5035550111'};
 const form=$('#entry-form');form.elements={phone:input};form.querySelectorAll=s=>s==='input'?[input]:[$('#entry-submit')];
 const data={first:'Sample',last:'Client',email:'sample@example.invalid',phone:'5035550111'};
 let next=0,fail=false;
 const context={$,URL,Date,Number,Array,Math,location:{href:'https://masonpalmer.co/book/'+query,assign:u=>nav.push(u)},placement:'booking-direct',sessionStorage:{getItem:k=>stored.get(k),setItem:(k,v)=>stored.set(k,v),removeItem:k=>stored.delete(k)},state:{options:!requested,chosenRegular:Boolean(requested)},performance:{now:()=>100},entryAttempt:null,entryId:null,requested,gift:null,source:'booking-direct',validPhone:p=>p==='5035550111',crypto:{randomUUID:()=>String(++next)},FormData:function(){return Object.entries(data)},entryMessage:t=>$('#entry-status').textContent=t,buyingPackage:()=>context.requested!=='single',beginBooking:()=>destinations.push(context.requested),fetch:async(_,options)=>{posts.push(JSON.parse(options.body));if(fail)throw Error('temporary');return {ok:true,json:async()=>({saved:true})}}};
 runInNewContext(script+'\n'+(requested?'showEntryDetails();':'showOptions();'),context);
 const choose=button=>$('#options').onclick({target:{closest:()=>button}});
 const submit=()=>form.onsubmit({preventDefault(){},currentTarget:form,submitter:$('#entry-submit')});
 return {$,buttons,posts,destinations,nav,choose,submit,setFail:v=>fail=v,data,context,stored};
}
test('separate details and pricing sections; pricing buttons do not submit a lead',async()=>{
 assert.match(markup,/<div id="entry-details">/);
 assert.equal([...markup.matchAll(/<button type="button" class="go" data-option="(6|12|single)"/g)].length,3);
 const f=fixture({query:'?ref=abc&from=booking-hero'});assert.equal(f.$('#entry-details').hidden,true);assert.equal(f.$('#options').hidden,false);
 f.choose(f.buttons[1]);assert.equal(f.posts.length,0);assert.equal(f.nav[0],'/book/?ref=abc&from=booking-hero&plan=12');
 await f.submit();assert.equal(f.posts.length,0);
});
for(const option of ['6','12','single'])test('pricing selects '+option+'; detail page saves exactly that offer and continues',async()=>{
 const first=fixture();first.choose(first.buttons.find(b=>b.dataset.option===option));assert.match(first.nav[0],new RegExp('plan='+option));
 const f=fixture({requested:option,stored:first.stored,query:'?plan='+option+'&from=booking-direct'});
 assert.equal(f.$('#entry-details').hidden,false);assert.equal(f.$('#options').hidden,true);assert.equal(f.$('#entry-pricing-back').hidden,false);assert.equal(f.$('#entry-pricing-back').href,'/book/?from=booking-direct');
 await f.submit();assert.equal(f.posts.length,1);assert.equal(f.posts[0].option,option);assert.equal(f.posts[0].email,'sample@example.invalid');assert.equal(f.posts[0].clicks[0][0],option);assert.deepEqual(f.destinations,[option]);assert.equal(f.$('#first-name').value,'Sample');
});
test('invalid phone never posts; same-option failure retry reuses the lead id',async()=>{
 const f=fixture({requested:'6'});f.data.phone='123';await f.submit();assert.equal(f.posts.length,0);
 f.data.phone='5035550111';f.setFail(true);await f.submit();assert.equal(f.posts.length,1);f.setFail(false);await f.submit();assert.equal(f.posts.length,2);assert.equal(f.posts[0].id,f.posts[1].id);
});
