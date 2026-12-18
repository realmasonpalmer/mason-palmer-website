import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {beginAppointmentCheckout,acceptAppointmentCheckout,appointmentPaymentFlow} from '../src/admin-appointment-checkout.mjs';
import {reserveAppointmentType,finishAppointmentType} from '../src/admin-appointment-type.mjs';
import {readAnnualDashboardCash} from '../src/admin-dashboard-data.mjs';
import {readRevenueHistory,revenueActionsApi,readRevenueActions} from '../src/admin-revenue-actions.mjs';
const sql=new DatabaseSync(':memory:');
const db={prepare(q){const stmt=args=>({all:async()=>({results:sql.prepare(q).all(...args)}),first:async()=>sql.prepare(q).get(...args)});return {...stmt([]),bind:(...a)=>stmt(a)}}};
sql.exec(`CREATE TABLE practice_revenue_actions(category,quantity,at);
CREATE TABLE practice_communications(id,channel,subject,status,provider_id,kind,contact_id,created_at);
CREATE TABLE practice_lead_touches(channel,kind,lead_id,at); CREATE TABLE practice_lead_social_receipts(task,kind,lead_id,at);
CREATE TABLE practice_manual_visits(duration_minutes,package_id,booked_at,state,cancelled_at);
CREATE TABLE practice_bookings(id,purchase_id,calendar_status,created_at,cancelled_at);
CREATE TABLE practice_payments(booking_id,amount_cents,paid_at);
CREATE TABLE purchases(id,sessions);
CREATE TABLE practice_appointment_reminder_receipts(id); CREATE TABLE practice_confirmation_resends(id)`);
const now=Date.parse('2026-12-17T20:00:00Z');
sql.prepare('INSERT INTO practice_revenue_actions VALUES (?,?,?)').run('dm',3,now);
const comm=sql.prepare('INSERT INTO practice_communications VALUES (?,?,?,?,?,?,?,?)');
comm.run('1','email',null,'accepted','p1','b2c','A',now);
comm.run('2','sms',null,'delivered','p2','b2c','A',now);
comm.run('3','sms','Booking confirmation','delivered','p3','client','B',now);
comm.run('4','email',null,'accepted','p4','client','B',now);
sql.exec("INSERT INTO practice_appointment_reminder_receipts VALUES ('4')");
sql.exec("INSERT INTO practice_lead_touches VALUES ('dm','instagram','C','2026-12-12T08:00:00Z'),('call','b2c','A','2026-12-12T08:00:00Z'),('dm','instagram','OLD','2026-10-01T00:00:00Z')");
sql.exec("INSERT INTO practice_lead_social_receipts VALUES ('dm','instagram','C','2026-12-12T08:00:00Z')");
sql.exec("INSERT INTO practice_manual_visits VALUES (30,NULL,'2026-12-15T12:00:00Z','confirmed',NULL),(30,NULL,'2026-12-15T12:00:00Z','confirmed','2026-12-16T12:00:00Z'),(30,NULL,NULL,'pending',NULL),(90,NULL,'2026-12-15T12:00:00Z','confirmed',NULL),(90,'p1','2026-12-15T12:00:00Z','confirmed',NULL)");
sql.exec("INSERT INTO purchases VALUES ('p1',3),('p2',1),('p3',6); INSERT INTO practice_bookings VALUES ('b1','p1','confirmed','2026-12-14 10:00:00',NULL),('b2','p2','confirmed','2026-12-15 10:00:00',NULL),('b3','p3','pending','2026-12-16 10:00:00',NULL); INSERT INTO practice_payments VALUES ('b1',75000,'2026-12-14T10:00:00Z'),('b2',25000,'2026-12-15T10:00:00Z')");
const cashReader=range=>readAnnualDashboardCash({now,range,listStripe:async path=>{
 assert.match(path,/created%5Bgte%5D=1796976000/);
 return {object:'list',has_more:false,data:[{id:'txn_paid1',created:Math.floor(now/1000)-60,amount:75000,currency:'usd',reporting_category:'charge',type:'charge',source:{livemode:true,object:'charge',paid:true,captured:true,status:'succeeded',payment_intent:'pi_paid1'}}]};
}});
const d=await readRevenueHistory(db,'7',now,cashReader);
assert.deepEqual(d,{period:'7',from:'2026-12-11',through:'2026-12-17',total:8,breakdown:{call:1,text:1,email:1,dm:5,social:0,stage:0,other:0},knownContacts:2,unattributed:3,freeBookings:2,freeCanceled:1,appointmentsBooked:6,appointmentsCanceled:1,verifiedPaidBookings:2,packageVisitBookings:1,otherBookings:1,packagesSold:1,cashCents:75000});
assert.equal((await readRevenueHistory(db,'all',now)).total,9);
assert.equal((await readRevenueActions(db,now)).total,5);
assert.equal((await revenueActionsApi(new Request('https://masonpalmer.co/admin/api/revenue-actions?history=bad'),db,'https://masonpalmer.co',now)).status,400);
assert.equal((await (await revenueActionsApi(new Request('https://masonpalmer.co/admin/api/revenue-actions?history=7'),db,'https://masonpalmer.co',now)).json()).total,8);
console.log('History, all-time, distinct contact records, cancellations, exclusions, existing daily counter and API passed.');

// Compare identical Pacific-day ranges; legacy SQLite and ISO timestamps agree at midnight.
sql.exec("INSERT INTO practice_lead_touches VALUES ('dm','instagram','A','2026-12-17 08:00:00'),('call','b2c','B','2026-12-17T08:00:00Z'),('dm','instagram','C','2026-12-18T08:00:00Z'),('dm','instagram','D','2026-12-17T07:59:59Z')");
const daily=await readRevenueActions(db,now), sameDay=await readRevenueHistory(db,'today',now);
assert.equal(daily.total,7);assert.equal(sameDay.total,daily.total);assert.deepEqual(sameDay.breakdown,daily.breakdown);
assert.equal((await (await revenueActionsApi(new Request('https://masonpalmer.co/admin/api/revenue-actions?history=today'),db,'https://masonpalmer.co',now)).json()).total,7);

// Manual checkout receipts also count as paid bookings, not complimentary/unpaid visits.
sql.exec("ALTER TABLE practice_manual_visits ADD COLUMN id; UPDATE practice_manual_visits SET id='manual-'||rowid; CREATE TABLE practice_appointment_checkouts(visit_id TEXT PRIMARY KEY,status,amount_cents,paid_at); INSERT INTO practice_appointment_checkouts VALUES ('manual-4','paid',25000,'2026-12-15T12:05:00Z'),('manual-1','paid',2500,'2026-12-15T12:05:00Z')");
const withManual=await readRevenueHistory(db,'7',now);
assert.equal(withManual.verifiedPaidBookings,4);assert.equal(withManual.freeBookings,1);assert.equal(withManual.otherBookings,0);assert.equal(withManual.appointmentsBooked,6);

 // Two completed intro upgrades, one open and one expired. The original appointment
 // takes place in the previous reporting period; only confirmed paid receipts count today.
sql.exec(`CREATE TABLE practice_manual_visit_type_origin(visit_id TEXT PRIMARY KEY,original_minutes INTEGER);
 INSERT INTO practice_manual_visits VALUES
 (60,NULL,'2026-12-02T17:00:00Z','confirmed',NULL,'upgrade-60'),
 (90,NULL,'2026-12-02T17:00:00Z','confirmed',NULL,'upgrade-90'),
 (60,NULL,'2026-12-02T17:00:00Z','confirmed',NULL,'upgrade-open'),
 (90,NULL,'2026-12-02T17:00:00Z','confirmed',NULL,'upgrade-expired');
 INSERT INTO practice_manual_visit_type_origin VALUES ('upgrade-60',30),('upgrade-90',30),('upgrade-open',30),('upgrade-expired',30);
 INSERT INTO practice_appointment_checkouts VALUES
 ('upgrade-60','paid',7500,'2026-12-17T08:00:00Z'),('upgrade-90','paid',15000,'2026-12-17T12:00:00Z'),
 ('upgrade-open','open',7500,NULL),('upgrade-expired','expired',15000,NULL)`);
const todayUpgrades=await (await revenueActionsApi(new Request('https://masonpalmer.co/admin/api/revenue-actions?history=today'),db,'https://masonpalmer.co',now)).json();
assert.equal(todayUpgrades.freeBookings,0);
assert.equal(todayUpgrades.verifiedPaidBookings,2);
assert.equal(todayUpgrades.appointmentsBooked,0);
assert.equal(todayUpgrades.otherBookings,0);
const allUpgrades=await readRevenueHistory(db,'all',now);
assert.equal(allUpgrades.freeBookings,5);
assert.equal(allUpgrades.verifiedPaidBookings,6);
assert.equal(allUpgrades.appointmentsBooked,10);
assert.equal(allUpgrades.otherBookings,0);

 // Exercise actual type change, appointment checkout, and provider-completion hooks
 // against mock Stripe (no external request), with the production 60-minute override.
sql.exec(`DROP TABLE practice_appointment_checkouts;
 CREATE UNIQUE INDEX visit_id_fixture ON practice_manual_visits(id);
 ALTER TABLE practice_manual_visits ADD COLUMN client_id;
 ALTER TABLE practice_manual_visits ADD COLUMN starts_at;
 ALTER TABLE practice_manual_visits ADD COLUMN appointment_duration_override;
 ALTER TABLE practice_manual_visits ADD COLUMN last_change_id;
 ALTER TABLE purchases ADD COLUMN stripe_session_id;
 ALTER TABLE purchases ADD COLUMN created_at;
 ALTER TABLE purchases ADD COLUMN client_id;
 ALTER TABLE practice_bookings ADD COLUMN client_id;
 CREATE TABLE clients(id PRIMARY KEY,email);
 INSERT INTO clients VALUES ('fixture','fixture@example.invalid');`);
db.prepare=q=>{const stmt=args=>({all:async()=>({results:sql.prepare(q).all(...args)}),first:async()=>sql.prepare(q).get(...args),run:async()=>({meta:sql.prepare(q).run(...args)})});return {...stmt([]),bind:(...a)=>stmt(a)}};
db.batch=async ops=>Promise.all(ops.map(o=>o.run()));
const env={PRACTICE_DB:db,BOOKING_LOCK:{},STRIPE_BOOKING_MODE:'live',STRIPE_SECRET_KEY:'sk_live_fixture',STRIPE_WEBHOOK_SECRET:'whsec_fixture'};
const started='2026-12-02T17:00:00Z';
const start='2026-12-17T17:00:00Z';
for (const [newMinutes,amount,index] of [[60,75,1],[90,150,2]]){
 const visitId='actual-'+index;
 sql.prepare(`INSERT INTO practice_manual_visits(id,client_id,starts_at,booked_at,duration_minutes,state) VALUES(?,'fixture',?,?,30,'confirmed')`).run(visitId,start,started);
 const edit={visitId,operation:'edit-'+index,startsAt:start,minutes:30,newMinutes,etag:'fixture',clientId:'fixture'};
 assert.ok(await reserveAppointmentType(db,edit));
 assert.equal(await finishAppointmentType(db,edit),true);
 let session;
 const stripe=async(_env,path,params,method)=>{
  assert.equal(path,'checkout/sessions');assert.equal(method,'POST');
  assert.equal(params['line_items[0][price_data][unit_amount]'],amount*100);
  return session={id:'cs_live_fixture'+index,mode:'payment',currency:'usd',livemode:true,amount_total:amount*100,status:'open',payment_status:'unpaid',
   url:'https://checkout.stripe.com/c/pay/fixture'+index,metadata:{flow:appointmentPaymentFlow,visit:visitId,operation:params['metadata[operation]']}};
 };
 const prior=await readRevenueHistory(db,'today',now);
 const checkout=await beginAppointmentCheckout(env,{clientId:'fixture',visitId,startsAt:start,durationMinutes:newMinutes},String(amount),{stripe,origin:'https://masonpalmer.co',now});
 assert.equal(checkout.status,303);
 assert.equal((await readRevenueHistory(db,'today',now)).verifiedPaidBookings,prior.verifiedPaidBookings);
 const paid={...session,status:'complete',payment_status:'paid',payment_intent:'pi_fixture'+index};
 assert.equal(await acceptAppointmentCheckout(db,paid,now),true);
 assert.equal(await acceptAppointmentCheckout(db,paid,now),true);
 const after=await readRevenueHistory(db,'today',now);
 assert.equal(after.verifiedPaidBookings,index);
 assert.equal(after.appointmentsBooked,0);
}
assert.equal((await readRevenueHistory(db,'all',now)).freeBookings,8);

 // An explicit post-visit promo checkout can also leave the original 30-minute
 // duration intact. Its payment is a separate milestone, not a new appointment.
if(!sql.prepare('PRAGMA table_info(practice_appointment_checkouts)').all().some(c=>c.name==='upgrade_minutes'))sql.exec('ALTER TABLE practice_appointment_checkouts ADD COLUMN upgrade_minutes INTEGER');
sql.exec(`INSERT INTO practice_manual_visits(id,client_id,starts_at,booked_at,duration_minutes,state) VALUES
 ('direct-60','fixture','2026-12-17T14:00:00Z','2026-12-17T09:00:00Z',30,'confirmed'),
 ('direct-90','fixture','2026-12-17T15:00:00Z','2026-12-17T09:00:00Z',30,'confirmed');
 INSERT INTO practice_appointment_checkouts(visit_id,client_id,operation,starts_at,email,amount_cents,created_ms,status,paid_at,upgrade_minutes)
 VALUES ('direct-60','fixture','direct-60','2026-12-17T14:00:00Z','fixture@example.invalid',7500,1797500000000,'paid','2026-12-17T15:00:00Z',60),
 ('direct-90','fixture','direct-90','2026-12-17T15:00:00Z','fixture@example.invalid',15000,1797500000000,'paid','2026-12-17T16:00:00Z',90)`);
const direct=await readRevenueHistory(db,'today',now);
assert.equal(direct.freeBookings,2);
assert.equal(direct.verifiedPaidBookings,4);
assert.equal(direct.appointmentsBooked,2);
assert.equal(direct.otherBookings,0);

sql.exec(`INSERT INTO practice_manual_visits(id,client_id,starts_at,booked_at,duration_minutes,state) VALUES
 ('direct-regular-60','fixture','2026-12-17T14:00:00Z','2026-12-17T09:00:00Z',30,'confirmed'),
 ('direct-regular-90','fixture','2026-12-17T15:00:00Z','2026-12-17T09:00:00Z',30,'confirmed');
 INSERT INTO practice_appointment_checkouts(visit_id,client_id,operation,starts_at,email,amount_cents,created_ms,status,paid_at,upgrade_minutes)
 VALUES ('direct-regular-60','fixture','direct-regular-60','2026-12-17T14:00:00Z','fixture@example.invalid',17500,1797500000000,'paid','2026-12-17T15:00:00Z',60),
 ('direct-regular-90','fixture','direct-regular-90','2026-12-17T15:00:00Z','fixture@example.invalid',25000,1797500000000,'paid','2026-12-17T16:00:00Z',90)`);
const regular=await readRevenueHistory(db,'today',now);
assert.equal(regular.freeBookings,4);
assert.equal(regular.verifiedPaidBookings,6);
assert.equal(regular.appointmentsBooked,4);
assert.equal(regular.otherBookings,0);
