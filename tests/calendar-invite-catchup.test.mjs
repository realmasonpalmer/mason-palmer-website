import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {DatabaseSync} from "node:sqlite";
import {catchUpCalendarInvites} from "../src/calendar-invite-catchup.mjs";
import {manualEventMatches} from "../src/admin-quick-booking.mjs";

const HOUR=3600000, now=Date.parse("2026-12-22T21:00:00Z"), key=n=>n.repeat(32);
const env0={GOOGLE_BOOKING_INVITE_ORGANIZER:"organizer@example.test",GOOGLE_BOOKING_INVITES_SINCE:"2026-12-15T12:00:00Z"};
const deps=gcal=>({gcal,matchesManual:(e,v)=>manualEventMatches(e,v,90*60000)});
async function setup(t){
  const sql=new DatabaseSync(":memory:");t.after(()=>sql.close());
  for(const f of ["0001_practice.sql","0004_single_booking_admin.sql","0006_admin_scheduling.sql","0005_admin_refunds.sql","0015_admin_quick_booking.sql","0016_admin_manual_changes.sql","0026_comped_admin_visits.sql","0027_admin_visit_phone.sql"])
    sql.exec(await readFile(new URL("../migrations/"+f,import.meta.url),"utf8"));
  const PRACTICE_DB={prepare:q=>{const bind=(...p)=>({first:async()=>sql.prepare(q).get(...p)||null,all:async()=>({results:sql.prepare(q).all(...p)}),run:async()=>sql.prepare(q).run(...p)});return {...bind(),bind};}};
  const events=new Map(),sent=[];
  const add=(n,{start="2026-12-28T18:00:00.000Z",state="confirmed",minutes=30}={})=>{
    const id=key(n);
    sql.prepare("INSERT INTO clients(id,email,name) VALUES(?,?,?)").run(n,n+"@example.test",n);
    sql.prepare("INSERT INTO practice_manual_visits(id,client_id,starts_at,state,created_at,duration_minutes) VALUES(?,?,?,?,?,?)").run(id,n,start,state,"2026-12-13T21:00:00.000Z",minutes);
    events.set(id,{id,status:"confirmed",etag:'"1"',start:{dateTime:start},end:{dateTime:new Date(Date.parse(start)+minutes*60000).toISOString()},extendedProperties:{private:{manualBooking:id}}});
  };
  let down=false;
  const gcal=async(_e,path,method,body)=>{
    const [id,query]=path.slice(1).split("?"),event=events.get(id);
    if(!method)return event||null;
    if(down)throw Error("calendar_write_503");
    if(query==="sendUpdates=all")sent.push(body.attendees[0].email);
    const saved={...event,...body};events.set(id,saved);return saved;
  };
  return {sql,env:{...env0,PRACTICE_DB},add,events,sent,gcal,fail:x=>{down=x;}};
}

test("upcoming bookings made before the cutoff are invited exactly once",async t=>{
  const x=await setup(t);
  x.add("a");x.add("b",{start:"2026-12-29T18:00:00.000Z",minutes:90});
  x.add("c",{start:"2026-12-20T18:00:00.000Z"});
  x.add("d",{start:"2026-12-30T18:00:00.000Z",state:"released"});
  for(let i=0;i<3;i++)await catchUpCalendarInvites(x.env,deps(x.gcal),now+i*2*HOUR);
  assert.deepEqual(x.sent,["a@example.test","b@example.test"]);
  // A guest the owner later removes is not invited again.
  x.events.set(key("a"),{...x.events.get(key("a")),attendees:[]});
  await catchUpCalendarInvites(x.env,deps(x.gcal),now+9*HOUR);
  assert.equal(x.sent.length,2);
});

test("paid online bookings are matched by their Stripe session",async t=>{
  const x=await setup(t),start="2026-12-29T19:00:00.000Z";
  for(const [n,stripe] of [["e","cs_live_e"],["f","cs_live_other"]]){
    x.sql.prepare("INSERT INTO clients(id,email,name) VALUES(?,?,?)").run(n,n+"@example.test",n);
    x.sql.prepare("INSERT INTO purchases(id,client_id,stripe_session_id,plan,sessions) VALUES(?,?,?,?,1)").run(n,n,"cs_live_"+n,"single");
    x.sql.prepare("INSERT INTO practice_bookings(id,client_id,purchase_id,starts_at,calendar_status) VALUES(?,?,?,?,'confirmed')").run(key(n),n,n,start);
    x.events.set(key(n),{id:key(n),status:"confirmed",etag:'"1"',start:{dateTime:start},extendedProperties:{private:{booking:"paid",stripe}}});
  }
  await catchUpCalendarInvites(x.env,deps(x.gcal),now);
  assert.deepEqual(x.sent,["e@example.test"]);
});

test("a failed invite is retried hourly, and nothing runs until invites are enabled",async t=>{
  const x=await setup(t);x.add("a");
  await catchUpCalendarInvites({...x.env,GOOGLE_BOOKING_INVITES_SINCE:""},deps(x.gcal),now);
  assert.equal(x.sent.length,0);
  x.fail(true);await catchUpCalendarInvites(x.env,deps(x.gcal),now);
  x.fail(false);await catchUpCalendarInvites(x.env,deps(x.gcal),now+5*60000);
  assert.equal(x.sent.length,0,"backs off between attempts");
  await catchUpCalendarInvites(x.env,deps(x.gcal),now+HOUR);
  assert.deepEqual(x.sent,["a@example.test"]);
});
