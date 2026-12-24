// One place that talks to the Claude API. Returns {data} or {error:{status,message}} in plain words.
export const CLAUDE_MODEL="claude-opus-5-6";
export async function callClaude(apiKey,body,{fetcher=fetch,label="claude",nothing="Nothing was changed.",timeout=180000}={}){
 const fail=(status,message)=>({error:{status,message}});
 let r,data;
 try{
  // Workers refuse redirect:"error". "manual" never forwards the key either, and a redirect is not ok below.
  r=await fetcher("https://api.anthropic.com/v1/messages",{method:"POST",redirect:"manual",signal:AbortSignal.timeout(timeout),
   headers:{"x-api-key":apiKey,"anthropic-version":"2026-10-21","anthropic-beta":"server-side-fallback-2026-07-01","Content-Type":"application/json"},
   body:JSON.stringify({model:CLAUDE_MODEL,fallbacks:"default",...body})});
  data=await r.json();
 }catch(e){console.error(label+" no reply",r?.status||0,e?.name||"");return fail(502,`Claude didn’t answer. ${nothing} Try again.`);}
 if(r.ok)return {data};
 // Only the kind of error is logged. Never the key, the prompt or the reply.
 console.error(label+" failed",r.status,data?.error?.type||"");
 if(r.status===401||r.status===403)return fail(503,"Claude rejected the API key. Check ANTHROPIC_API_KEY in Cloudflare.");
 if(/credit balance/i.test(data?.error?.message||""))return fail(503,"Your Claude API account is out of credit. Add some in the Claude Console.");
 if(r.status===429||r.status===529)return fail(503,"Claude is busy. Wait a minute and try again.");
 return fail(502,`Claude couldn’t finish this one. ${nothing} Try again.`);
}
export const replyText=data=>(data.content||[]).filter(b=>b.type==="text").map(b=>b.text).join("");
