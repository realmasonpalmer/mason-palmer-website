// Read-only form helpers. The Worker authenticates the admin and verifies Origin before use.
const encoder = new TextEncoder();
const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const encode = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/=+$/,"").replace(/\+/g,"-").replace(/\//g,"_");
const decode = str => Uint8Array.from(atob(str.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(str.length/4)*4,"=")), c=>c.charCodeAt(0));
const jwt = req => req.headers.get("Cf-Access-Jwt-Assertion") || "";
const formKey = req => crypto.subtle.importKey("raw",encoder.encode(jwt(req)),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const hidden = (name,val)=>`<input type="hidden" name="${esc(name)}" value="${esc(val)}">`;
export async function signAdminForm(req, data, now=Date.now()) {
  if (!jwt(req)) throw Error("A verified admin session is required.");
  const payload = encode(encoder.encode(JSON.stringify({...data,expires:now+10*60_000})));
  const sig = encode(await crypto.subtle.sign("HMAC",await formKey(req),encoder.encode("practice-admin/v1:"+payload)));
  return payload+"."+sig;
}
export async function verifyAdminForm(req, token, action, now=Date.now()) {
  // A template proof includes the reviewed message, which can be up to 4,000 Unicode characters.
  const pattern = action === "template-save" ? /^[a-zA-Z0-9_-]{5,18000}\.[a-zA-Z0-9_-]{43}$/ : /^[a-zA-Z0-9_-]{5,7000}\.[a-zA-Z0-9_-]{43}$/;
  if (!jwt(req) || !pattern.test(token||"")) return null;
  try {
    const [payload,sig] = token.split(".");
    if (!await crypto.subtle.verify("HMAC",await formKey(req),decode(sig),encoder.encode("practice-admin/v1:"+payload))) return null;
    const data=JSON.parse(new TextDecoder().decode(decode(payload)));
    return data.action===action && Number.isSafeInteger(data.expires) && data.expires>=now && data.expires<=now+10*60_000 ? data : null;
  } catch { return null; }
}
export function ownerForm(action, signed, inner) {
  return `<form action="/admin/actions/${esc(action)}" method="post">${hidden("proof",signed)}${inner}</form>`;
}
export function confirmForm(signed, label) {
  return ownerForm("confirm",signed,`<p><label><input type="checkbox" name="confirm" value="yes" required> I confirm this exact action.</label></p><button>${esc(label)}</button> <a href="/admin">Go back without changes</a>`);
}
export function usdToCents(raw) {
  const input=String(raw??"").trim();
  if(!/^\d{1,6}(?:\.\d{1,2})?$/.test(input)) return null;
  const [d,c=""]=input.split(".");
  const amount=Number(d)*100+Number(c.padEnd(2,"0"));
  return amount>0?amount:null;
}
export function safeAdminPost(req, origin) {
  return req.method==="POST" && new URL(req.url).origin===origin && req.headers.get("Origin")===origin
    && /^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers.get("Content-Type")||"")
    && !["cross-site","same-site"].includes(req.headers.get("Sec-Fetch-Site"));
}
