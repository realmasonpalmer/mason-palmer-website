const first=(db,sql,...args)=>db.prepare(sql).bind(...args).first();
const run=(db,sql,...args)=>db.prepare(sql).bind(...args).run();
const table="practice_feedback_sms_opt_ins";
export const ensureFeedbackSmsConsent=db=>run(db,`CREATE TABLE IF NOT EXISTS ${table}(
 client_id TEXT NOT NULL, phone TEXT NOT NULL, phone_revision INTEGER NOT NULL, consented_at INTEGER NOT NULL,
 evidence TEXT NOT NULL, PRIMARY KEY(client_id,phone,phone_revision))`);
export async function feedbackSmsAllowed(db,client){
 if(!client?.id||!client.phone)return false;
 const exists=await first(db,"SELECT 1 AS ok FROM sqlite_schema WHERE name=? AND type='table'",table);
 if(!exists?.ok)return false;
 return Boolean((await first(db,`SELECT 1 AS ok FROM ${table} f
  JOIN practice_contact_sms_consent c ON c.phone=f.phone
  WHERE f.client_id=? AND f.phone=? AND f.phone_revision=? AND f.consented_at>0
   AND c.consented_at>0 AND c.revoked_at IS NULL`,client.id,client.phone,client.phoneRevision||0))?.ok);
}
export async function saveFeedbackSmsConsent(db,client,evidence,now){
 await ensureFeedbackSmsConsent(db);
 await run(db,`INSERT INTO ${table}(client_id,phone,phone_revision,consented_at,evidence)
  SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM practice_contact_sms_consent WHERE phone=? AND consented_at>0 AND revoked_at IS NULL)
  ON CONFLICT(client_id,phone,phone_revision) DO NOTHING`,client.id,client.phone,client.phoneRevision||0,now,evidence,client.phone);
 return feedbackSmsAllowed(db,client);
}
