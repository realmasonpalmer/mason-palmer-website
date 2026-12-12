# Instagram source lists and run logs

Use the existing scheduled-jobs bearer authorization on `POST /api/leads`.
Sources and run logs are job records, not Instagram lead imports.

| What to save | Segment | Kind |
| --- | --- | --- |
| Source list | `records` | `ig_source` |
| Run log | `records` | `run` |

Prefer a JSON body with both selectors:

```json
{"segment":"records","kind":"ig_source","action":"upsert","items":[{"key":"example-handle","handle":"example-handle","city":"Portland"}]}
```

```json
{"segment":"records","kind":"run","action":"upsert","items":[{"key":"instagram-portland-2026-12-12T16:00:00Z","job_name":"Instagram Portland leads","status":"COMPLETE","records_processed":0}]}
```

Equivalent: put `segment=records&kind=ig_source` or `segment=records&kind=run`
on the URL, and send only `action` and `items` in the JSON body. If provided
in both places, selectors must match. Send `Content-Type: application/json`.

Use one item per source, a stable source key (e.g. normalized handle), and
a unique key per run that stays the same across retries of that run. Upserts
merge fields under the same kind and key. Send 1–25 items per request and use
lowercase field names with underscores and scalar field values. Confirm
the `saved` count, then read back by key with
`GET /api/leads?segment=records&kind=<kind>&key=<key>`. Run logs also appear
in Content → Job log. Keep genuine lead writes on the separate Instagram
lead route. A successful log write is not a count of leads saved.
