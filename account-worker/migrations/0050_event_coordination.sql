-- Set only after verifying the canonical tournament against the organizer.
-- No changes to publication, dates, existing offers or reservations.
ALTER TABLE trade_event_catalog ADD COLUMN verified_omnidex_id INTEGER
  CHECK (verified_omnidex_id BETWEEN 1 AND 9007199254740991);
CREATE UNIQUE INDEX trade_event_verified_omnidex ON trade_event_catalog(verified_omnidex_id)
  WHERE verified_omnidex_id IS NOT NULL;

-- Participant roles are fixed at proposal time, including across counters.
ALTER TABLE trades ADD COLUMN sender_meeting_note TEXT
  CHECK (sender_meeting_note IS NULL OR (event_context IS NOT NULL AND length(sender_meeting_note) BETWEEN 1 AND 240));
ALTER TABLE trades ADD COLUMN recipient_meeting_note TEXT
  CHECK (recipient_meeting_note IS NULL OR (event_context IS NOT NULL AND length(recipient_meeting_note) BETWEEN 1 AND 240));
