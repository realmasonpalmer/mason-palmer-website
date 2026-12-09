-- Staff-entered contact phone, for the appointment only; not an SMS opt-in.
ALTER TABLE practice_manual_visits ADD COLUMN phone_e164 TEXT
 CHECK (phone_e164 IS NULL OR (substr(phone_e164,1,1)='+' AND length(phone_e164) BETWEEN 9 AND 16
       AND substr(phone_e164,2) NOT GLOB '*[^0-9]*'));
