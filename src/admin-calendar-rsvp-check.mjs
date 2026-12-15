import {safeAdminPost,signAdminForm,verifyAdminForm} from "./admin-action-forms.mjs";
import {inviteBookingGuest} from "./booking-calendar-invite.mjs";

export async function adminCalendarRsvpCheck(req,env,{gcal,render,origin}){
  const path="/admin/calendar/rsvp-check",action="calendar-rsvp-check";
  const email=env.GOOGLE_BOOKING_INVITE_TEST_TO;
  if(!env.GOOGLE_BOOKING_INVITE_ORGANIZER||typeof email!=="string"||
     !/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(email)||email.length>254)
    return render("<h1>Calendar invite check unavailable</h1>",404);
  if(req.method==="GET"){
    const id=crypto.randomUUID().replaceAll("-","");
    const proof=await signAdminForm(req,{action,id});
    return render("<h1>Google Calendar RSVP test</h1><p>Send a test invitation only to the configured owner inbox. No client booking is created.</p>"+
      `<form method="post" action="${path}"><input type="hidden" name="proof" value="${proof}"><button>Send Google Calendar test invite</button></form>`,200);
  }
  if(!safeAdminPost(req,origin))return render("<h1>Not allowed</h1>",403);
  const raw=await req.text();
  if(raw.length>4096)return render("<h1>Invalid test request</h1>",400);
  const f=new URLSearchParams(raw);
  const form=await verifyAdminForm(req,f.get("proof"),action);
  if(!/^[0-9a-f]{32}$/.test(form?.id||""))return render("<h1>Invalid test request</h1>",400);
  const id=form.id,when=Date.now()+90*86400000;
  let saved,accepted=false,why="";
  const reason=e=>{if(/^(?:google_auth|calendar_write)_\d{3}$/.test(e?.message||""))why=e.message;};
  try{
    saved=await gcal(env,"","POST",{id,summary:"TEST ONLY · Mason Palmer Calendar RSVP",status:"confirmed",
      visibility:"private",transparency:"transparent",
      start:{dateTime:new Date(when).toISOString()},end:{dateTime:new Date(when+60000).toISOString()},
      extendedProperties:{private:{practiceRsvpProbe:id}}});
    if(saved?.id===id)accepted=await inviteBookingGuest(env,async(...args)=>{try{return await gcal(...args);}catch(e){reason(e);throw e;}},id,email,event=>
      event.id===id&&event.transparency==="transparent"&&event.extendedProperties?.private?.practiceRsvpProbe===id);
  }catch(e){reason(e);}
  finally{
    if(saved?.id===id&&!accepted)await gcal(env,"/"+id+"?sendUpdates=none","DELETE").catch(()=>{});
  }
  return render(accepted?"<h1>Google accepted the test invite</h1><p>The test is marked free and does not hold bookable time.</p>":
    '<h1>Google did not confirm the test invite</h1><p>'+(why||'No Calendar acceptance received.')+'</p><p><a href="'+path+'">Back to the test</a></p>',accepted?200:503);
}
