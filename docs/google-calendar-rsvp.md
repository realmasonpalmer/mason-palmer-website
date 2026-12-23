# Native Google Calendar RSVP for new appointments

The existing booking event gets one guest, the confirmed client's booking email.
Resend and Twilio remain independent. Tentative holds, internal blocks and
past appointments aren't invited. Every five minutes a catch-up invites clients of
any upcoming confirmed appointment that was missed, including ones booked before
the cutoff. It retries hourly, up to 12 times, and records finished appointments in
`practice_calendar_invites` so a guest the owner removes isn't invited again.
A client the owner added by hand is recognized rather than invited twice. Calendar reschedules and cancellations
notify the guest on the same event for app-owned, single-guest invitations.

## Enable only after Google authorization and acceptance testing

The ordinary service-account credential cannot add guests on its own. The
integration optionally uses an explicitly authorized Google Workspace organizer
with write access to the booking calendar and delegation restricted to
`https://www.googleapis.com/auth/calendar.events`. Confirm authorization and
write access with an isolated calendar and a controlled test inbox first.
A normal booking must still work if the guest invitation fails.

Configure `GOOGLE_BOOKING_INVITE_ORGANIZER` to the tested organizer address and
`GOOGLE_BOOKING_INVITES_SINCE` to the UTC deployment timestamp. Both settings
are required for new invitations. Don't set a historical date. Test confirmation,
retry without duplicate invite, reschedule and cancellation of the same event.
To stop new invites while preserving updates for existing invited bookings,
clear the cutoff rather than removing the organizer authorization.
