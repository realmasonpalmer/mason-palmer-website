# Isolated test site

This branch is a snapshot of the public booking/CRM app, with a separate Worker and
database, Stripe test-mode only, and simulated calendar/email/SMS. No production
provider credentials or client records belong here.

The build generates .sandbox. Deploy only the sandbox Worker configuration.
Required worker settings: STRIPE_SECRET_KEY (sk_test or rk_test),
STRIPE_PUBLISHABLE_KEY (pk_test), STRIPE_WEBHOOK_SECRET (test destination),
SANDBOX_STRIPE_PRICE_MAP (live catalog aliases mapped to test prices).
Never enter live keys. Configure owner-only CRM access separately; do not expose
real client records. The Stripe webhook endpoint is /api/stripe/webhook.

Use synthetic client records and Stripe's test cards. Calendar/email/SMS receipts
remain in the sandbox database. Live calls, real email/SMS delivery, and real
Google Calendar delivery are intentionally not part of this test environment.
