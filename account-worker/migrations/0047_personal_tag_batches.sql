CREATE TABLE personal_tag_batches (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  digest TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  delta TEXT,
  undone INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(user_id, request_id)
);
CREATE INDEX personal_tag_batch_age ON personal_tag_batches(user_id, created_at);

-- Only the most recent batch is undoable. Invalidate its snapshot even
-- when a later single-card edit removes and re-adds an identical assignment.
CREATE TABLE personal_tag_undo (
  user_id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL,
  delta TEXT NOT NULL,
  FOREIGN KEY(user_id, request_id) REFERENCES personal_tag_batches(user_id, request_id) ON DELETE CASCADE
);
CREATE TRIGGER personal_tag_undo_insert AFTER INSERT ON personal_card_tag_assignments
BEGIN
  DELETE FROM personal_tag_undo WHERE user_id = NEW.user_id;
END;
CREATE TRIGGER personal_tag_undo_delete AFTER DELETE ON personal_card_tag_assignments
BEGIN
  DELETE FROM personal_tag_undo WHERE user_id = OLD.user_id;
END;
CREATE TRIGGER personal_tag_undo_definition AFTER DELETE ON personal_card_tags
BEGIN
  DELETE FROM personal_tag_undo WHERE user_id = OLD.user_id;
END;
