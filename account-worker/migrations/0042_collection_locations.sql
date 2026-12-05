CREATE TABLE collection_locations (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('deck', 'box', 'binder')),
  PRIMARY KEY (user_id, id)
);
