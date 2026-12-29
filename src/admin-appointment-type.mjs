// A pending type edit blocks actions that could use stale CRM duration.
const table="practice_appointment_type_edits";
const overrideCheck="appointment_duration_override IS NULL OR (appointment_duration_override=60 AND duration_minutes=90 AND package_id IS NULL)";
const query=(db,sql)=>{const stmt=db.prepare(sql);return typeof stmt.all==="function"?stmt:stmt.bind();};
export async function ensureDurationOverride(db){
  const cols=(await query(db,"PRAGMA table_info(practice_manual_visits)").all()).results||[];
  if(cols.some(x=>x.name==="appointment_duration_override"))return;
  await query(db,"ALTER TABLE practice_manual_visits ADD COLUMN appointment_duration_override INTEGER CHECK("+overrideCheck+")").run();
}
export function storedVisitDuration(minutes){
  return minutes===30?{duration:30,override:null}:minutes===60?{duration:90,override:60}:{duration:90,override:null};
}
export async function pendingAppointmentType(db,id){
  if(!await db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").bind(table).first())return null;
  return db.prepare("SELECT * FROM "+table+" WHERE visit_id=?").bind(id).first();
}
export async function reserveAppointmentType(db,a){
  await db.prepare(`CREATE TABLE IF NOT EXISTS ${table}(
    visit_id TEXT PRIMARY KEY REFERENCES practice_manual_visits(id),
    operation TEXT NOT NULL, starts_at TEXT NOT NULL, old_minutes INTEGER NOT NULL,
    new_minutes INTEGER NOT NULL, calendar_etag TEXT NOT NULL
  )`).run();
  await db.prepare(`INSERT INTO ${table}(visit_id,operation,starts_at,old_minutes,new_minutes,calendar_etag)
    VALUES(?,?,?,?,?,?) ON CONFLICT(visit_id) DO NOTHING`).bind(a.visitId,a.operation,a.startsAt,a.minutes,a.newMinutes,a.etag).run();
  return pendingAppointmentType(db,a.visitId);
}
export async function finishAppointmentType(db,a){
  await db.prepare(`CREATE TABLE IF NOT EXISTS practice_manual_visit_type_origin(visit_id TEXT PRIMARY KEY REFERENCES practice_manual_visits(id), original_minutes INTEGER NOT NULL CHECK(original_minutes IN (30,60,90)))`).run();
  const r=await db.batch([
    db.prepare(`UPDATE practice_manual_visits SET duration_minutes=?,appointment_duration_override=?,last_change_id=?
      WHERE id=? AND client_id=? AND starts_at=? AND state='confirmed' AND package_id IS NULL
        AND COALESCE(appointment_duration_override,duration_minutes)=?
        AND EXISTS(SELECT 1 FROM ${table} t WHERE t.visit_id=? AND t.operation=?)`)
      .bind(a.newMinutes===30?30:90,a.newMinutes===60?60:null,a.operation,a.visitId,a.clientId,a.startsAt,a.minutes,a.visitId,a.operation),
    db.prepare(`INSERT INTO practice_manual_visit_type_origin(visit_id,original_minutes) SELECT visit_id,old_minutes FROM ${table} WHERE visit_id=? AND operation=? AND changes()=1 ON CONFLICT(visit_id) DO NOTHING`).bind(a.visitId,a.operation),
    db.prepare(`DELETE FROM ${table} WHERE visit_id=? AND operation=?
      AND EXISTS(SELECT 1 FROM practice_manual_visits WHERE id=? AND last_change_id=? AND COALESCE(appointment_duration_override,duration_minutes)=?)`)
      .bind(a.visitId,a.operation,a.visitId,a.operation,a.newMinutes),
  ]);
  return r[0]?.meta?.changes===1&&r[2]?.meta?.changes===1;
}
