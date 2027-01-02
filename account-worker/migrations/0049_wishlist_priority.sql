-- Owner preference only. Existing listings and clients default to normal.
ALTER TABLE binder_items ADD COLUMN wishlist_priority TEXT NOT NULL DEFAULT 'normal'
  CHECK (wishlist_priority IN ('high','normal','low') AND (kind='wanted' OR wishlist_priority='normal'));
