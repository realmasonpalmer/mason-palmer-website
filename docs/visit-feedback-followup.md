# Post-visit feedback

- Starting with visits that begin after the rollout cutoff, one message per eligible channel goes out about two hours after the appointment ends. No historical send. The link is /feedback.
- If someone misses their appointment, add `[NO SHOW]` at the start of its title on the practice booking calendar before the two-hour follow-up. Choose not to email guests about the title edit. This skips both channels without canceling or issuing a refund. An explicit private attendance flag of no-show also works.
- To enable the feedback text for a client, open their CRM profile and record their permission with the feedback checkbox, including when and how they agreed. This does not send a text. The stored permission belongs to that exact client and number revision. An earlier reminder-only opt-in or a number that replied STOP will not receive the feedback text.
- Canceled, deleted, stale/moved, and unverified calendar events are skipped. Failed provider sends are marked for review, not automatically repeated.
- To pause the job, set PRACTICE_VISIT_FEEDBACK to disabled in production. The feedback page itself is unaffected.
