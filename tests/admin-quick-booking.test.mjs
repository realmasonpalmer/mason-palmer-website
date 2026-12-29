import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {quickRange,quickBookingCalendar,rankQuickClients,findQuickClients,quickPackages,confirmQuickBooking,quickBookingEnabled,changeManualVisit,canMoveManualVisit} from "../src/admin-quick-booking.mjs";

const start="2026-12-14T18:00:00.000Z",second="2026-12-15T18:00:00.000Z",base=Date.parse("2026-12-09T20:00:00Z");
const ninety=90*60000,buffer=30*60000;
const id="f".repeat(32),other="e".repeat(32);
const clients=[["alpha","Jordan Sample","jordan@example.test"],["bravo","Sam Example","sam@example.test"]];
const input={operationId:id,clientId:"alpha",slot:start,reviewedName:"Jordan Sample",reviewedEmail:"jordan@example.test",selectedPackage:"p3",creditsBefore:2};
function fixture(){
 const sql=new DatabaseSync(":memory:");
 for(const n of ["0001_practice.sql","0004_single_booking_admin.sql","0005_admin_refunds.sql","0006_admin_scheduling.sql","0015_admin_quick_booking.sql","0016_admin_manual_changes.sql","0023_six_month_package_expiry.sql","0026_comped_admin_visits.sql","0027_admin_visit_phone.sql"])sql.exec(readFileSync(new URL("../migrations/"+n,import.meta.url),"utf8"));
 const ins=sql.prepare("INSERT INTO clients(id,name,email) VALUES(?,?,?)");for(const c of clients)ins.run(...c);
 sql.exec("INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES ('p3','alpha','cs_fixture','3-full',3); INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES ('first','alpha','p3','2026-12-07T17:00:00.000Z','confirmed'); INSERT INTO practice_payments(stripe_intent_id,booking_id,amount_cents,currency,paid_at) VALUES ('pi_fixture','first',72000,'usd','2026-12-07T15:00:00.000Z'); INSERT INTO session_ledger(id,purchase_id,event_id,delta) VALUES ('first-credit','p3','first',-1);");
 const db={prepare(q){const statement=(...v)=>({first:()=>sql.prepare(q).get(...v)??null,all:()=>({results:sql.prepare(q).all(...v)}),run:()=>sql.prepare(q).run(...v)});return {...statement(),bind:statement}},
 batch(q){sql.exec("BEGIN");try{const out=q.map(x=>x.run());sql.exec("COMMIT");return out}catch(e){sql.exec("ROLLBACK");throw e;}}};
 const map=new Map(),calendar=[],mail=[];
 const opts={db,env:{PRACTICE_DB:db}, length:ninety,buffer,now:base,
  busyTimes:async()=>[],slotOk:(v,busy)=>!busy.length&&v>base,
  gcal:async(_env,where,method="GET",item)=>{calendar.push({method,where});if(method==="POST"){const written={...item,etag:'"orig"'};map.set(item.id,written);return written}
    const key=where.slice(1),found=map.get(key);
    if(method==="PATCH"){const written={...found,...item,etag:'"moved"'};map.set(key,written);return written}
    if(method==="DELETE"){map.delete(key);return {}}
    return found??null},
  sendMail:async(...args)=>{mail.push(args);return "receipt"},
  eventFactory:visit=>({id:visit.id,status:"confirmed",start:{dateTime:visit.starts_at},end:{dateTime:new Date(Date.parse(visit.starts_at)+ninety).toISOString()},extendedProperties:{private:{manualBooking:visit.id}}}),
  emailFactory:visit=>({to:visit.email,text:"Fictional confirmation"})};
 return {sql,db,opts,map,calendar,mail};
}
test("calendar aligns to Monday and shows only supplied bookable hours",()=>{
 const range=quickRange(base,undefined,undefined); assert.equal(range.first,"2026-12-09");assert.deepEqual([range.days[0],range.days.at(-1)],["2026-12-07","2026-12-13"]);
 const h=quickBookingCalendar(range,["2026-12-07T17:00:00.000Z","2026-12-09T17:00:00.000Z"],'<"');
 assert.match(h,/Mon, Dec 7/);assert.doesNotMatch(h,/name="slot" value="2026-12-07/);assert.match(h,/name="slot" value="2026-12-09/);assert.match(h,/9:00 AM/);assert.match(h,/No card charge/);assert.match(h,/&lt;&quot;/);
 const sidebar=quickBookingCalendar(range,[start],"proof",true);
 assert.match(sidebar.datePicker,/Choose booking date/);
 assert.match(sidebar.calendar,/<details class="quick-mobile-date"><summary>Choose date<\/summary>/);
 assert.match(sidebar.calendar,/quick-layout-sidebar/);
 assert.equal(quickRange(base,"stale","day").days.length,1);
});
test("client lookup tolerates reversed names, accents, and one-character errors",async()=>{
 const {db}=fixture();
 const rows=clients.map(([id,name,email])=>({id,name,email}));
 assert.equal(rankQuickClients(rows,"SAMPLE Jordn")[0].id,"alpha");
 assert.equal(rankQuickClients([{id:"x",name:"Álvaro Ruiz",email:"other@example.test"}],"ruiz alvaro")[0].id,"x");
 assert.equal((await findQuickClients(db,"Jordn"))[0].id,"alpha");
 assert.equal(quickBookingEnabled({PRACTICE_DB:db}),false);
});
test("reserves one credit, records one Calendar appointment and sends one confirmation across replays",async()=>{
 const {sql,db,opts,calendar,mail}=fixture();
 assert.equal((await quickPackages(db,"alpha",start))[0].remaining,2);
 assert.equal((await confirmQuickBooking(opts,input)).state,"confirmed");
 assert.equal((await confirmQuickBooking(opts,input)).mail_state,"accepted");
 assert.equal((await quickPackages(db,"alpha",second))[0].remaining,1);
 assert.equal(sql.prepare("SELECT count(*) AS n FROM practice_payments").get().n,1);
 assert.equal(calendar.filter(x=>x.method==="POST").length,1);
 assert.equal(mail.length,1);assert.equal(mail[0][2].to,"jordan@example.test");
 await assert.rejects(confirmQuickBooking(opts,{...input,operationId:other,slot:second}),/package_changed/);
});
test("new or existing clients can book without a credit and no purchase is fabricated",async()=>{
 const {sql,opts}=fixture();
 const visit=await confirmQuickBooking(opts,{operationId:other,slot:start,name:"New Test",email:"new@example.test",reviewedName:"New Test",reviewedEmail:"new@example.test"});
 assert.equal(visit.mail_state,"accepted");assert.equal(visit.package_id,null);
 assert.equal(sql.prepare("SELECT count(*) AS n FROM purchases").get().n,1);
 assert.equal(sql.prepare("SELECT count(*) AS n FROM clients").get().n,3);
 assert.equal(sql.prepare("SELECT count(*) AS n FROM session_ledger").get().n,1);
});
test("conflicts and ambiguous transport failures do not send confirmation or double-spend",async()=>{
 let {db,opts,mail}=fixture();
 let calls=0;opts.busyTimes=async()=>++calls===1?[]:[[1,2]];
 await assert.rejects(confirmQuickBooking(opts,input),/slot_changed/);
 assert.equal((await quickPackages(db,"alpha",second))[0].remaining,2);assert.equal(mail.length,0);
 let f=fixture();const native=f.opts.gcal;f.opts.gcal=async(...args)=>{if(args[2]==="POST")throw Error("fake timeout");return native(...args);};
 await assert.rejects(confirmQuickBooking(f.opts,input),/calendar_pending/);
 assert.equal((await quickPackages(f.db,"alpha",second))[0].remaining,1);assert.equal(f.mail.length,0);
 f.opts.gcal=native;
 assert.equal((await confirmQuickBooking(f.opts,input)).state,"confirmed");
 assert.equal((await quickPackages(f.db,"alpha",second))[0].remaining,1);assert.equal(f.mail.length,1);
});
test("an expired package or a payment under refund review never appears as usable",async()=>{
 const {db,sql}=fixture();
 assert.equal((await quickPackages(db,"alpha","2027-03-07T17:00:00.000Z"))[0].expires_on,"2027-06-07");
 assert.ok((await quickPackages(db,"alpha","2027-06-06T17:00:00.000Z"))[0]);
 assert.deepEqual(await quickPackages(db,"alpha","2027-06-07T17:00:00.000Z"),[]);
 sql.exec("INSERT INTO practice_admin_refunds(id,stripe_intent_id,stripe_charge_id,booking_id,requested_by,amount_cents,currency,livemode,created_ms,stripe_status,updated_ms) VALUES ('refund-test','pi_fixture','ch_fixture','first','owner',1,'usd',1,1,'pending',1)");
 assert.deepEqual(await quickPackages(db,"alpha",start),[]);
});
test("owner Worker route requires access and signed review before writing",async t=>{
 const {createPublicKey,generateKeyPairSync,sign}=await import("node:crypto");
 const {db,sql}=fixture();
 t.mock.timers.enable({apis:["Date"],now:base});
 const source=readFileSync(new URL("../worker.js",import.meta.url),"utf8").replace(/from "\.\/src\/([^"]+)"/g,(_,f)=>'from "'+new URL("../src/"+f,import.meta.url).href+'"');
 const {default:worker,BookingLock}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
 const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048,privateKeyEncoding:{type:"pkcs8",format:"pem"},publicKeyEncoding:{type:"spki",format:"pem"}});
 const issuer="https://mock-access.cloudflareaccess.com",aud="fixture-quick", origin="https://masonpalmer.co";
 const chunk=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const claims=chunk({alg:"RS256",kid:"t"})+"."+chunk({iss:issuer,aud:[aud],email:"hello@masonpalmer.co",exp:base/1000+1000});
 const jwt=claims+"."+sign("RSA-SHA256",Buffer.from(claims),privateKey).toString("base64url");
 const env={PRACTICE_DB:db,PRACTICE_QUICK_BOOKING:"enabled",PRACTICE_QUICK_CHANGES:"enabled",PRACTICE_ADMIN_ACTIONS:"enabled",ADMIN_ACCESS_ISSUER:issuer,ADMIN_ACCESS_AUD:aud,
   GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({private_key:privateKey,client_email:"mock@example.test"}),RESEND_API_KEY:"re_fixture"};
 const lock=new BookingLock(null,env);env.BOOKING_LOCK={idFromName:()=>1,get:()=>lock};
 let event=null, sent=0, checkoutCalls=0, hostedSession, lastMail, busyFixture=[];
 t.mock.method(globalThis,"fetch",async(u,i={})=>{
   if(u===issuer+"/cdn-cgi/access/certs")return Response.json({keys:[{...createPublicKey(publicKey).export({format:"jwk"}),kid:"t"}]});
   if(u.includes("oauth2.googleapis.com"))return Response.json({access_token:"fake"});
   if(u.includes("/events?")&&u.includes("nextPageToken%2Citems"))return Response.json({items:[]});
   if(u.includes("/freeBusy")){const c=JSON.parse(i.body).items[0].id;return Response.json({calendars:{[c]:{busy:busyFixture}}});}
   if(u.endsWith("/events")&&i.method==="POST"){event={...JSON.parse(i.body),etag:'"calendar-v1"'};return Response.json(event);}
   if(u.includes("/events/")){
     if(i.method==="PATCH"){if(i.headers["If-Match"])assert.equal(i.headers["If-Match"],'"calendar-v1"');event={...event,...JSON.parse(i.body),etag:'"calendar-v2"'};return Response.json(event);}
     if(i.method==="DELETE"){assert.equal(i.headers["If-Match"],'"calendar-v2"');event=null;return new Response(null,{status:204});}
     return event&&u.endsWith("/"+event.id)?Response.json(event):new Response(null,{status:404});
   }
   if(u==="https://api.resend.com/emails"){lastMail=JSON.parse(i.body);assert.ok(["jordan@example.test","no-phone@example.test","short-legacy@example.test"].includes(lastMail.to[0]));sent++;return Response.json({id:"mock-receipt"});}
   if(u.includes("api.stripe.com/v1/prices"))return Response.json({active:true,livemode:true,currency:"usd",unit_amount:25000,type:"one_time"});
   if(u.endsWith("/v1/checkout/sessions")&&i.method==="POST"){
     assert.match(i.headers["Idempotency-Key"],/^admin-checkout-[a-f0-9]{32}$/);
     assert.equal(i.body.get("customer_email"),"test-buyer@example.test");
     assert.equal(i.body.get("metadata[email]"),"test-buyer@example.test");
     hostedSession={id:"cs_staff_fixture",status:"open",url:"https://checkout.stripe.com/c/pay/cs_staff_fixture",
       metadata:Object.fromEntries(["flow","event","plan","email"].map(k=>[k,i.body.get("metadata["+k+"]")]))};
     checkoutCalls++;return Response.json(hostedSession);
   }
   if(u.endsWith("/v1/checkout/sessions/cs_staff_fixture"))return Response.json(hostedSession);
   throw new Error("Unexpected provider");
 });
 const signed=async(data)=>await (await import("../src/admin-action-forms.mjs")).signAdminForm(new Request(origin,{headers:{"Cf-Access-Jwt-Assertion":jwt}}),data);
 const post=(path,body,withJWT=true,from=origin)=>worker.fetch(new Request(origin+"/admin/actions/"+path,{method:"POST",headers:{Origin:from,...(withJWT?{"Cf-Access-Jwt-Assertion":jwt}:{})},body:new URLSearchParams(body)}),env);
 assert.equal((await post("quick-client",{slot:start},false)).status,403);
 assert.equal((await post("quick-client",{slot:start},true,"https://example.test")).status,403);
 const response=await post("quick-review",{clientId:"alpha",proof:await signed({action:"quick-review",slot:start})});
 assert.equal(response.status,200);const page=await response.text();
 assert.match(page,/2 → 1 available/);
 assert.match(page,/No card will be charged/);
 assert.equal(sql.prepare("SELECT count(*) n FROM practice_manual_visits").get().n,0);
 const proof=page.match(/name="proof" value="([^"]+)"/)[1];
 const good=await post("quick-confirm",{package:"p3",proof});
 assert.equal(good.status,200);
 assert.match(await good.text(),/Appointment confirmed/);
 assert.equal(sent,1);
 assert.equal((await post("quick-confirm",{package:"p3",proof})).status,200);
 assert.equal(sent,1);
 const visitId=event.id;
 const edit=await post("quick-edit",{kind:"move",proof:await signed({action:"quick-edit",visitId,expectedStart:start})});
 assert.equal(edit.status,200);
 const ep=(await edit.text()).match(/action="\/admin\/actions\/quick-change-review"[^>]*><input type="hidden" name="proof" value="([^"]+)"/)[1];
 const preview=await post("quick-change-review",{target:second,durationMinutes:"90",proof:ep});
 assert.equal(preview.status,200);assert.equal(event.start.dateTime,start);assert.equal(sent,1);
 const mp=(await preview.text()).match(/name="proof" value="([^"]+)"/)[1];
 const mr=await post("quick-change-apply",{proof:mp});
 assert.match(await mr.text(),/Appointment rescheduled/);assert.equal(event.start.dateTime,second);assert.equal(sent,2);
 const editCancel=await post("quick-edit",{kind:"cancel",proof:await signed({action:"quick-edit",visitId,expectedStart:second})});
 const cancelHtml=await editCancel.text();
 assert.match(cancelHtml,/One package credit will be restored/);assert.equal(sent,2);assert.ok(event);
 const cp=cancelHtml.match(/name="proof" value="([^"]+)"/)[1];
 assert.match(await (await post("quick-change-apply",{proof:cp})).text(),/Appointment canceled/);
 assert.equal(event,null);assert.equal(sent,3);
 assert.match(await (await post("quick-change-apply",{proof:cp})).text(),/Appointment canceled/);
 assert.deepEqual(countDeltas(sql,visitId),[-1,1]);assert.equal(sent,3);
 assert.equal(sql.prepare("SELECT count(*) n FROM practice_payments").get().n,1);
 const flexibleStart=new Date(Date.parse(start)+30*60000).toISOString();
 const publicSlots=async()=>await (await worker.fetch(new Request(origin+"/api/booking/availability"),env)).json();
 const nextFixed=new Date(Date.parse(start)+120*60000).toISOString();
 const publicBefore=await publicSlots();
 assert.equal(publicBefore.slots.includes(flexibleStart),false);
 assert.equal(publicBefore.slots.includes(nextFixed),true);
 sql.prepare("INSERT INTO practice_manual_visits(id,client_id,starts_at,duration_minutes,state,created_at) VALUES('mock-flex-buffer','alpha',?,90,'confirmed',?)")
   .run(flexibleStart,new Date(base).toISOString());
 assert.equal((await publicSlots()).slots.includes(nextFixed),false);
 sql.exec("DELETE FROM practice_manual_visits WHERE id='mock-flex-buffer'");
 const flexiblePicker=await post("quick-client",{slot:flexibleStart,proof:await signed({action:"quick-client"})});
 assert.equal(flexiblePicker.status,200);assert.match(await flexiblePicker.text(),/name="durationMinutes"/);
 const nearClosing=new Date(Date.parse(start)+7*3600000).toISOString();
 const lastHour=await post("quick-client",{slot:nearClosing,proof:await signed({action:"quick-client"})});
 assert.equal(lastHour.status,200);
 const lastHourHtml=await lastHour.text();
 assert.match(lastHourHtml,/<label>Phone \(optional\) <input type="tel"/);
 assert.match(lastHourHtml,/<option value="30">Complimentary 30-minute massage<\/option>/);
 assert.doesNotMatch(lastHourHtml,/<option value="90">/);
 const compProof=await signed({action:"quick-review",slot:flexibleStart});
 assert.equal((await post("quick-review",{clientId:"alpha",proof:compProof,durationMinutes:"60"})).status,200);
 assert.equal((await post("quick-review",{clientId:"alpha",proof:compProof,durationMinutes:"30",plan:"single"})).status,400);
 const shortReview=await post("quick-review",{name:"Jordan Sample",email:"jordan@example.test",phone:"5035550123",proof:compProof,durationMinutes:"30"});
 assert.equal(shortReview.status,200);
 const shortHtml=await shortReview.text();assert.match(shortHtml,/Complimentary 30 minutes/);
 assert.doesNotMatch(shortHtml,/available <small>|Prepare Stripe checkout/);
 const shortProof=shortHtml.match(/name="proof" value="([^"]+)"/)[1];
 assert.equal((await post("quick-confirm",{proof:shortProof,package:"p3"})).status,400);
 const short=await post("quick-confirm",{proof:shortProof,package:"none",durationMinutes:"90"});
 assert.equal(short.status,200);assert.match(await short.text(),/Complimentary 30 minutes/);
 const shortId=event.id;
 assert.equal(event.start.dateTime,flexibleStart);
 assert.equal(sql.prepare("SELECT phone_e164 FROM practice_manual_visits WHERE id=?").get(shortId).phone_e164,"+15035550123");
 const beforeGap=new Date(Date.parse(flexibleStart)+30*60000).toISOString();
 const afterGap=new Date(Date.parse(flexibleStart)+60*60000).toISOString();
 const openProof=await signed({action:"quick-client"});
 assert.equal((await post("quick-client",{slot:beforeGap,proof:openProof})).status,409);
 assert.equal((await post("quick-client",{slot:afterGap,proof:openProof})).status,200);
 assert.equal(Date.parse(event.end.dateTime)-Date.parse(event.start.dateTime),30*60000);
 assert.match(lastMail.text,/complimentary 30-minute massage/);
 const times=Buffer.from(lastMail.attachments[0].content,"base64").toString("utf8");
 const dtEnd=new Date(Date.parse(flexibleStart)+30*60000).toISOString().replace(/[-:]|[.]000/g,"");
 assert.match(times,new RegExp("DTEND:"+dtEnd));
 assert.deepEqual(countDeltas(sql,shortId),[]);assert.equal(checkoutCalls,0);assert.equal(sent,4);
 assert.equal((await post("quick-confirm",{proof:shortProof,package:"none"})).status,200);
 assert.equal(sent,4);
 const startMove=await post("quick-edit",{kind:"move",proof:await signed({action:"quick-edit",visitId:shortId,expectedStart:flexibleStart})});
 const movProof=(await startMove.text()).match(/action="\/admin\/actions\/quick-change-review"[^>]*><input type="hidden" name="proof" value="([^"]+)"/)[1];
 const shortPreview=await post("quick-change-review",{target:second,durationMinutes:"30",proof:movProof});
 const shortMoveProof=(await shortPreview.text()).match(/name="proof" value="([^"]+)"/)[1];
 assert.match(await (await post("quick-change-apply",{proof:shortMoveProof})).text(),/Appointment rescheduled/);
 assert.equal(event.start.dateTime,second);assert.equal(Date.parse(event.end.dateTime)-Date.parse(second),30*60000);
 assert.match(lastMail.text,/complimentary 30-minute massage/);
 const shortCancel=await post("quick-edit",{kind:"cancel",proof:await signed({action:"quick-edit",visitId:shortId,expectedStart:second})});
 const shortCancelProof=(await shortCancel.text()).match(/name="proof" value="([^"]+)"/)[1];
 assert.match(await (await post("quick-change-apply",{proof:shortCancelProof})).text(),/Appointment canceled/);
 assert.equal(event,null);assert.equal(sent,6);assert.deepEqual(countDeltas(sql,shortId),[]);
 assert.equal(sql.prepare("SELECT duration_minutes FROM practice_manual_visits WHERE id=?").get(shortId).duration_minutes,30);
 assert.equal(sql.prepare("SELECT count(*) n FROM practice_payments").get().n,1);
 env.STRIPE_BOOKING_MODE="live";env.STRIPE_SECRET_KEY="rk_live_FIXTURE";env.STRIPE_WEBHOOK_SECRET="whsec_TEST";
 const details={name:"Test Buyer",email:"test-buyer@example.test",phone:"5035550121",plan:"single",proof:await signed({action:"quick-review",slot:flexibleStart})};
 assert.equal((await post("quick-review",details)).status,400);
 env.PRACTICE_ADMIN_HOSTED_CHECKOUT="enabled";
 const launch=await post("quick-client",{slot:start,proof:await signed({action:"quick-client"})});
 assert.match(await launch.text(),/type="tel".*name="plan"/s);
 assert.equal((await post("quick-review",{...details,phone:""})).status,400);
 const review=(await post("quick-review",details));assert.equal(review.status,200);
 const html=await review.text();
 assert.match(html,/Single session · \$250/);
 assert.equal(checkoutCalls,0);
 const pp=html.match(/name="proof" value="([^"]+)"/)[1];
 assert.equal((await post("quick-pay",{proof:pp},false)).status,403);
 const first=await post("quick-pay",{proof:pp,plan:"12-full"});
 assert.equal(first.status,200);assert.match(await first.text(),/https:\/\/checkout.stripe.com\/c\/pay/);
 assert.equal((await post("quick-pay",{proof:pp})).status,200);
 assert.equal(checkoutCalls,1);assert.equal(sent,6);
 assert.equal(sql.prepare("SELECT count(*) n FROM practice_payments").get().n,1);
 const noPhone={name:"New Client",email:"no-phone@example.test",durationMinutes:"30",proof:await signed({action:"quick-review",slot:nearClosing})};
 assert.equal((await post("quick-review",{...noPhone,phone:"123"})).status,400);
 const noPhoneReview=await post("quick-review",{...noPhone,phone:""});
 assert.equal(noPhoneReview.status,200);
 const noPhoneProof=(await noPhoneReview.text()).match(/name="proof" value="([^"]+)"/)[1];
 const noPhoneBooking=await post("quick-confirm",{proof:noPhoneProof,package:"none"});
 assert.equal(noPhoneBooking.status,200);
 assert.match(await noPhoneBooking.text(),/Appointment confirmed/);
 assert.equal(lastMail.to[0],"no-phone@example.test");
 assert.equal(sql.prepare("SELECT phone_e164 FROM practice_manual_visits WHERE id=?").get(event.id).phone_e164,null);
 assert.equal(sent,7);

 // Use the same signed forms as the CRM, with a minute outside the public grid and hours.
 const custom={customDay:"2026-12-15",customTime:"17:43"};
 const customIso="2026-12-16T01:43:00.000Z";
 const customProof=await signed({action:"quick-client"});
 const customPicker=await post("quick-client",{...custom,proof:customProof});
 assert.equal(customPicker.status,200);
 const pickerText=await customPicker.text();
 assert.match(pickerText,/<option value="90">/);
 const customReviewProof=pickerText.match(/action="\/admin\/actions\/quick-review" method="post"><input type="hidden" name="proof" value="([^"]+)"/)[1];
 const customReview=await post("quick-review",{proof:customReviewProof,name:"Jordan Sample",email:"jordan@example.test",durationMinutes:"90"});
 assert.equal(customReview.status,200);
 const customConfirm=(await customReview.text()).match(/name="proof" value="([^"]+)"/)[1];
 assert.match(await (await post("quick-confirm",{proof:customConfirm,package:"none"})).text(),/Appointment confirmed/);
 assert.equal(event.start.dateTime,customIso);
 assert.equal(event.end.dateTime,"2026-12-16T03:13:00.000Z");
 assert.ok(!(await publicSlots()).slots.includes(customIso));

 const old="2026-12-29T20:00:00.000Z",paidId="c".repeat(32),target="2026-12-16T01:30:00.000Z";
 sql.exec(`INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES('paid60','alpha','cs_paid60','invite-60',1);
   INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES('${paidId}','alpha','paid60','${old}','confirmed');
   INSERT INTO practice_payments VALUES('pi_paid60','${paidId}',7500,'usd','2026-12-09T15:00:00.000Z');`);
 // Move the fixture's 90-minute booking to a different day so there is no overlap.
 sql.prepare("UPDATE practice_manual_visits SET starts_at=? WHERE id=?").run("2026-12-17T01:43:00.000Z",event.id);
 event={id:paidId,etag:'"calendar-v1"',status:"confirmed",start:{dateTime:old},extendedProperties:{private:{stripe:"cs_paid60",booking:"paid"}}};
 const paidProof=await signed({action:"prepare",bookingId:paidId,expectedStart:old});
 const form={kind:"reschedule",customDay:"2026-12-15",customTime:"17:30",proof:paidProof};
 const list=await post("prepare",{kind:"reschedule",proof:paidProof});
 assert.match(await list.text(),/Review custom time/);
 busyFixture=[{start:"2026-12-16T02:00:00.000Z",end:"2026-12-16T02:15:00.000Z"}];
 assert.equal((await post("prepare",form)).status,409);
 busyFixture=[];
 const paidReview=await post("prepare",form);
 assert.equal(paidReview.status,200);
 const paidApply=(await paidReview.text()).match(/name="proof" value="([^"]+)"/)[1];
 busyFixture=[{start:"2026-12-16T02:00:00.000Z",end:"2026-12-16T02:15:00.000Z"}];
 assert.equal((await post("confirm",{proof:paidApply,confirm:"yes"})).status,409);
 assert.equal(event.start.dateTime,old);
 busyFixture=[];
 assert.match(await (await post("confirm",{proof:paidApply,confirm:"yes"})).text(),/Appointment rescheduled/);
 assert.equal(event.id,paidId);
 assert.equal(event.start.dateTime,target);
 assert.equal(event.end.dateTime,"2026-12-16T02:30:00.000Z");
 assert.equal(sql.prepare("SELECT starts_at FROM practice_bookings WHERE id=?").get(paidId).starts_at,target);
 assert.equal(sql.prepare("SELECT amount_cents FROM practice_payments WHERE booking_id=?").get(paidId).amount_cents,7500);
 // Import and redeem one credit through the real signed staff form.
 const {saveLegacyClient}=await import("../src/admin-legacy-credits.mjs");
 const legacyClient="73ce1d54-f73e-4895-9dbd-20cbea2f0763",legacyId="legacy-60:"+legacyClient;
 await saveLegacyClient(db,{id:legacyClient,first:"Short",last:"Legacy",email:"short-legacy@example.test",phone:"+15035550222",minutes:60,credits:1});
 const legacyStart="2026-12-21T18:00:00.000Z";
 const staffReview=await post("quick-review",{clientId:legacyClient,durationMinutes:"60",proof:await signed({action:"quick-review",slot:legacyStart})});
 assert.equal(staffReview.status,200);const legacyPage=await staffReview.text();assert.match(legacyPage,/60 minutes/);assert.match(legacyPage,/imported 60-minute credit/);assert.match(legacyPage,/value="none"[^>]*checked/);
 const legacyProof=legacyPage.match(/name="proof" value="([^"]+)"/)[1];
 const legacyConfirm=await post("quick-confirm",{proof:legacyProof,package:legacyId});assert.equal(legacyConfirm.status,200,await legacyConfirm.clone().text());
 assert.equal(Date.parse(event.end.dateTime)-Date.parse(event.start.dateTime),3600000);
 assert.equal(sql.prepare("SELECT remaining FROM practice_quick_book_packages WHERE id=?").get(legacyId).remaining,0);
 assert.equal(checkoutCalls,1);

});
const changeId="a".repeat(32), cancelId="b".repeat(32);
const contact={reviewedName:"Jordan Sample",reviewedEmail:"jordan@example.test"};
const move={...contact,operationId:changeId,visitId:id,kind:"move",expectedStart:start,targetStart:second};
const cancel={...contact,operationId:cancelId,visitId:id,kind:"cancel",expectedStart:start};
const countDeltas=(sql,event)=>sql.prepare("SELECT delta FROM session_ledger WHERE event_id=? ORDER BY delta").all(event).map(v=>v.delta);

test("manual reschedule keeps the original appointment ID and package debit on duplicate requests",async()=>{
 const {db,sql,opts,map,calendar,mail}=fixture();
 await confirmQuickBooking(opts,input);
 const result=await changeManualVisit(opts,move);
 assert.equal(result.visit.starts_at,second);
 assert.equal(result.action.mail_state,"accepted");
 assert.equal(map.get(id).start.dateTime,second);
 assert.equal(map.get(id).extendedProperties.private.manualAction,changeId);
 const repeat=await changeManualVisit(opts,move);
 assert.equal(repeat.action.state,"applied");
 assert.deepEqual(countDeltas(sql,id),[-1]);
 assert.equal((await quickPackages(db,"alpha","2026-12-16T17:00:00.000Z"))[0].remaining,1);
 assert.equal(calendar.filter(x=>x.method==="PATCH").length,1);
 assert.equal(mail.length,2);
});

test("confirmed cancellation returns one credit and sends one notice, with no Stripe charge/refund",async()=>{
 const {db,sql,opts,map,calendar,mail}=fixture();
 await confirmQuickBooking(opts,input);
 const first=await changeManualVisit(opts,cancel);
 assert.equal(first.visit.state,"released");
 assert.ok(first.visit.cancelled_at);
 assert.equal(first.action.mail_state,"accepted");
 assert.equal(map.has(id),false);
 const retry=await changeManualVisit(opts,cancel);
 assert.equal(retry.action.state,"applied");
 assert.deepEqual(countDeltas(sql,id),[-1,1]);
 assert.equal((await quickPackages(db,"alpha",second))[0].remaining,2);
 assert.equal(sql.prepare("SELECT count(*) n FROM practice_payments").get().n,1);
 assert.equal(sql.prepare("SELECT count(*) n FROM practice_admin_refunds").get().n,0);
 assert.equal(calendar.filter(x=>x.method==="DELETE").length,1);
 assert.equal(mail.length,2);
});

test("a move is denied if the new slot is busy or after package expiry",async()=>{
 const f=fixture();
 await confirmQuickBooking(f.opts,input);
 assert.equal(await canMoveManualVisit(f.opts,id,"2027-03-07T17:00:00.000Z"),true);
 assert.equal(await canMoveManualVisit(f.opts,id,"2027-06-07T17:00:00.000Z"),false);
 f.opts.busyTimes=async()=>[[123,456]];
 await assert.rejects(changeManualVisit(f.opts,move),/slot_changed/);
 assert.equal(f.map.get(id).start.dateTime,start);
 assert.equal(f.mail.length,1);
 assert.deepEqual(countDeltas(f.sql,id),[-1]);
});

test("lost move/delete response reconciles without a duplicate event or credit change",async()=>{
 const f=fixture();
 await confirmQuickBooking(f.opts,input);
 const original=f.opts.gcal;
 f.opts.gcal=async(...args)=>{
   const answer=await original(...args);
   if(args[2]==="PATCH"||args[2]==="DELETE")throw Error("network dropped after provider committed");
   return answer;
 };
 await changeManualVisit(f.opts,move);
 await changeManualVisit(f.opts,{...cancel,expectedStart:second});
 assert.deepEqual(countDeltas(f.sql,id),[-1,1]);
 assert.equal(f.calendar.filter(x=>x.method==="PATCH").length,1);
 assert.equal(f.calendar.filter(x=>x.method==="DELETE").length,1);
 assert.equal(f.mail.length,3);
});

test("uncertain Calendar cancellation does not release a credit or email until confirmed",async()=>{
 const f=fixture();
 await confirmQuickBooking(f.opts,input);
 const original=f.opts.gcal;
 f.opts.gcal=async(...args)=>{if(args[2]==="DELETE")throw Error("provider timeout");return original(...args);};
 await assert.rejects(changeManualVisit(f.opts,cancel),/calendar_pending/);
 assert.deepEqual(countDeltas(f.sql,id),[-1]);assert.equal(f.mail.length,1);
 f.opts.gcal=original;
 await changeManualVisit(f.opts,cancel);
 assert.deepEqual(countDeltas(f.sql,id),[-1,1]);assert.equal(f.mail.length,2);
});

test("moving the last allocated session does not require a spare credit",async()=>{
 const f=fixture();
 await confirmQuickBooking(f.opts,input);
 await confirmQuickBooking(f.opts,{...input,operationId:other,slot:second,creditsBefore:1});
 const later="2026-12-16T17:00:00.000Z";
 assert.equal(await canMoveManualVisit(f.opts,id,later),true);
 await changeManualVisit(f.opts,{...move,targetStart:later});
 assert.deepEqual(countDeltas(f.sql,id),[-1]);
 assert.deepEqual(await quickPackages(f.db,"alpha","2026-12-21T17:00:00.000Z"),[]);
});


test("package expiry caps month-end days and trigger enforces the extended period",async()=>{
 const f=fixture();
 f.sql.exec("UPDATE practice_bookings SET starts_at='2026-08-31T16:00:00.000Z' WHERE id='first'");
 assert.equal((await quickPackages(f.db,"alpha","2027-02-27T17:00:00.000Z"))[0].expires_on,"2027-02-28");
 assert.deepEqual(await quickPackages(f.db,"alpha","2027-02-28T17:00:00.000Z"),[]);
 const ins=f.sql.prepare("INSERT INTO practice_manual_visits(id,client_id,starts_at,package_id,credits_before,created_at) VALUES (?,'alpha',?,'p3',?,'2026-12-09T20:00:00.000Z')");
 ins.run("extended","2027-02-27T17:00:00.000Z",2);
 assert.throws(()=>ins.run("expired","2027-02-28T17:00:00.000Z",1),/quick_booking_package_changed/);
 assert.equal(f.sql.prepare("SELECT count(*) AS n FROM session_ledger WHERE purchase_id='p3'").get().n,2);
});

test("staff can reserve a 60-minute imported credit with or without a phone",async()=>{
 const {saveLegacyClient}=await import("../src/admin-legacy-credits.mjs");
 const {manualVisitMinutes}=await import("../src/invite-cash.mjs");
 for(const phone of [null,"+15035550222"]){
 const {sql,db,opts,map,mail}=fixture(),clientId="73ce1d54-f73e-4895-9dbd-20cbea2f0763",pkg="legacy-60:"+clientId;
 await saveLegacyClient(db,{id:clientId,first:"Test",last:"Legacy",email:"short@example.test",phone:"+15035550222",credits:2,minutes:60});
 assert.deepEqual(await quickPackages(db,clientId,start,90),[]);
 assert.equal((await quickPackages(db,clientId,start,60))[0].remaining,2);
 opts.eventFactory=v=>({id:v.id,status:"confirmed",start:{dateTime:v.starts_at},end:{dateTime:new Date(Date.parse(v.starts_at)+3600000).toISOString()},extendedProperties:{private:{manualBooking:v.id}}});
 const request={operationId:id,clientId,slot:start,reviewedName:"Test Legacy",reviewedEmail:"short@example.test",selectedPackage:pkg,creditsBefore:2,durationMinutes:60,phone};
 const visit=await confirmQuickBooking(opts,request);assert.equal(visit.state,"confirmed");assert.equal(manualVisitMinutes(visit),60);
 assert.equal((await quickPackages(db,clientId,second,60))[0].remaining,1);
 assert.equal((await confirmQuickBooking(opts,request)).state,"confirmed");
 assert.equal(map.size,1);assert.equal(mail.length,1);
 assert.equal(sql.prepare("SELECT count(*) n FROM practice_payments").get().n,1);
 }
});
