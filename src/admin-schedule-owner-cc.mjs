// Freeze the owner-copy decision for a new scheduling email. Never modify a previously attempted
// Resend idempotency payload when deploying a change or retrying a notice.
const table="practice_schedule_owner_copies";
export const ensureScheduleOwnerCopies=db=>db.prepare("CREATE TABLE IF NOT EXISTS "+table+" (source TEXT NOT NULL, operation_id TEXT NOT NULL, PRIMARY KEY(source,operation_id))").bind().run();
export const scheduleOwnerCopyReceipt=(db,source,id)=>db.prepare("INSERT INTO "+table+"(source,operation_id) SELECT ?,? WHERE changes()=1 ON CONFLICT(source,operation_id) DO NOTHING").bind(source,id);
export async function scheduleOwnerCopy(db,source,id){
 if(!await db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").bind(table).first())return false;
 return Boolean(await db.prepare("SELECT 1 FROM "+table+" WHERE source=? AND operation_id=?").bind(source,id).first());
}
