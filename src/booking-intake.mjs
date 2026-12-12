const encode=new TextEncoder();
const validId=/^[0-9a-f]{32}$/;
const purposes=Object.freeze({intake:60*86400,"manual-intake":60*86400,reschedule:60*86400,"staff-intake":7200,"staff-manual-intake":7200});
const hex=a=>[...new Uint8Array(a)].map(x=>x.toString(16).padStart(2,"0")).join("");
const fields={
  visit: new Set(["first","returning","skip"]),
  focus: new Set(["relaxation","movement","body-awareness","discuss"]),
  pressure: new Set(["light","medium","firm","discuss"]),
};
export function intakeReady(env){
  return env.PRACTICE_INTAKE==="enabled" && Boolean(env.PRACTICE_DB) && /^[0-9a-f]{64}$/i.test(env.PRACTICE_INTAKE_SECRET||"");
}
async function key(secret){
  return crypto.subtle.importKey("raw",encode.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
}
export async function createIntakeToken(env,bookingId,createdAt,now=Date.now(),purpose="intake"){
  if(!intakeReady(env)||!Object.hasOwn(purposes,purpose)||!validId.test(bookingId||"")||!Number.isSafeInteger(createdAt)||createdAt>now+60000)return null;
  const expires=Math.floor(createdAt/1000)+purposes[purpose];
  if(expires<=Math.floor(now/1000))return null;
  const data=`v1.${bookingId}.${expires}`;
  const signature=await crypto.subtle.sign("HMAC",await key(env.PRACTICE_INTAKE_SECRET),encode.encode("booking-"+purpose+":"+data));
  return data+"."+hex(signature);
}
export async function verifyIntakeToken(env,token,now=Date.now(),purpose="intake"){
  if(!intakeReady(env)||!Object.hasOwn(purposes,purpose)||typeof token!=="string")return null;
  const m=/^v1\.([0-9a-f]{32})\.(\d{10})\.([0-9a-f]{64})$/.exec(token);
  if(!m||Number(m[2])<=Math.floor(now/1000)||Number(m[2])>Math.floor(now/1000)+purposes[purpose]+60)return null;
  const signature=Uint8Array.from(m[3].match(/../g),x=>parseInt(x,16));
  return await crypto.subtle.verify("HMAC",await key(env.PRACTICE_INTAKE_SECRET),signature,encode.encode("booking-"+purpose+":"+token.slice(0,-65)))?m[1]:null;
}
export function parseIntakeAnswers(input){
  if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).length!==3)return null;
  if(!Object.entries(fields).every(([name,allowed])=>allowed.has(input[name])))return null;
  return [input.visit,input.focus,input.pressure];
}
export async function saveIntake(env, token, input){
  const now=Date.now();
  const paidId=await verifyIntakeToken(env,token,now)||await verifyIntakeToken(env,token,now,"staff-intake");
  const manualId=paidId?null:await verifyIntakeToken(env,token,now,"manual-intake")||await verifyIntakeToken(env,token,now,"staff-manual-intake");
  const id=paidId||manualId;
  if(!id)return "invalid";
  const values=parseIntakeAnswers(input);
  if(!values)return "invalid_answers";
  const db=env.PRACTICE_DB;
  // The bearer only grants one write. It cannot read answers, lists, or booking details.
  // Manual visits carry a separate appointment-scoped capability and never need a payment.
  if(manualId){
    const exists=await db.prepare("SELECT 1 AS present FROM sqlite_schema WHERE type='table' AND name='practice_manual_visit_intake'").first();
    if(!exists?.present)return "unavailable";
    const result=await db.prepare(`INSERT INTO practice_manual_visit_intake(visit_id,schema_version,visit,focus,pressure)
      SELECT v.id,1,?,?,? FROM practice_manual_visits v
      WHERE v.id=? AND v.state='confirmed' AND v.cancelled_at IS NULL
        AND datetime(v.starts_at)>=datetime('now','-90 minutes') ON CONFLICT(visit_id) DO NOTHING`).bind(...values,id).run();
    if(result.meta?.changes===1)return "saved";
    const prior=await db.prepare("SELECT 1 AS present FROM practice_manual_visit_intake WHERE visit_id=?").bind(id).first();
    return prior?.present ? "already_saved" : "unavailable";
  }
  // Verify paid, matching and confirmed state in the same statement that writes.
  const result=await db.prepare(`INSERT INTO practice_booking_intake(booking_id,schema_version,visit,focus,pressure)
    SELECT b.id,1,?,?,? FROM practice_bookings b JOIN practice_payments p ON p.booking_id=b.id
    WHERE b.id=? AND b.calendar_status='confirmed' AND b.cancelled_at IS NULL
      AND datetime(b.starts_at)>=datetime('now','-90 minutes')
    ON CONFLICT(booking_id) DO NOTHING`).bind(...values,id).run();
  if(result.meta?.changes===1)return "saved";
  const exists=await db.prepare("SELECT 1 AS present FROM practice_booking_intake WHERE booking_id=?").bind(id).first();
  return exists?.present ? "already_saved" : "unavailable";
}
