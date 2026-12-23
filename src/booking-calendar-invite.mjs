// RSVP metadata is set on the same Google event, never on a second event.
const emailOf = value => typeof value === "string" && value.length <= 254 &&
  /^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/.test(value) ? value.toLowerCase() : null;

export const approvedBookingGuest = event => event?.extendedProperties?.private?.practiceClientRsvp === "1" &&
  !event.attendeesOmitted && event.attendees?.length === 1 && Boolean(emailOf(event.attendees[0].email));

export async function inviteBookingGuest(env, gcal, id, email, matches, now = Date.now()) {
  if (!env.GOOGLE_BOOKING_INVITE_ORGANIZER || !/^[0-9a-f]{32}$/.test(id || "") || !emailOf(email)) return false;
  try {
    const path = "/" + id;
    const event = await gcal(env, path);
    if (!event || event.status !== "confirmed" || !matches(event) || !(Date.parse(event.start?.dateTime) > now)) return false;
    if (approvedBookingGuest(event)) return emailOf(event.attendees[0].email) === emailOf(email);
    if (event.attendeesOmitted || !event.etag) return false;
    // The owner may have added this same client by hand. Mark that guest as ours so
    // reschedules and cancellations keep working, without inviting them again.
    const byHand = event.attendees?.length === 1 && emailOf(event.attendees[0].email) === emailOf(email);
    if (event.attendees?.length && !byHand) return false;
    const saved = await gcal(env, path+"?sendUpdates="+(byHand ? "none" : "all"), "PATCH", {
      description: "Massage appointment with Mason Palmer.",
      ...(byHand ? {} : { attendees: [{ email: emailOf(email) }] }),
      guestsCanInviteOthers: false,
      guestsCanModify: false,
      guestsCanSeeOtherGuests: false,
      extendedProperties: { private: { ...event.extendedProperties?.private, practiceClientRsvp: "1" } },
    }, { ifMatch: event.etag, asInviteOrganizer: true });
    return approvedBookingGuest(saved) && emailOf(saved.attendees[0].email) === emailOf(email);
  } catch {
    // An RSVP transport failure must never reverse a confirmed appointment.
    console.error("Google Calendar RSVP invitation could not be verified");
    return false;
  }
}
