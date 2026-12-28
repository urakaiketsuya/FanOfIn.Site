-- Keep historical context even after participants leave.
ALTER TABLE trades ADD COLUMN event_context TEXT CHECK(event_context IS NULL OR json_valid(event_context));
CREATE INDEX IF NOT EXISTS binder_items_owner_card ON binder_items(user_id, card_uuid, kind);
