# Revenue actions
The lead Kanban dashboard shows one practice-wide count and a target of 100 per Pacific day. Log work done outside the CRM from the dashboard, but do not log work again if a sent message, an outreach completion, or a stage move already credited it.
 
For the lead API, set each lead's `stage` to `contacted` on a new B2B, B2C, or Facebook import only after actual outreach. For an existing lead, use a move to `contacted` (ideally with `from` set to its prior stage). Instagram's existing update to `dmed` or `followed_up` is the equivalent. Do not set these stages on a draft or discovery. Duplicate imports and repeated writes to the same stage do not add another action. No contact action is sent by these endpoints.
