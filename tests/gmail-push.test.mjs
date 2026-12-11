import assert from "node:assert/strict";
import test from "node:test";
import {gmailPush,gmailPushPath,verifyGmailPush} from "../src/gmail-push.mjs";
const e={PRACTICE_GMAIL_PUSH:"enabled",GMAIL_PUSH_TOPIC:"projects/test-project/topics/gmail",GMAIL_PUSH_SERVICE_ACCOUNT:"push@test-project.iam.gserviceaccount.com",GMAIL_PUSH_SERVICE_ACCOUNT_ID:"1234"};
const url="https://masonpalmer.co"+gmailPushPath;
const call=(data,emailAddress="hello@masonpalmer.co")=>new Request(url,{method:"POST",body:JSON.stringify({message:{data:btoa(JSON.stringify({emailAddress,historyId:data}))}})});
test("Gmail push is off by default, verifies sender and invokes durable catch-up with a target",async()=>{
 let hits=0;const sync=async(_e,_f,_n,arg)=>{hits++;assert.equal(arg.targetHistory,"123");return {state:"ready"};};
 assert.equal((await gmailPush(call("123"),{},sync,null,async()=>true)).status,404);
 assert.equal((await gmailPush(call("123"),e,sync,null,async()=>false)).status,403);
 assert.equal((await gmailPush(call("123","other@example.com"),e,sync,null,async()=>true)).status,400);
 assert.equal((await gmailPush(call("bad"),e,sync,null,async()=>true)).status,400);
 assert.equal((await gmailPush(call("123"),e,sync,null,async()=>true)).status,204);
 assert.equal((await gmailPush(call("123"),e,async()=>({state:"idle"}),null,async()=>true)).status,503);
 assert.equal((await gmailPush(call(123),e,sync,null,async()=>true)).status,204);
 assert.equal((await gmailPush(call(Number.MAX_SAFE_INTEGER+1),e,sync,null,async()=>true)).status,400);
 assert.equal(hits,2);
});
test("Gmail push JWT enforces RSA signature, exact audience and dedicated account",async()=>{
 const algorithm={name:"RSASSA-PKCS1-v1_5",modulusLength:2048,publicExponent:Uint8Array.of(1,0,1),hash:"SHA-256"};
 const key=await crypto.subtle.generateKey(algorithm,true,["sign","verify"]), b64=b=>Buffer.from(b).toString("base64url");
 const jwk={...await crypto.subtle.exportKey("jwk",key.publicKey),alg:"RS256",use:"sig",kid:"known"};
 const fetcher=async(url,init)=>{assert.equal(url,"https://www.googleapis.com/oauth2/v3/certs");assert.equal(init.method,"GET");assert.equal(init.redirect,"manual");return Response.json({keys:[jwk]});};
 const now=Date.now(), t=Math.floor(now/1000);
 const sign=async(over={})=>{
  const claims={iss:"https://accounts.google.com",aud:url,email:e.GMAIL_PUSH_SERVICE_ACCOUNT,email_verified:true,sub:"1234",iat:t,exp:t+3600,...over};
  const input=b64(JSON.stringify({alg:"RS256",kid:"known"}))+"."+b64(JSON.stringify(claims));
  return "Bearer "+input+"."+b64(await crypto.subtle.sign(algorithm.name,key.privateKey,new TextEncoder().encode(input)));
 };
 const valid=await sign();
 assert.equal(await verifyGmailPush(valid,e,fetcher,now),true);
 assert.equal(await verifyGmailPush(await sign({aud:url+"/wrong"}),e,fetcher,now),false);
 assert.equal(await verifyGmailPush(await sign({sub:"2345"}),e,fetcher,now),false);
 assert.equal(await verifyGmailPush(valid.slice(0,valid.lastIndexOf(".")+1)+"eA",e,fetcher,now),false);
});
