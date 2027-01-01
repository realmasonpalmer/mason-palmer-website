# Practice Admin communications

All contact panels and write actions require the existing Cloudflare Access
owner identity. Opening a contact or reviewing a message never calls or sends.
There is no dial-by-arbitrary-number field. Call status and duration come from
Twilio, not from the browser; calls are not recorded. Activity stores the exact
outbound message, without claiming that a provider acceptance is delivery.
Communications performed outside Practice Admin are not imported.

## Missed calls, voicemail, and text-back

Inbound calls still ring Practice Admin first. Unanswered calls go to voicemail.
The portal waits until the call and any voicemail have finished, then classifies
the caller. Real missed calls stay flagged in the bell until someone marks them
handled. Likely spam is logged in call history with the reason, and is not
texted or flagged as needs-action.

When a real caller is missed, the business number sends one text-back, at most
once per number per 24 hours, and never to an opted-out number. The default
message is stored as `DEFAULT_MISSED_CALL_TEXTBACK` and can be edited on
`/admin/communications/incoming`. Calls between 9pm and 8am Pacific wait until
8am. Past missed calls are flagged and transcribed, but they are not texted.

Voicemail transcription uses Twilio `<Record transcribe="true">`. Existing
recordings are fetched from Twilio's stored transcriptions, or submitted to
Batch Transcription when a configuration is available. Transcripts are saved on
`practice_inbound_calls.transcript`.

Owner JSON: `GET /admin/api/missed-calls` with the existing Cloudflare Access
admin session. D1 columns of note: `handled_at`, `transcript`, `spam_label`,
`spam_reason`, `textback_status`, `textback_reason`.

## Production setup

1. The enabled feature initializes its two new tables on the first owner-only
   contact-panel visit, if they are absent. The same schema is available as
   `migrations/0030_contact_activity.sql` for explicit deployment. Email uses
   the existing Resend configuration. Calls and texts remain independently off.
2. In Twilio Console, create a dedicated TwiML App. Set its **Voice Request URL**
   to `https://masonpalmer.co/api/twilio/voice` and its method to **POST**.
   Leave the SMS Request URL on this app blank. Do not change the phone number's
   current inbound voice routing. Restrict outbound Voice geographic permissions
   to the US before testing.
3. Add these bindings to the **production** Cloudflare Worker. Use **Secret**
   for the key secret and Auth Token; never put their values in Git or chat.
   - `TWILIO_ACCOUNT_SID`: Account SID (`AC…`)
   - `TWILIO_API_KEY_SID`: Standard API Key SID (`SK…`)
   - `TWILIO_API_KEY_SECRET`: secret for that key
   - `TWILIO_AUTH_TOKEN`: account Auth Token, required to validate callbacks
   - `TWILIO_VOICE_APP_SID`: SID of the TwiML App (`AP…`)
   - `TWILIO_FROM_NUMBER`: the intended caller-ID number in E.164
   - `PRACTICE_TWILIO_VOICE=enabled` after all of the above.
4. Texting is separate. Once carrier registration for one-to-one texting is
   approved, add the business number to the approved Messaging Service.
   Enable Advanced Opt-Out and set an inbound webhook with **POST** to
   `https://masonpalmer.co/api/twilio/inbound-sms`, so signed STOP events are
   honored locally in addition to provider enforcement. If there is an existing
   inbound integration, preserve its routing and coordinate delivery of STOP
   events before enabling. Set `TWILIO_MESSAGING_SERVICE_SID` (`MG…`) and
   `PRACTICE_TWILIO_SMS=enabled`. Only record actual, documented consent in
   Practice Admin. Appointment-only SMS permission is not reused. Do not send
   texts containing treatment details.
5. Use exclusively an authorized test contact, not a real lead or client.
   Confirm browser mic permission, ringing, mute/unmute, hangup, provider
   callback and duration; test the messaging review and the complete Activity
   readback. No automated live tests send calls, email, or texts.

Use the two provider flags to disable independently; set
`PRACTICE_COMMUNICATIONS=disabled` to disable the feature as a whole.
