// When a client can see what. Pure rules: no storage, no page code, nothing sent to anyone.
// Dates are plain days (YYYY-MM-DD) in the client's own time zone, so a week opens at their midnight.
export const HOME_ZONE="America/Los_Angeles";
export const ZONES=Object.freeze({"America/Los_Angeles":"Pacific","America/Denver":"Mountain","America/Phoenix":"Arizona","America/Chicago":"Central","America/New_York":"Eastern","America/Anchorage":"Alaska","Pacific/Honolulu":"Hawaii"});
export const STAGES=Object.freeze({trial:"Trial",continuing:"Continuing",paused:"Paused"});
export const TRIAL_WEEKS=4,PROGRAM_WEEKS=12,PRACTICE_GOAL=3;
const DAY=/^\d{4}-\d{2}-\d{2}$/;
export const isDay=x=>typeof x==="string"&&DAY.test(x)&&!Number.isNaN(Date.parse(x+"T00:00:00Z"))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
export const addDays=(day,n)=>new Date(Date.parse(day+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
export function localDay(ms,zone=HOME_ZONE){
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(ms).map(x=>[x.type,x.value]));
 return `${p.year}-${p.month}-${p.day}`;
}
export const niceDay=(day,short)=>new Intl.DateTimeFormat("en-US",{timeZone:"UTC",...(short?{month:"short"}:{weekday:"long",month:"long"}),day:"numeric"}).format(Date.parse(day+"T00:00:00Z"));
export const usualDay=week=>(week-1)*7+1;
// The twelve opening days for someone starting on a day. opens: Map(week -> day number, 1 = the first day).
export const scheduleFrom=(start,opens=new Map())=>Array.from({length:PROGRAM_WEEKS},(_,i)=>addDays(start,(opens.get(i+1)||usualDay(i+1))-1));
export const trialEnd=start=>addDays(start,TRIAL_WEEKS*7-1);

// client: {stage,starts_on,ends_on,dates,time_zone}
// state: open, soon (not started), ended, paused. Only "open" shows any course content.
export function accessFor(client,now){
 const today=localDay(now,client.time_zone),weeks=client.stage==="trial"?TRIAL_WEEKS:PROGRAM_WEEKS;
 const state=!["trial","continuing"].includes(client.stage)?"paused":today<client.starts_on?"soon":client.ends_on&&today>client.ends_on?"ended":"open";
 const isOpen=w=>state==="open"&&w>=1&&w<=weeks&&client.dates[w-1]<=today;
 let current=0;for(let w=1;w<=weeks;w++)if(isOpen(w))current=w;
 return {state,today,weeks,current,isOpen,opensOn:w=>client.dates[w-1]};
}
// Days practiced between this week opening and the next one.
export function practiceDays(marks,client,week){
 const from=client.dates[week-1],to=client.dates[week]||"9999-12-31";
 return [...marks.keys()].filter(k=>k.startsWith("day:")).map(k=>k.slice(4)).filter(d=>d>=from&&d<to).length;
}
