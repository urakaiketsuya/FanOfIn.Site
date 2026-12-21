CREATE TABLE art_tag_directory (
  revision INTEGER PRIMARY KEY,
  settings TEXT NOT NULL,
  reviewer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO art_tag_directory(revision, settings)
VALUES (0, '{"revision":0,"aliases":[],"portraits":[],"links":[]}');
