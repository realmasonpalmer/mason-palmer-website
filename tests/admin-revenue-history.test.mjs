import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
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
sql.exec("ALTER TABLE practice_manual_visits ADD COLUMN id; UPDATE practice_manual_visits SET id='manual-'||rowid; CREATE TABLE practice_appointment_checkouts(visit_id,status,amount_cents); INSERT INTO practice_appointment_checkouts VALUES ('manual-4','paid',25000),('manual-1','paid',2500)");
const withManual=await readRevenueHistory(db,'7',now);
assert.equal(withManual.verifiedPaidBookings,4);assert.equal(withManual.freeBookings,1);assert.equal(withManual.otherBookings,0);assert.equal(withManual.appointmentsBooked,6);
