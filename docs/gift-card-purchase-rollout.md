# Gift-card purchase draft (default off)

Purchases stay off unless PRACTICE_GIFT_PURCHASE is enabled, and redemption requires its own PRACTICE_GIFT_REDEMPTION flag and the gift ledger, live Stripe webhook, and Resend are configured. Do **not** enable it on production yet. Existing bookings and requests use their current behavior behind the off state.

- Gift-only checkout has a single server-priced line item and Stripe collects the buyer email. Booking add-on checkout preserves the appointment and has separate service and gift lines. For installments the gift is due in full once; only the appointment price is used in the later schedule.
- Use the isolated Stripe sandbox and separate practice database to test standalone, mixed upfront and mixed monthly checkouts, payment failure, expired checkout, duplicate webhook, and real digitally styled email delivery using a test mailbox.
- Tested locally: atomic gift redemption, replay-safe issuance and Stripe webhook, full refunds and explicitly allocated partial refunds. Ambiguous mixed refunds and disputes freeze spending. Existing appointment refund controls reject mixed charges rather than refunding the wrong line. Before launch: test actual Stripe and email delivery, add the mixed-refund operator workflow (a controlled line allocation), verify cancellation and gift terms, and apply migrations to isolated staging before production. Do not test with a live charge or real customer data.
- New sales can be turned off without preventing a previously paid session from being fulfilled. The draft ledger does not expire gift value.
