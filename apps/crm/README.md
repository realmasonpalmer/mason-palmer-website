# Mason Palmer CRM · v1

A standalone Worker and private database, not part of the public site's deployment.
The owner gets a searchable people list, program and activity tags, application
details and review status, plus booked and canceled discovery calls.

## Safe launch

1. Set up the CRM Worker separately, create the D1 database, and apply the migration.
   Copy the sample configuration only after the real database ID is known. Keep
   public Worker and preview URLs disabled.
2. Create two hostnames: one for the private owner workspace and one for public
   intake; set `CRM_HOST` and `INGRESS_HOST`. Configure Cloudflare Access with an
   allow policy for exactly one owner identity on the CRM hostname's /admin/ path and its descendants. Configure
   `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, and `OWNER_EMAIL`. Each private route
   also checks the signed Access token. Use real owner sign-in to verify the
   workspace and test that a signed-out visitor cannot read records.
3. Keep `APPLICATIONS_OPEN=0` until the live site's forms, applicant privacy copy
   and Turnstile widget are approved. Configure `PUBLIC_SITE_ORIGIN` and store
   `TURNSTILE_SECRET` as a Worker secret. The `crm_application` widget action and
   hostname must match. Submit JSON to `/api/applications` on the intake host:
   `requestId` (UUID v4, reuse for retry), `program` (restore/music/business),
   `name`, `email`, `goal` and `challenge`. Never ask for health history in the
   public application. Keep the guide-request flow disabled; it is not an application.
4. Connect read-only Calendar OAuth using the public discovery appointment's dedicated
   calendar and exact event title. Set `GOOGLE_CALENDAR_ID` and
   `GOOGLE_APPOINTMENT_TITLE`. Store `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
   and `GOOGLE_REFRESH_TOKEN` as Worker secrets; no credentials in Git.
   Use the narrow read-only event scope `https://www.googleapis.com/auth/calendar.events.readonly`.
   Verify an authorized booking and cancellation in the owner's account, then
   configure one optional five-minute Worker Cron trigger (`*/5 * * * *`).
   Sync is incremental and uses the guest's normalized email to find the person.
   Events with multiple possible guest emails are skipped rather than guessed.
   If people use different emails to apply and book, those records remain separate.
5. Verify duplicate submit/retry, transfer or cancellation of a booking, signed-out
   access, and mobile UI before enabling real intake. Agree on retention before
   accepting real applications. A review status does not send a message or take payment.

No outbound email, SMS, or payment processing is included. No live credentials,
applicant data, or database IDs are committed. Google scheduling/website embed,
intake activation, and CRM deployment are separate, unconfigured steps.

## Test

`node test/integration.mjs` uses an in-memory database and synthetic providers,
then verifies signed-out behavior, two enrollments for one email, review status,
search/filtering, a calendar booking, reschedule and cancellation.

## Future checkout

Use the application UUID and program as the stable enrollment reference when
creating a hosted checkout, only after acceptance. Store processor references
and payment state beside that application; credit card data stays with the
processor. Verify payment events at the server and deduplicate by event ID before
marking any amount paid. Do not trust browser redirects to mark someone paid.
No checkout or payment endpoints are enabled in v1.
