-- D1 rejects LIKE/GLOB patterns over 50 bytes, so the original 52-byte phone
-- check made every consent insert fail. Rebuild with an equivalent short check.
CREATE TABLE practice_booking_sms_consent_new (
 booking_id TEXT PRIMARY KEY NOT NULL REFERENCES practice_payments(booking_id) ON DELETE CASCADE,
 phone_e164 TEXT NOT NULL CHECK(length(phone_e164)=12 AND substr(phone_e164,1,2)='+1'
  AND substr(phone_e164,3) NOT GLOB '*[^0-9]*'
  AND substr(phone_e164,3,1) BETWEEN '2' AND '9' AND substr(phone_e164,6,1) BETWEEN '2' AND '9'),
 disclosure_version TEXT NOT NULL CHECK(length(disclosure_version) > 0),
 consented_at TEXT NOT NULL CHECK(length(consented_at) = 24)
);
INSERT INTO practice_booking_sms_consent_new SELECT booking_id,phone_e164,disclosure_version,consented_at FROM practice_booking_sms_consent;
DROP TABLE practice_booking_sms_consent;
ALTER TABLE practice_booking_sms_consent_new RENAME TO practice_booking_sms_consent;
