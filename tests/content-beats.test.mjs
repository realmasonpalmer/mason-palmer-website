import test from "node:test";
import assert from "node:assert/strict";
import {checkBeats,ideaKept,splitBeats} from "../src/content-beats.mjs";
import {isSummary,isUsableTranscript,resolveTranscript} from "../src/content-transcript.mjs";
import {spinPrompt,SYSTEM} from "../src/content-spin.mjs";

// Sample data only. Not a saved production transcript.
const SAMPLE_A=`If your back hurts, blame the day we stood up.
Your spine was built for walking on all fours.
Stand it up, and the lower back bends into a curve.
That curve stacks your head over your hips.
Here's the twist: the load piles onto the bottom discs.
Stand up and stretch your back.`;
const SAMPLE_B=`Here are three somatic exercises for a nervous system reset.
First, tilt your head and look the other way with your eyes.
Wait for a swallow, a sigh, or a yawn.
Then rub gently across your chest and belly.
Last, hug yourself with your hands under your arms.
Stay as long as it feels good.`;

test("sample transcripts split into stable beats in order",()=>{
 const a=splitBeats(SAMPLE_A),b=splitBeats(SAMPLE_B);
 assert.equal(a.length,6);assert.equal(b.length,6);
 assert.equal(a[0].text,"If your back hurts, blame the day we stood up.");
 assert.equal(a.at(-1).text,"Stand up and stretch your back.");
 assert.deepEqual(a.map(x=>x.n),[1,2,3,4,5,6]);
 const stamped=splitBeats("0:00 If your back hurts, blame gravity.\n0:08 Your head is heavy.\n0:16 Stand up and move.");
 assert.deepEqual(stamped.map(x=>x.text),["If your back hurts, blame gravity.","Your head is heavy.","Stand up and move."]);
});

test("a remake must keep beat count, order, length and Mason's idea",()=>{
 const beats=splitBeats(SAMPLE_A);
 const idea="If your back hurts, blame gravity. Your head is as heavy as a bowling ball. Stand up and move your back.";
 const good=beats.map((b,i)=>["If your back hurts, blame gravity.","Your head is as heavy as a bowling ball.","Tip forward, and the load shifts.","That weight stacks over your hips.","Here's the twist: pressure piles onto the bottom discs.","Stand up and move your back."][i]).join("\n");
 assert.equal(checkBeats({script:good,beats,idea,transcript:SAMPLE_A}).ok,true);
 assert.equal(checkBeats({script:good.split("\n").slice(0,4).join("\n"),beats,idea,transcript:SAMPLE_A}).ok,false);
 assert.equal(ideaKept(idea,good),true);
 assert.equal(ideaKept(idea,"Try a gentle stretch and drink water."),false);
 assert.equal(checkBeats({script:good+"\nA study of 200 people agrees.",beats,idea,transcript:SAMPLE_A}).ok,false);
});

test("summaries and partial captions are not treated as a full transcript",()=>{
 assert.equal(isSummary("Beat breakdown (paraphrased, not word for word; full transcript is at the source URL):\n0:00 promises three exercises."),true);
 assert.equal(isUsableTranscript("Beat breakdown (word for word): [beats are paraphrased; only the opening line is verbatim; full transcript at source_url]"),false);
 assert.equal(isUsableTranscript('"Anterior pelvic tilt strains..." (YouTube auto-caption at ~1.5s, partial)'),false);
 assert.equal(isUsableTranscript(SAMPLE_A),true);
});

test("a missing transcript is reported, and YouTube captions can fill a summary",async()=>{
 const missing=await resolveTranscript({rows:[{original_script:"Beat breakdown (paraphrased, not word for word): 0:00 hook."}],urls:[]});
 assert.equal(missing.missing,true);assert.match(missing.message,/full original script isn’t available/);
 const fetcher=async url=>{
  if(String(url).includes("youtubei/v1/player"))return Response.json({captions:{playerCaptionsTracklistRenderer:{captionTracks:[{languageCode:"en",baseUrl:"https://www.youtube.com/api/timedtext?v=aqz-KE-bpKQ"}]}}});
  if(String(url).includes("timedtext"))return Response.json({events:[{segs:[{utf8:SAMPLE_B}]}]});
  throw Error("unexpected "+url);
 };
 const filled=await resolveTranscript({rows:[{original_script:"Beat breakdown (paraphrased, not word for word): 0:00 hook."}],urls:["https://www.youtube.com/shorts/aqz-KE-bpKQ"],fetcher});
 assert.equal(filled.from,"youtube");assert.equal(isUsableTranscript(filled.text),true);
});

test("the fill prompt keeps the sample beats and Mason's idea unchanged",()=>{
 const beats=splitBeats(SAMPLE_B),idea="Sample idea: three quiet checks while leaning on a kitchen counter.";
 const prompt=spinPrompt({original:[["Spoken line","Here are three"]],idea,transcript:SAMPLE_B,beats,matched:true});
 assert.match(SYSTEM,/exactly one spoken line for each numbered beat/);
 assert.match(SYSTEM,/Do not reinterpret, soften, embellish or replace/);
 assert.match(prompt,/<beats>/);assert.match(prompt,/1\. \(\d+ words\) Here are three somatic exercises/);
 assert.match(prompt,/Sample idea: three quiet checks while leaning on a kitchen counter/);
 assert.match(prompt,/exactly 6 spoken lines/);
});
