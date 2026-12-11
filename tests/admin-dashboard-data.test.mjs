import {test} from "node:test";
import assert from "node:assert/strict";
import {dashboardYear,dashboardWeek,readAnnualDashboardCash,readDashboardWeek} from "../src/admin-dashboard-data.mjs";

const ms=Date.parse;
const sec=x=>ms(x)/1000;
const now=ms("2026-03-06T20:00:00Z");
const year=dashboardYear(now);
const row=(id,amount,rest={})=>({id:"txn_"+id,created:sec("2026-03-01T19:00:00Z"),
  amount,currency:"usd",type:"charge",status:"pending",reporting_category:"charge",
  source:{id:"ch_"+id,object:"charge",livemode:true,status:"succeeded",paid:true,captured:true,payment_intent:"pi_"+id},...rest});
const refund=(id,amount,status)=>row(id,-amount,{
  type:"refund",reporting_category:"refund",
  source:{id:"re_"+id,object:"refund",status,charge:"ch_prior_year"},
});
const pages=(data,has_more=false)=>({object:"list",data,has_more});
test("reporting year switches at midnight Pacific and the calendar handles a DST week",()=>{
  assert.equal(dashboardYear(ms("2026-01-01T07:59:59Z")).year,2025);
  assert.equal(dashboardYear(ms("2026-01-01T08:00:00Z")).year,2026);
  assert.equal(dashboardYear(ms("2026-01-01T08:00:00Z")).fraction,0);
  const week=dashboardWeek(now);
  assert.deepEqual(week,{startDate:"2026-03-02",start:ms("2026-03-02T08:00:00Z"),end:ms("2026-03-09T07:00:00Z")});
  assert.throws(()=>dashboardWeek(now,13),RangeError);
});
test("cash totals live charges and installments once, adds verified manual money, subtracts dated refunds, and separates gift portions",async()=>{
  const cart=row("cart",47500); // $225 collected, $250 gift included in the same charge
  const installment=row("installment",50000);
  const noCapture=row("hold",25000);
  noCapture.source.captured=false;
  const pending=row("pending",17500);
  pending.source.status="pending";
  const validRefund=refund("back",2000,"succeeded");
  const waitingRefund=refund("waiting",500,"pending");
  const payout=row("payout",-10000,{reporting_category:"payout",type:"payout"});
  const paths=[];
  const report=await readAnnualDashboardCash({now,goalCents:"12000000",
    listStripe:async path=>{
      const q=new URL(path,"https://source.invalid").searchParams;
      paths.push(q);
      return q.has("starting_after")?
        pages([cart,installment,validRefund,waitingRefund,noCapture,pending,payout]):pages([cart],true);
    },
    loadGifts:async()=>[{stripe_intent_id:"pi_cart",value_cents:25000},{stripe_intent_id:"pi_prior_year",value_cents:25000}],
    loadManualPayments:async()=>[
      {id:"cash-1",status:"verified",at:"2026-02-15T20:00:00Z",amountCents:10000,currency:"usd"},
      {id:"cash-2",status:"pending",at:"2026-03-02T20:00:00Z",amountCents:20000,currency:"usd"},
      {id:"cash-3",status:"verified",at:"2026-01-01T07:59:00Z",amountCents:30000,currency:"usd"},
    ],
  });
  assert.equal(report.status,"ready");
  assert.equal(report.cashCents,105500);
  assert.equal(report.giftCents,25000);
  assert.equal(report.remainingCents,12000000-105500);
  assert.equal(paths[0].get("created[gte]"),String(year.start/1000));
  assert.equal(paths[1].get("starting_after"),"txn_cart");
});
test("truly empty is zero; pagination failure, missing evidence, non-live and unknown currency do not masquerade as zero",async()=>{
  const check=async listStripe=>readAnnualDashboardCash({listStripe,now});
  assert.equal((await check(async()=>pages([]))).cashCents,0);
  assert.equal((await check(async()=>{throw new Error("timeout")})).cashCents,null);
  assert.equal((await check(async()=>pages([],true))).status,"unavailable");
  assert.equal((await check(async()=>pages([row("gone",30000,{source:"ch_gone"})]))).status,"unavailable");
  assert.equal((await check(async()=>pages([row("eur",30000,{currency:"eur"})]))).status,"unavailable");
  const nonLive=row("test",10000);nonLive.source.livemode=false;
  assert.equal((await check(async()=>pages([nonLive]))).status,"unavailable");
});
test("the weekly drawer orders exact public slots, counts only confirmed appointments and keeps private calendar titles out",async()=>{
  const report=await readDashboardWeek({weekOffset:1,now,
    loadAvailability:async range=>{
      assert.equal(range.startDate,"2026-03-09");
      return {slots:["2026-03-11T23:00:00Z","2026-03-09T17:00:00Z","2026-03-09T17:00:00Z","2026-03-09T17:30:00Z","2026-03-12T17:00:00Z","2026-03-16T17:00:00Z"]};
    },
    loadBooked:async()=>({booked:[{name:"Test Client",start:"2026-03-10T19:00:00Z",end:"2026-03-10T20:30:00Z",href:"/admin/clients/fake-1?tab=appointments"}]}),
  });
  assert.equal(report.status,"ready");
  assert.equal(report.bookedCount,1);
  assert.equal(report.capacity,12);
  assert.deepEqual(report.openings,[{start:"2026-03-09T17:00:00.000Z",end:"2026-03-09T18:30:00.000Z"},
    {start:"2026-03-11T23:00:00.000Z",end:"2026-03-12T00:30:00.000Z"}]);
  assert.equal(report.booked[0].href,"/admin/clients/fake-1?tab=appointments");
});
test("Calendar downtime or inconsistent confirmed appointment is unavailable; a blocked week is not fully booked",async()=>{
  const deps={now,weekOffset:1,loadAvailability:async()=>({slots:[]}),loadBooked:async()=>({booked:[]})};
  const closed=await readDashboardWeek(deps);
  assert.equal(closed.status,"ready");
  assert.equal(closed.fullyBooked,false);
  assert.equal(closed.openings.length,0);
  assert.equal((await readDashboardWeek({...deps,loadBooked:async()=>null})).status,"unavailable");
  assert.equal((await readDashboardWeek({...deps,loadAvailability:async()=>({slots:["2026-03-09T17:00:00Z"]}),
    loadBooked:async()=>({booked:[{start:"2026-03-09T17:00:00Z"}]})})).status,"unavailable");
  const allBooked=["09","10","11"].flatMap(day=>[17,19,21,23].map(hour=>({start:`2026-03-${day}T${hour}:00:00Z`})));
  assert.equal((await readDashboardWeek({...deps,loadBooked:async()=>({booked:allBooked})})).fullyBooked,true);
});
