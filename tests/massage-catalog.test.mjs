import test from "node:test";
import assert from "node:assert/strict";
import {MASSAGE_CATALOG as catalog} from "../src/massage-catalog.mjs";

test("the short massage is catalog-only with approved prices and first-visit discount",()=>{
 const short=catalog.services.massage_60;
 assert.equal(short.publicBooking,false);
 assert.deepEqual(short.offers.map(x=>[x.sessions,x.upfrontCents]),[[1,17500],[6,95000]]);
 assert.deepEqual(short.offers[1].installments,{count:3,interval:"month",amountCents:35000,totalCents:105000});
 assert.deepEqual(catalog.promotions.friendsAndFamily.discountCentsByService,{massage_60:2500,massage_90:5000});
 assert.equal(catalog.services.massage_90.publicBooking,true);
});
