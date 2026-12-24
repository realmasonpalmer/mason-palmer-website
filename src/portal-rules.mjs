// When a client can see what. Pure rules: no storage, no page code, nothing sent to anyone.
// Dates are plain days (YYYY-MM-DD) in the client's own time zone, so a week opens at their midnight.
export const HOME_ZONE="America/Los_Angeles";
export const ZONES=Object.freeze({"America/Los_Angeles":"Pacific","America/Denver":"Mountain","America/Phoenix":"Arizona","America/Chicago":"Central","America/New_York":"Eastern","America/Anchorage":"Alaska","Pacific/Honolulu":"Hawaii"});
export const STAGES=Object.freeze({trial:"Trial",continuing:"Continuing",paused:"Paused"});
// Removed people keep their row and progress, so they can be restored. They can't sign in.
export const REMOVED="removed";
export const TRIAL_WEEKS=4,PROGRAM_WEEKS=24,TRIAL_LESSONS=4,LESSONS=12,PRACTICE_GOAL=3;
// Twelve lessons across 24 weeks: one a week in the trial, then further apart so practice takes over.
// A lesson's number is its place in the course (stored as week_number). The week it opens is set here,
// and the owner can move it for each program.
export const RELEASE=Object.freeze([1,2,3,4,5,7,9,11,13,15,17,21]);
export const FOCUS=Object.freeze(["Listen","Lengthen","Lengthen","Strengthen","Build capacity","Independence and maintenance"]);
const DAY=/^\d{4}-\d{2}-\d{2}$/;
export const isDay=x=>typeof x==="string"&&DAY.test(x)&&!Number.isNaN(Date.parse(x+"T00:00:00Z"))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
export const addDays=(day,n)=>new Date(Date.parse(day+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
export function localDay(ms,zone=HOME_ZONE){
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(ms).map(x=>[x.type,x.value]));
 return `${p.year}-${p.month}-${p.day}`;
}
export const niceDay=(day,short)=>new Intl.DateTimeFormat("en-US",{timeZone:"UTC",...(short?{month:"short"}:{weekday:"long",month:"long"}),day:"numeric"}).format(Date.parse(day+"T00:00:00Z"));
export const usualDay=lesson=>(RELEASE[lesson-1]-1)*7+1;
// The first program week in which something opening on this day is there from the start.
export const weekOfDay=day=>Math.ceil((day-1)/7)+1;
// The twelve opening days for someone starting on a day. opens: Map(week -> day number, 1 = the first day).
export const scheduleFrom=(start,opens=new Map())=>Array.from({length:LESSONS},(_,i)=>addDays(start,(opens.get(i+1)||usualDay(i+1))-1));
export const trialEnd=start=>addDays(start,TRIAL_WEEKS*7-1);

// Which week of the program someone is in. Days given back after a pause don't count.
export const programWeek=(client,today)=>Math.floor(((Date.parse(today)-Date.parse(client.starts_on))/86400000-(client.days_away||0))/7)+1;

// client: {stage,starts_on,ends_on,dates,time_zone}
// state: open, soon (not started), ended, paused. Only "open" shows any course content.
export function accessFor(client,now){
 const today=localDay(now,client.time_zone),lessons=client.stage==="trial"?TRIAL_LESSONS:LESSONS,programWeeks=client.stage==="trial"?TRIAL_WEEKS:PROGRAM_WEEKS;
 const state=!["trial","continuing"].includes(client.stage)?"paused":today<client.starts_on?"soon":client.ends_on&&today>client.ends_on?"ended":"open";
 const isOpen=w=>state==="open"&&w>=1&&w<=lessons&&client.dates[w-1]<=today;
 // The current lesson is the newest one open. When several open on the same day, it is the first of them.
 let current=0,next=0;for(let w=1;w<=lessons;w++){if(!isOpen(w))next||=w;else if(!current||client.dates[w-1]>client.dates[current-1])current=w;}
 // The one rule for whether a client may open something: their own program, never the other one.
 // Everything in a lesson opens on the day that lesson opens, for every client in the program.
 const canOpen=x=>state==="open"&&x.program_id===client.program_id&&isOpen(x.week_number);
 const week=programWeek(client,today),shown=Math.min(programWeeks,Math.max(1,week)),weekFrom=addDays(client.starts_on,(client.days_away||0)+(week-1)*7);
 return {state,today,lessons,programWeeks,programWeek:shown,over:week>programWeeks,focus:FOCUS[Math.floor((shown-1)/4)],weekFrom,current,next,isOpen,canOpen,opensOn:w=>client.dates[w-1]};
}
// After a pause, everything that had not opened yet moves by the days they were away.
export function shiftAfter(client,day,by){
 const move=d=>d>day?addDays(d,by):d;
 return {...client,dates:client.dates.map(move),ends_on:client.ends_on?move(client.ends_on):""};
}
export const practicedSince=(marks,from)=>new Set([...marks.keys()].filter(k=>/^(day|did):/.test(k)).map(k=>k.slice(4,14)).filter(d=>d>=from)).size;
// Days practiced between this lesson opening and the next one.
export function practiceDays(marks,client,week){
 const from=client.dates[week-1],to=client.dates.find(d=>d>from)||"9999-12-31";
 return new Set([...marks.keys()].filter(k=>/^(day|did):/.test(k)).map(k=>k.slice(4,14)).filter(d=>d>=from&&d<to)).size;
}
