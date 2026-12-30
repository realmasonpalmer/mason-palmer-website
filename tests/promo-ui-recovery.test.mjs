import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
const script=await readFile(new URL('../public/book/invite/flow.js',import.meta.url),'utf8');
function launch({stored=new Map(),kept=new Map(),fetchData,seed=1,mount=async()=>()=>{}}){
 const ids=new Map();
 const node=(value='')=>({value,hidden:false,disabled:false,checked:false,dataset:{},classList:{add(){}},children:[],attrs:{},clientWidth:310,scrollWidth:310,scrollLeft:0,setAttribute(k,v){this.attrs[k]=v},append(...els){this.children.push(...els)},replaceChildren(...els){this.children=els},addEventListener(){},focus(){},scrollIntoView(){},reset(){}});
 const el=id=>{if(!ids.has(id))ids.set(id,node());return ids.get(id);};
 const submit=node(); el('booking').querySelector=()=>submit;
 const view={offers:[{minutes:30,cents:0},{minutes:60,cents:7500},{minutes:90,cents:15000}],slots:['2026-12-28T20:00:00.000Z'],minutes:60,smsOptInEnabled:true};
 const form=el('booking');
 const paint=()=>new Promise(resolve=>setImmediate(resolve));
 runInNewContext(script,{
   document:{getElementById:el,createElement:()=>node(),createElementNS:()=>node(),querySelectorAll:()=>[]},
   window:{mountPracticeCheckout:mount}, location:{pathname:'/promo',search:'',hash:''},
   sessionStorage:{getItem:k=>stored.get(k)||null,setItem:(k,v)=>stored.set(k,v),removeItem:k=>stored.delete(k)},
   localStorage:{getItem:k=>kept.get(k)||null,setItem:(k,v)=>kept.set(k,v)},
   setTimeout:fn=>setImmediate(fn),
   Option:function(label,value){return {label,value}}, Intl, URLSearchParams,
   crypto:{getRandomValues:b=>b.fill(seed)}, matchMedia:()=>({matches:false,addEventListener(){}}),
   fetch:async (_,options)=>{
     const body=JSON.parse(options.body);
     const answer=await fetchData(body,view);
     return {ok:!answer.error,json:async()=>answer};
   }
 });
 return {form,el,paint,submit};
}
test('refresh or network interruption after submission can resume the existing hold',async()=>{
 const stored=new Map();
 let bookedAccess, resumedAccess;
 const first=launch({stored,fetchData:async(body,view)=>{
   if(body.action==='book'){bookedAccess=body.access;return new Promise(()=>{});}
   return view;
 }});
 await first.paint();
 first.el('promo-days').children[0].onclick();
 first.el('promo-times').children[0].onclick();
 for(const [id,value] of Object.entries({'first-name':'Test','last-name':'Person',email:'test@example.invalid',phone:'5035550123',time:'2026-12-28T20:00:00.000Z'}))first.el(id).value=value;
 void first.form.onsubmit({preventDefault(){}});
 assert.ok(bookedAccess);
 const second=launch({stored,seed:2,fetchData:async(body,view)=>{
   resumedAccess=body.access;
   return body.access===bookedAccess?{checkout:{clientSecret:'test'}}:view;
 }});
 await second.paint();
 assert.equal(resumedAccess,bookedAccess);
 assert.equal(second.el('promo-payment').hidden,false);
 assert.equal(second.el('notice').textContent,'');
});
test('card form failure leaves a cancel action that restores booking',async()=>{
 const fail=launch({fetchData:async(body,view)=>body.action==='cancel'?view:{checkout:{clientSecret:'test'}},mount:async()=>{throw Error('test form error');}});
 await fail.paint();
 assert.match(fail.el('notice').textContent,/card form didn’t load/);
 await fail.el('cancel-inline-promo').onclick({currentTarget:fail.el('cancel-inline-promo')});
 assert.equal(fail.el('promo-payment').hidden,true);
 assert.equal(fail.form.hidden,false);
 assert.equal(fail.submit.disabled,false);
 assert.match(fail.el('invite-due').textContent,/\$75/);
});

test('the public promo CSP permits the embedded card script and Stripe frames without permitting arbitrary scripts',async()=>{
 const markup=await readFile(new URL('../public/promo.html',import.meta.url),'utf8');
 const policy=markup.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/i)?.[1];
 assert.ok(policy);
 const rules=new Map(policy.split(';').map(rule=>{const [name,...sources]=rule.trim().split(/\s+/);return [name,sources];}));
 assert.deepEqual(rules.get('default-src'),["'none'"]);
 assert.deepEqual(rules.get('form-action'),["'none'"]);
 assert.deepEqual(rules.get('script-src'),["'self'",'https://js.stripe.com','https://*.js.stripe.com','https://checkout.stripe.com']);
 assert.ok(rules.get('frame-src').includes('https://checkout.stripe.com'));
 assert.ok(rules.get('connect-src').includes('https://api.stripe.com'));
});

test('promo dates and times use taps, preserve the booking payload, and reset on duration changes',async()=>{
 const sent=[];
 const third=launch({fetchData:async(body,view)=>{
   sent.push(body);
   if(body.action==='book')return {ok:true,start:body.start,minutes:body.minutes};
   return {...view,minutes:body.minutes??30,slots:[...view.slots,'2026-12-29T23:00:00.000Z']};
 }});
 await third.paint();
 const {el,form}=third;
 const cards=el('invite-choices').children;
 assert.equal(cards[0].children[1].textContent,'Free 30-minute intro');
 assert.equal(cards[0].children[2].textContent,'$0');
 assert.equal(cards[0].children[3].textContent,'No card needed');
 assert.equal(cards[1].children[2].textContent,'$75');
 assert.equal(cards[1].children[4].textContent,'Save $100');
 assert.equal(cards[1].children[3].textContent,'Normally $175');
 assert.equal(cards[2].children[3].textContent,'Normally $250');
 assert.equal(el('promo-time-step').hidden,true);
 el('promo-days').children[1].onclick();
 assert.equal(el('promo-days').children[1].attrs['aria-pressed'],'true');
 el('promo-times').children[0].onclick();
 assert.equal(el('time').value,'2026-12-29T23:00:00.000Z');
 el('invite-choices').onchange({target:{name:'session-length',value:'90'}});
 await third.paint();
 assert.equal(el('time').value,'');
 assert.equal(el('promo-time-step').hidden,true);
 await form.onsubmit({preventDefault(){}});
 assert.equal(sent.filter(x=>x.action==='book').length,0);
 el('promo-days').children[0].onclick();
 el('promo-times').children[0].onclick();
 for(const [id,value] of Object.entries({'first-name':'Test','last-name':'Person',email:'test@example.invalid',phone:'5035550123'}))el(id).value=value;
 await form.onsubmit({preventDefault(){}});
 const book=sent.find(x=>x.action==='book');
 assert.equal(book.minutes,90);
 assert.equal(book.start,'2026-12-28T20:00:00.000Z');
 assert.equal(book.embedded,true);
});

test('promo shows at most five appointment times at once and preserves later selections',async()=>{
 const slots=Array.from({length:12},(_,i)=>new Date(Date.UTC(2026,11,21,18,i*30)).toISOString());
 const {el,paint}=launch({fetchData:async(body,view)=>({...view,slots})});
 await paint();el('promo-days').children[0].onclick();
 assert.equal(el('promo-times').children.length,5);
 el('promo-more-times').onclick();assert.equal(el('promo-times').children.length,5);
 el('promo-more-times').onclick();assert.equal(el('promo-times').children.length,2);
 assert.equal(el('promo-more-times').hidden,true);el('promo-times').children[1].onclick();
 assert.equal(el('time').value,slots[11]);el('promo-earlier-times').onclick();
 assert.equal(el('time').value,slots[11]);assert.equal(el('promo-selected-other-time').hidden,false);
});

test('the free promo shows one step at a time and paid upgrades skip the questions',async()=>{
 const names=['length','want','timing','rhythm','when','contact'];
 const start=()=>launch({fetchData:async(body,view)=>({...view,minutes:body.minutes??30})});
 const free=start(),answers={};
 await free.paint();
 const base=free.form.querySelector;
 free.form.querySelector=q=>{const k=q.match(/fit-(\w+)/)?.[1];return k?(answers[k]?{value:answers[k]}:null):base(q);};
 for(const n of names.slice(1))free.el('step-'+n).hidden=true;
 const shown=x=>names.filter(n=>!x.el('step-'+n).hidden);
 const tap=async(x,name,value)=>{x.form.onpointerdown();if(name!=='session-length')answers[name.slice(4)]=value;x.form.onclick({target:{type:'radio',name,value}});for(let i=0;i<4;i++)await x.paint();};
 assert.deepEqual(shown(free),['length']);
 await tap(free,'session-length','30');assert.deepEqual(shown(free),['want']);
 await tap(free,'fit-want','move');assert.deepEqual(shown(free),['timing']);
 free.el('step-back').onclick();assert.deepEqual(shown(free),['want']);
 free.el('step-next').onclick();assert.deepEqual(shown(free),['timing']);
 await tap(free,'fit-timing','now');await tap(free,'fit-rhythm','often');
 assert.deepEqual(shown(free),['when']);
 assert.equal(free.el('promo-progress').attrs['aria-valuemax'],'6');
 assert.equal(free.el('promo-progress').attrs['aria-valuenow'],'5');
 free.el('promo-days').children[0].onclick();free.el('promo-times').children[0].onclick();
 await free.paint();await free.paint();
 assert.deepEqual(shown(free),['contact']);assert.match(free.el('promo-summary').textContent,/^Free 30-minute intro · Monday, December 28/);
 assert.equal(free.el('fit-attend').required,true);
 const paid=start();await paid.paint();for(const n of names.slice(1))paid.el('step-'+n).hidden=true;
 await tap(paid,'session-length','60');assert.deepEqual(shown(paid),['when']);assert.equal(paid.el('fit-attend').required,false);
});

test('a poor fit cannot reach the free times, stays declined after reload, and can still book paid',async()=>{
 const names=['length','want','timing','rhythm','declined','when','contact'],kept=new Map(),answers={};
 const start=async()=>{
  const x=launch({kept,fetchData:async(body,view)=>({...view,minutes:body.minutes??30})});
  await x.paint();
  const base=x.form.querySelector;
  x.form.querySelector=q=>{const k=q.match(/fit-(\w+)/)?.[1];return k?(answers[k]?{value:answers[k]}:null):base(q);};
  for(const n of names.slice(1))x.el('step-'+n).hidden=true;
  return x;
 };
 const settle=async x=>{for(let i=0;i<5;i++)await x.paint();};
 const shown=x=>names.filter(n=>!x.el('step-'+n).hidden);
 const tap=async(x,name,value)=>{x.form.onpointerdown();if(name!=='session-length')answers[name.slice(4)]=value;x.form.onclick({target:{type:'radio',name,value}});await settle(x);};
 const x=await start();
 await tap(x,'session-length','30');await tap(x,'fit-want','move');await tap(x,'fit-timing','now');await tap(x,'fit-rhythm','free');
 assert.deepEqual(shown(x),['declined']);assert.equal(x.el('step-next').hidden,true);
 x.el('step-back').onclick();assert.deepEqual(shown(x),['length']);
 await tap(x,'session-length','30');assert.deepEqual(shown(x),['declined']);
 const again=await start();
 await tap(again,'session-length','30');assert.deepEqual(shown(again),['declined']);
 const options=again.el('declined-options').children;
 assert.deepEqual(options.map(b=>b.textContent),['Book 60 minutes · $75','Book 90 minutes · $150']);
 options[0].onclick();await settle(again);
 assert.deepEqual(shown(again),['when']);assert.equal(again.el('fit-attend').required,false);
});
