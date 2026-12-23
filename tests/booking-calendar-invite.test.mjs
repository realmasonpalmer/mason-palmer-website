import test from "node:test";
import assert from "node:assert/strict";
import {approvedBookingGuest,inviteBookingGuest} from "../src/booking-calendar-invite.mjs";

const env={GOOGLE_BOOKING_INVITE_ORGANIZER:"organizer@example.test"};
const id="d".repeat(32);
const base=()=>({id,status:"confirmed",etag:'"1"',summary:"Massage",description:"Internal phone",
  start:{dateTime:"2030-01-01T17:00:00.000Z"},extendedProperties:{private:{booking:"paid",stripe:"session"}}});
const matches=e=>e.id===id&&e.extendedProperties.private.stripe==="session";
test("confirmed booking adds its guest once, sends Google notifications and excludes internal notes",async()=>{
  let event=base(), writes=0;
  const gcal=async(_env,path,method,body,opts)=>{
    if(!method)return event;
    assert.equal(path,"/"+id+"?sendUpdates=all");
    assert.equal(method,"PATCH");
    assert.deepEqual(opts,{ifMatch:'"1"',asInviteOrganizer:true});
    assert.deepEqual(body.attendees,[{email:"client@example.test"}]);
    assert.equal(body.guestsCanInviteOthers,false);
    assert.ok(!body.description.includes("Internal phone"));
    assert.equal(body.extendedProperties.private.stripe,"session");
    writes++;
    return event={...event,...body};
  };
  assert.equal(await inviteBookingGuest(env,gcal,id,"Client@example.test",matches,0),true);
  assert.equal(await inviteBookingGuest(env,gcal,id,"client@example.test",matches,0),true);
  assert.equal(await inviteBookingGuest(env,gcal,id,"other@example.test",matches,0),false);
  assert.equal(writes,1);
});
test("no invite for hold, prior guest, unverified identity, or past appointment",async()=>{
  for(const [event,check,now] of [
    [{...base(),status:"tentative"},matches,0],
    [{...base(),attendees:[{email:"existing@example.test"}]},matches,0],
    [base(),()=>false,0],
    [base(),matches,Date.parse("2031-01-01")],
  ]){
     let writes=0;
     const gcal=async(_env,_path,method)=>{if(method)writes++;return event;};
     assert.equal(await inviteBookingGuest(env,gcal,id,"client@example.test",check,now),false);
     assert.equal(writes,0);
  }
});
test("a client the owner added by hand is recognized without a second invitation",async()=>{
  let event={...base(),attendees:[{email:"Client@example.test",responseStatus:"accepted"}]}, writes=0;
  const gcal=async(_env,path,method,body)=>{
    if(!method)return event;
    assert.equal(path,"/"+id+"?sendUpdates=none");
    assert.equal(body.attendees,undefined,"the client's reply is kept");
    writes++;
    return event={...event,...body};
  };
  assert.equal(await inviteBookingGuest(env,gcal,id,"client@example.test",matches,0),true);
  assert.equal(event.attendees[0].responseStatus,"accepted");
  assert.equal(approvedBookingGuest(event),true);
  assert.equal(await inviteBookingGuest(env,gcal,id,"client@example.test",matches,0),true);
  assert.equal(writes,1);
});
