-- Schedule metadata only. Publishing and assigning exact times are separate decisions.
CREATE TABLE trade_event_catalog (
  id TEXT PRIMARY KEY NOT NULL,
  slug TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  season INTEGER NOT NULL,
  region TEXT NOT NULL,
  city TEXT,
  month INTEGER NOT NULL CHECK (month BETWEEN 1 AND 12),
  starts_at TEXT,
  ends_at TEXT,
  timezone TEXT,
  publication_state TEXT NOT NULL DEFAULT 'draft'
    CHECK (publication_state IN ('draft', 'published', 'archived')),
  CHECK (ends_at IS NULL OR (starts_at IS NOT NULL AND ends_at > starts_at))
) STRICT;

CREATE TABLE event_binders (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES trade_event_catalog(id),
  title TEXT,
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public', 'archived')),
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, event_id),
  UNIQUE (user_id, id)
) STRICT;
CREATE INDEX idx_event_binders_directory ON event_binders(event_id, visibility, updated_at DESC, id);

-- Both foreign keys must resolve for the same owner, including on updates.
CREATE UNIQUE INDEX idx_binder_items_owner_id ON binder_items(user_id, id);
CREATE TABLE event_binder_entries (
  user_id TEXT NOT NULL,
  binder_id TEXT NOT NULL,
  listing_id TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 999),
  PRIMARY KEY (binder_id, listing_id),
  FOREIGN KEY (user_id, binder_id) REFERENCES event_binders(user_id, id) ON DELETE CASCADE,
  FOREIGN KEY (user_id, listing_id) REFERENCES binder_items(user_id, id) ON DELETE CASCADE
) STRICT;
CREATE INDEX idx_event_entries_listing ON event_binder_entries(user_id, listing_id);

-- Stable IDs are independent of display names and routes. Leave the unidentified EU event out.
INSERT INTO trade_event_catalog (id, slug, name, season, region, city, month) VALUES
  ('2027-01', 'ascent-auckland-2027', 'Ascent Auckland', 2027, 'OCE', 'Auckland', 1),
  ('2027-02', 'ascent-kaohsiung-2027', 'Ascent Kaohsiung', 2027, 'East Asia', 'Kaohsiung', 2),
  ('2027-03', 'ascent-chicago-2027', 'Ascent Chicago', 2027, 'NA', 'Chicago', 3),
  ('2027-04', 'ascent-kuala-lumpur-2027', 'Ascent Kuala Lumpur', 2027, 'SEA', 'Kuala Lumpur', 5),
  ('2027-05', 'nationals-sea-2027', 'Nationals SEA', 2027, 'SEA', NULL, 5),
  ('2027-06', 'nationals-na-2027', 'Nationals NA', 2027, 'NA', NULL, 6),
  ('2027-07', 'nationals-oce-2027', 'Nationals OCE', 2027, 'OCE', NULL, 6),
  ('2027-08', 'nationals-eu-2027', 'Nationals EU', 2027, 'EU', NULL, 6),
  ('2027-09', 'ascent-hong-kong-2027', 'Ascent Hong Kong', 2027, 'East Asia', 'Hong Kong', 7),
  ('2027-10', 'worlds-houston-2027', 'Worlds 2027', 2027, 'NA', 'Houston', 8)
ON CONFLICT(id) DO UPDATE SET
  slug = excluded.slug, name = excluded.name, season = excluded.season,
  region = excluded.region, city = COALESCE(excluded.city, trade_event_catalog.city), month = excluded.month;
