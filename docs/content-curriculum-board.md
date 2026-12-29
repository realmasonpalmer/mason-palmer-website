# Content board: programs, weeks and lesson coverage

## Turn it on or off

The new view shows only when the Worker variable `PRACTICE_CONTENT_CURRICULUM`
is exactly `enabled`. `wrangler.jsonc` sets it to `enabled`, so it turns on at the next deploy.

To turn it off right away, change the variable in the Cloudflare dashboard. Also change it in
`wrangler.jsonc`, or the next deploy turns the view back on. The old board returns on the same
records and routes. There is no migration to undo.

The storage changes below (safe merging, paging, job checks) apply with the view off too.

Try it locally with invented records:
`node tests/fixtures/serve-content-board.mjs`
(old board on port 18791, new board on 18792). Add `demo` for a part-built, made-up course.

The menu follows the work: Research, Scripts, Film, Course, Clients. Job settings, Job log, Results and Brief are under More.
Their pages, addresses and records are unchanged, so scheduled jobs are not affected.

## Contract for scheduled jobs (`segment=records`)

Rules live in `src/content-curriculum.mjs`. Existing calls keep working unchanged.

**Reading**
- `total` is now the true count, and `offset` and `key` reach every row. Lists still return at most 500.
- Each response has `next_cursor`. Send it back as `cursor=` until it is null. This stays
  stable while new records arrive; `offset` can shift.
- Each item has `record_revision`. It is never stored if sent back.

**Writing**
- Upserts merge at commit time. Send only the fields you mean to change.
- Optional per item: `if_revision`. Pass the `record_revision` you read to save only if nothing
  changed, or `"new"` to save only if the key does not exist. Any mismatch returns 409 with
  `conflicts` (keys). Other items in the call are still saved, and `saved` counts them.
- An upsert without `if_revision` can still overwrite a status or text, as before. **Jobs that set
  `status` or rewrite script text should always send `if_revision`.**
- `skipped` lists fields that were not saved, by key. Treat it as a report, not an error.

**Curriculum fields**
- `curriculum_version`, `program_id`, `pillar`, `sub_pillar`, `lesson_id`, `week_number`, `slot_id`,
  `asset_role`, `classification_state`, `classification_reason`, `mapping_locked`.
- The server fills in what the values imply (pillar, lesson, slot, version). Contradictions return
  400 `Invalid curriculum fields` with `reasons`, and nothing in that call is saved.
- Send all placement fields together. A new placement replaces the old one as a unit.
- `mapping_locked: true` records keep all their curriculum fields. Other fields still save.
- `client_asset_url`, `client_asset_reviewed` and `film_pinned` are owner-only. Jobs cannot set them.

**Controls** (`kind=config`, field `value`)

| Key | Values | If missing |
| --- | --- | --- |
| `curriculum_mode` | `off`, `shadow`, `live` | `live`: curriculum fields are saved |
| `curriculum_backfill` | `off`, `on` | Older unclassified records are not tagged |
| `curriculum_focus` | `balanced`, `neck_shoulders`, `lower_back` | `balanced` |
| `curriculum_week_n`, `curriculum_week_b` | `1` to `12` | `1` |

The server enforces mode and backfill. "Backfill" means adding curriculum fields to a record that
exists without them, however new it is, so a job should send them when it first creates the record.
Focus and weeks are for the jobs to read.

## Classifying research on every push

Send the classification in the same upsert that creates a `video` or `hook`. Adding it to an unlabeled
record later is refused unless backfill is on.

1. Judge by what the item shows: visual opening, on-screen text, spoken words, notes, then the title.
   Never by the search term, and never by one keyword.
2. `program_id`: `neck_shoulders` for neck, shoulders and upper back. `lower_back` for lower back, sciatica,
   pelvis and related hip topics. For a mix, use the main focus.
3. `pillar` (Sub-pillar on screen) and `sub_pillar` (Method on screen):
   - `listen`, awareness and understanding: `somatic_awareness`, `body_scan`, `breathwork`, `self_assessment`, `anatomy`
   - `lengthen`, stretch, mobility and release: `self_massage`, `guided_stretching`, `qigong`, `mobility`, `yoga`
   - `strengthen`, activation, stability and strength: `stability`, `muscle_activation`, `functional_strength`
4. Also send `curriculum_version: 1`, `asset_role` (`source` for a video, `hook` for a hook),
   `classification_state: "proposed"` and a one-line `classification_reason`.
5. If the evidence is thin or no method fits, send only what is certain with `classification_state: "review"`.
   A therapist massaging someone is not `self_massage`.
6. Never send `week_number`, `lesson_id` or `slot_id` unless a week was given. Keep creator, source and stage as they are.
7. Read each new key back. `program_id`, `pillar` and `sub_pillar` must match what was sent, and the reply
   must have no `skipped` entry for that key. Report any that do not.

| Item | Program | Sub-pillar | Method |
| --- | --- | --- | --- |
| Lower-back wall arch check | `lower_back` | `listen` | `self_assessment` |
| Neck muscle explanation | `neck_shoulders` | `listen` | `anatomy` |
| Hip mobility reps | `lower_back` | `lengthen` | `mobility` |
| Reverse hyperextensions | `lower_back` | `strengthen` | `functional_strength` |

Save a video's name as `title` or `video_title`; the board reads either. With no name it shows the
on-screen or spoken opening, then "Untitled video by" the creator. The ID is under More and is never the name.

## What counts

On screen the order is Program, Sub-pillar (Listen, Lengthen, Strengthen), Method. The saved fields are still
`program_id`, `pillar` and `sub_pillar`, so jobs need no change.

A slot fills from any script with `classification_state: confirmed`, whatever its `asset_role`,
and that `slot_id`. Sources and proposals are counted separately. Client-ready also needs a
video link the owner ticked as reviewed. Nothing here gives a client access to anything.

The Neck and Shoulder chips search a card's own words, because the contract has no body-area field.
A card that mentions both appears under both.

A hook links to its video through `source_video_id` or `video_id`.

## Spin up with AI

The box at the bottom of every card remakes the original reel beat for beat, with the owner's idea as the subject, and saves it as a new `DRAFT` script with a `SPIN-` key. The source card is never changed.

- Needs an `ANTHROPIC_API_KEY` secret on the Worker. Without it the button says so and nothing else changes.
- The full spoken transcript is required. A saved paraphrase or a one-line hook is not enough. If the saved text is only a summary, the site tries to read the YouTube captions. If that fails, it stops and asks for the transcript to be pasted. It does not write a generic script.
- The transcript is split into beats first. Claude fills each beat in order, keeping the original line count, rhythm and turns. Mason's idea is the subject and is not rewritten into a different point.
- The new card stores the transcript that was used. Existing saved scripts are left as they are.
- One fill request per click, plus one retry if the beat check fails. A retry after a dropped connection returns the card already made.
- Scheduled jobs are not involved. They see the result as an ordinary draft script.

## Make a card from an idea

The box at the top of Film and Scripts takes a spoken or typed idea and returns one finished `DRAFT` script (`src/content-match.mjs`).

- Matching: up to 120 saved originals go to Claude, `READY TO FILM` first, then unrejected hooks and videos. Only items with a saved original hook or script count.
- Claude picks by video format first, then hook, then body area, and names the program and method. It then fills that original's beats with the idea.
- Filing is saved as `proposed` with no week. The owner confirms it in the card. An unclear idea stays Unassigned.
- `match_note` says why it matched and where it went. `spin_idea` keeps the idea. The original is linked and never changed.
- Two Claude requests per card. A retry with the same words returns the card already made.
- The Talk button shows only where the browser supports speech input. The phone keyboard's mic always works.
