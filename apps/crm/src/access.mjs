const decode = s => Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
const parse = s => JSON.parse(new TextDecoder().decode(decode(s)));
export async function isOwner(request,env,io=fetch) {
  const team=env.ACCESS_TEAM_DOMAIN, audience=env.ACCESS_AUD, email=env.OWNER_EMAIL;
  if (!/^[a-z0-9-]+\.cloudflareaccess\.com$/.test(team || '') || !audience || !email) return false;
  const raw=request.headers.get('Cf-Access-Jwt-Assertion');
  if (!raw || raw.length>12000) return false;
  try {
    const segments=raw.split('.');
    if(segments.length!==3)return false;
    const [h,p,s]=segments, head=parse(h), claims=parse(p);
    const now=Math.floor(Date.now()/1000);
    if(head.alg!=='RS256'||!head.kid||claims.iss!=='https://'+team||
      !Array.isArray(claims.aud)||!claims.aud.includes(audience)||
      !Number.isFinite(claims.exp)||claims.exp<=now||
      (claims.nbf!==undefined&&(!Number.isFinite(claims.nbf)||claims.nbf>now))||
      String(claims.email||'').toLowerCase()!==email.toLowerCase())return false;
    const res=await io('https://'+team+'/cdn-cgi/access/certs',{signal:AbortSignal.timeout(6000)});
    if(!res.ok)return false;
    const jwk=(await res.json()).keys?.find(k=>k.kid===head.kid&&k.kty==='RSA');
    if(!jwk)return false;
    const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,decode(s),new TextEncoder().encode(h+'.'+p));
  } catch {return false;}
}
