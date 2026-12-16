import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
const script=await readFile(new URL('../public/book/invite/flow.js',import.meta.url),'utf8');
function launch({stored=new Map(),fetchData,seed=1,mount=async()=>()=>{}}){
 const ids=new Map();
 const node=(value='')=>({value,hidden:false,disabled:false,checked:false,dataset:{},children:[],append(...els){this.children.push(...els)},replaceChildren(...els){this.children=els},addEventListener(){},focus(){},scrollIntoView(){},reset(){}});
 const el=id=>{if(!ids.has(id))ids.set(id,node());return ids.get(id);};
 const submit=node(); el('booking').querySelector=()=>submit;
 const view={offers:[{minutes:30,cents:0},{minutes:60,cents:7500},{minutes:90,cents:15000}],slots:['2026-12-28T20:00:00.000Z'],minutes:60,smsOptInEnabled:true};
 const form=el('booking');
 const paint=()=>new Promise(resolve=>setImmediate(resolve));
 runInNewContext(script,{
   document:{getElementById:el,createElement:()=>node(),querySelectorAll:()=>[]},
   window:{mountPracticeCheckout:mount}, location:{pathname:'/promo',search:'',hash:''},
   sessionStorage:{getItem:k=>stored.get(k)||null,setItem:(k,v)=>stored.set(k,v),removeItem:k=>stored.delete(k)},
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
 assert.match(second.el('notice').textContent,/held while you finish/);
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
