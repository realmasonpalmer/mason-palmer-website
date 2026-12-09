# Gift-card purchase draft (default off)

Purchases stay off unless PRACTICE_GIFT_PURCHASE is enabled and the gift ledger, live Stripe webhook, and Resend are configured. Do **not** enable it on production yet. Existing bookings and requests use their current behavior behind the off state.

- Gift-only checkout has a single server-priced line item and Stripe collects the buyer email. Booking add-on checkout preserves the appointment and has separate service and gift lines. For installments the gift is due in full once; only the appointment price is used in the later schedule.
- Use the isolated Stripe sandbox and separate practice database to test standalone, mixed upfront and mixed monthly checkouts, payment failure, expired checkout, duplicate webhook, and real digitally styled email delivery using a test mailbox.
- Before launch: handle part and full refunds and disputes at the gift allocation level, ensure the owner can validate/check and redeem the code without exposing purchaser details, and verify gift terms and redemption. Do not use a real customer, charge a live card for testing, or deploy the schema to production before testing the complete flow.
- New sales can be turned off without preventing a previously paid session from being fulfilled. The draft ledger does not expire gift value.
