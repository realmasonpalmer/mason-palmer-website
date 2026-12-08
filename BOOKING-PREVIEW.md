# Single-session booking preview

This branch is for Cloudflare Workers Preview only; do not merge it into main. It uses an isolated Durable Object namespace and never accepts live Stripe keys. Admin is disabled on this preview.

Set the following for this preview only, never Previews Base or Production. The Stripe and Google credentials are encrypted secrets, not repository variables.

| Setting | Type | Value |
| --- | --- | --- |
| GOOGLE_CALENDAR_ID | Text | Dedicated sandbox secondary calendar ID, not the practice calendar |
| GOOGLE_SERVICE_ACCOUNT_JSON | Secret | Credential for the service account with write access to this sandbox calendar and authorized confirmation sending |
| STRIPE_SECRET_KEY | Secret | New Stripe sandbox API secret or restricted key |
| STRIPE_WEBHOOK_SECRET | Secret | Sandbox signing secret for this Preview host plus /api/stripe/webhook |
| STRIPE_SANDBOX_SINGLE_PRICE_ID | Text | Active one-time USD 250.00 price in the same Stripe sandbox |
| SANDBOX_TEST_EMAIL | Text | Owner-controlled test recipient |

Set Stripe sandbox endpoint events to checkout.session.completed, checkout.session.expired and checkout.session.async_payment_succeeded. Configure the text variables in this branch's previews.vars (or in the branch-specific settings and reconcile them with this source before rebuilding). Never publish credentials. The booking page stays unavailable until the test resources are configured. Test one sandbox payment and verify the matching webhook, calendar event, and two inbox notices before calling the flow ready. No production changes or live transaction are part of this preview.
