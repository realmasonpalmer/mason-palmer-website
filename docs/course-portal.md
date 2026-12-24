# Course portal

`/admin/course`, owner sign-in only. **My view** uploads and builds the course. **Member view** previews
what a member would see: this week, the library and the weekly email. Members cannot sign in, and nothing is
emailed or texted. Shows with `PRACTICE_CONTENT_CURRICULUM: "enabled"`.

## Setup

1. Turn on Cloudflare Stream (paid, by minutes stored and watched). Until then uploads say so and nothing else changes.
2. For videos over 200 MB, add two Worker secrets: `STREAM_API_TOKEN` (Stream edit access) and `CLOUDFLARE_ACCOUNT_ID`.
   The Worker binding only supports uploads up to 200 MB.
3. `ANTHROPIC_API_KEY`, already used by Spin up with AI.

## How an upload is filed

`uploading` → `transcribing` → `filing` → `placed`. The open page moves it along, and the five-minute timer finishes it
if the page is closed. Claude gets the transcript, four frames, the owner's note and the script cards.

- From a filed card: it goes to that card's place, and the card becomes Filmed.
- From the box: Claude picks the place. A guess is placed but flagged to check, and does not mark any card filmed.
- After three failed tries it waits for the owner to choose a place (`sort`).

Videos need signed links to play. Photos are shrunk in the browser and stored in D1 (`practice_course_photos`,
created on first use). Removing something hides it; the file stays in Stream until deleted there.

## Ask Claude

It can search the library, write week text, move uploads, file scripts and create drafts. It has no tool to delete,
publish, send, or read clients. Every change in one answer is logged and undone together. Anything edited since is left alone.

## Make this video next

Rules in `src/course-plan.mjs`, no AI call. Earliest unfinished week first, its lesson before its movement, using
the method the program has least of. Then methods with no video, then up to three movements in each week. The Research priority setting picks which
program comes first. Only uploaded videos count.

## Records

Kinds `course_item`, `course_week` and `course_change` in `practice_job_records`. They are not in `KINDS`, so scheduled
jobs cannot read or write them. Scripts gain an optional `course_role`. No migration.
