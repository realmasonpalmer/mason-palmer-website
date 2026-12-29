import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {renderPipelines} from "../src/admin-lead-pipelines.mjs";

const row=(id,name,entry_cta,extra={})=>({id,name,entry_cta,email:"",phone:"",status:"Details submitted",stage:"new",plan:"browse",...extra});
const pretty={product:()=>"Undecided",source:r=>r.entry_cta,time:()=>"Not selected"};
const rows=[row("a".repeat(32),"Fay Book","admin-facebook"),row("b".repeat(32),"Liked Comment","admin-facebook-engaged",{stage:"social"}),row("c".repeat(32),"Inna Gram","admin-instagram",{instagram_url:"https://instagram.com/inna.gram"}),row("9".repeat(32),"Noah Url","admin-instagram"),row("d".repeat(32),"Webb Site","hero")];

test("Facebook board shows only Facebook leads and B2C shows the rest",()=>{
 for(const view of ["kanban","list"]){
  const fb=renderPipelines({segment:"b2c",view,rows,auth:new Map(),pretty,channel:"facebook"});
  const b2c=renderPipelines({segment:"b2c",view,rows,auth:new Map(),pretty});
  for(const n of ["Fay Book","Liked Comment"]){assert.match(fb,new RegExp(n));assert.doesNotMatch(b2c,new RegExp(n));}
  assert.match(b2c,/Webb Site/);assert.match(b2c,/Noah Url/);assert.doesNotMatch(fb,/Webb Site/);
  // Instagram leads live only on the Instagram funnel.
  for(const n of ["Inna Gram"]){assert.doesNotMatch(b2c,new RegExp(n));assert.doesNotMatch(fb,new RegExp(n));}
 }
});

test("a Facebook person who later checks out stays on one board",()=>{
 const same={email:"p@example.com",phone:"5035550100"};
 const pair=[row("e".repeat(32),"Pat Lee","hero",{...same,status:"Paid",stage:"paid"}),row("f".repeat(32),"Pat Lee","admin-facebook",same)];
 assert.match(renderPipelines({segment:"b2c",view:"kanban",rows:pair,auth:new Map(),pretty,channel:"facebook"}),/Pat Lee/);
 assert.doesNotMatch(renderPipelines({segment:"b2c",view:"kanban",rows:pair,auth:new Map(),pretty}),/Pat Lee/);
});
