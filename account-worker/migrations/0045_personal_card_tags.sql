CREATE TABLE personal_card_tags (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 40),
  name_key TEXT NOT NULL,
  color TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_used_at TEXT,
  PRIMARY KEY(user_id, id),
  UNIQUE(user_id, name_key)
);
CREATE TABLE personal_card_tag_assignments (
  user_id TEXT NOT NULL,
  tag_id TEXT NOT NULL,
  card_uuid TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(user_id, tag_id, card_uuid),
  FOREIGN KEY(user_id, tag_id) REFERENCES personal_card_tags(user_id, id) ON DELETE CASCADE
);
CREATE INDEX personal_tags_by_card ON personal_card_tag_assignments(user_id, card_uuid);

CREATE TRIGGER personal_tag_limit BEFORE INSERT ON personal_card_tags
WHEN (SELECT COUNT(*) FROM personal_card_tags WHERE user_id = NEW.user_id) >= 250
BEGIN
  SELECT RAISE(ABORT, 'personal_tag_limit');
END;

CREATE TRIGGER personal_assignment_limit AFTER INSERT ON personal_card_tag_assignments
BEGIN
  SELECT CASE WHEN (SELECT COUNT(*) FROM personal_card_tag_assignments
    WHERE user_id = NEW.user_id AND card_uuid = NEW.card_uuid) > 25
    THEN RAISE(ABORT, 'personal_assignment_limit') END;
  UPDATE personal_card_tags SET last_used_at = NEW.created_at
    WHERE user_id = NEW.user_id AND id = NEW.tag_id;
END;
