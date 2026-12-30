# Course portal

`/admin/course`, owner sign-in only. **My view** builds and publishes the program. **Client view** opens the client's full
page with a made-up client and an ADMIN PREVIEW bar; its buttons only change the address, nothing is saved. **Clients** says who can sign in. Clients use `/portal/`. Shows with `PRACTICE_CONTENT_CURRICULUM: "enabled"`.

## Setup

1. YouTube links and written guides need no setup. To upload video files, turn on Cloudflare Stream (paid, by minutes
   stored and watched).
2. For videos over 200 MB, add two Worker secrets: `STREAM_API_TOKEN` (Stream edit access) and `CLOUDFLARE_ACCOUNT_ID`.
   The Worker binding only supports uploads up to 200 MB.
3. `ANTHROPIC_API_KEY`, already used by Spin up with AI. `RESEND_API_KEY`, already used for booking emails, sends sign-in links.

## How an upload is filed

`uploading` → `transcribing` → `filing` → `placed`. The open page moves it along, and the five-minute timer finishes it
if the page is closed. Claude gets the transcript, four frames, the owner's note and the script cards.

- From a filed card: it goes to that card's place, and the card becomes Filmed.
- From a link pasted in a lesson or on the next-video card: it stays in that program, lesson and type, with or without
  Claude. If the method is unknown it is flagged to check.
- From the box: Claude picks the place. A guess is placed but flagged to check, and does not mark any card filmed.
- After three failed tries it waits for the owner to choose a place (`sort`).

Videos need signed links to play. Photos are shrunk in the browser and stored in D1 (`practice_course_photos`,
created on first use). Removing something hides it; the file stays in Stream until deleted there.

YouTube links are checked with YouTube, then filed from the title, note and thumbnail, because there is no transcript.
Unlisted means anyone with the link can watch: the portal hides the link, but cannot stop it being shared.

## Publishing

Everything starts as a draft. **Approve and publish** is the one review: it reads back the daily practice, then copies the lesson and its items to `live` on each record, and clients only
ever see that copy. Later edits show "Changes not published" until it is pressed again. A guess is never published.
**Hide lesson** takes it away. Earlier published copies are kept in `practice_portal_log`. **Earlier versions** in each lesson
puts one back. Drafts are not touched, and anything since removed or moved to another lesson is left out. Versions exist
only from the first publish made after this was added.

## Clients

Added by hand after someone opts in. Adding someone emails nothing. The owner sends the link, or the client asks for one
at `/portal/`. Rules are in `src/portal-rules.mjs`:

- Each client has a start date, a time zone and 12 stored lesson dates. The 12 lessons are spread over a 24-week program and
  open in weeks 1, 2, 3, 4, 5, 7, 9, 11, 13, 15, 17 and 21 (`RELEASE`) unless changed. Lessons open at
  midnight in the client's time zone. Changing a lesson's default week affects only clients added later.
- A lesson number is still stored as `week_number` (1 to 12, ids N01 to B12). It is a place in the course, not a calendar week.
- Trial opens lessons 1 to 4 and ends after day 28. Nothing continues by itself. Continuing opens all 12. Paused hides everything.
- A client sees only their own program, on every screen and every file route.
  Everything in a lesson opens on the day that lesson opens, the same for everyone in the program. The owner picks that in
  the lesson itself ("Day one", "Week 2" and so on). Lessons open in order, and several can share a day.
- Progress is what the client marks. Watching is not tracked.

Links work once, for 20 minutes, or 3 days when the owner sends them. Sessions last 30 days. Only hashes are stored.
Changing an email signs that client out. 
**Pause** hides everything and keeps progress. **Resume** can keep the dates, or move the lessons not yet reached and the end
date by the days away. **Remove** signs the client out everywhere, ends their links and keeps their progress. **Restore**
brings them back at the stage they were in; they need a new link. Nothing is erased, so a deletion policy is still needed.

Not a clinical record: do not put health details in it.

## Daily plan, check-in and follow-up

Rules in `src/portal-coach.mjs`. The trial is the first four weeks of the full program, not its own course.

- **Daily plan**: the movements put in the current lesson, the same for everyone, with no approval per client. Nothing is added from
  earlier lessons, so a lesson with no movements has no daily practice. They stay until the next lesson
  opens. Mason can set someone's own plan instead, but never has to (up to 12 movements, an amount, once or twice a
  day, and a note). Clients check off each one. Only movements open to them can be in it.
- **Check-in**: opens Sunday at midnight, client time, and stays open all week. Four taps, no typing, so clients aren't asked to
  write health details here. The first answer stands. More than that goes to Mason by email.
- **Needs you** on the Clients page: a check-in to review, one not answered by Monday, 2 full days without practice, a reassessment
  every 4 weeks (final at week 24), a trial ending within a week, a new lesson since their own plan was set, or no visit found in 14 days.
  Ticking one hides it; missed practice, visits and check-ins come back the next week if they are still true.
- **Concerns**: "Worse", "Something didn't feel good" and "Yes, please" are marked urgent and stay listed for four weeks until ticked,
  even after a newer check-in. While "Worse" or "didn't feel good" is open, the missed-days hello is not sent.
- **Pause a movement**: takes it out of one client's practice, in every lesson, until unticked. Mason does this; nothing pauses by itself.
- **Suggestion**: a fixed rule from the answers (keep, ease off, add more). Mason makes every change. No AI reads client data.
- **Follow-up emails** (`src/portal-nudge.mjs`): off until turned on in Portal settings. The five-minute timer sends the check-in on
  Sunday, a reminder on Tuesday, and one hello a week after 2 missed days, 9 to 5 client time, one a day at most. A second switch
  sends Mason a count on weekday mornings. A failed email is recorded and not retried. One client can be left out in their plan.

Program weeks count from the start date. Days given back with "Resume and add days" are kept in `practice_portal_away` and don't count.

## Built, but not switched on

- **New lesson email** (`src/portal-mail.mjs`): plans one email on the day a published lesson opens. The Clients page lists the next 7 days and can practice today's; practice
  delivers nothing. No timer calls it. A message is claimed before delivery, so a failure is recorded, never sent twice.
- **Payment** (`practice_portal_payments`): a paid or not paid note per client. No checkout, no provider, no charge. A repeated
  event with the same id counts once. It never changes access.
- **Appointment time** (`src/portal-visits.mjs`): off by default. Reads the next confirmed visit by the client's email. Read only.

## Ask Claude

It can search the library, write lesson text, move uploads, file scripts and create drafts. It has no tool to delete,
publish, send, or read clients. Every change in one answer is logged and undone together. Anything edited since is left alone.

## Make this video next

Rules in `src/course-plan.mjs`, no AI call. Earliest unfinished lesson first, its lesson before its movement, using
the method the program has least of. Then methods with no video. One movement per lesson is enough. The Research priority setting picks which
program comes first. Only uploaded videos count.

## Records

Kinds `course_item`, `course_week` and `course_change` in `practice_job_records`. They are not in `KINDS`, so scheduled
jobs cannot read or write them. Client data is in its own tables, `practice_portal_*`, which jobs and Claude cannot reach.
Attachments (PDF, PNG, JPEG, up to 10 MB) are in `practice_course_files`. All are created on first use. Scripts gain an optional `course_role`. No migration.
