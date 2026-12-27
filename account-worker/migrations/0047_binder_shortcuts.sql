CREATE TABLE binder_merge_receipts (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  applied INTEGER NOT NULL CHECK(applied=1),
  PRIMARY KEY(user_id,request_id)
) STRICT;

CREATE TABLE private_trade_outcomes (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reference TEXT NOT NULL,
  trade_id TEXT REFERENCES trades(id) ON DELETE CASCADE,
  binder_id TEXT,
  outcome TEXT NOT NULL CHECK(outcome IN ('completed','partial','none','cancelled')),
  updated_at TEXT NOT NULL,
  CHECK ((trade_id IS NOT NULL AND binder_id IS NULL AND reference='trade:'||trade_id)
    OR (trade_id IS NULL AND binder_id IS NOT NULL AND reference LIKE 'meeting:%')),
  PRIMARY KEY(user_id,reference)
) STRICT;
CREATE INDEX private_outcomes_binder ON private_trade_outcomes(user_id,binder_id,updated_at);
