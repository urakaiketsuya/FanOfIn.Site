-- One anonymous browser window. No account, binder, IP, card or URL fields.
CREATE TABLE chicago_funnel (
  visit TEXT PRIMARY KEY NOT NULL,
  visited INTEGER NOT NULL,
  signed_in INTEGER,
  started INTEGER,
  created INTEGER,
  published INTEGER,
  proposed INTEGER
) STRICT;
CREATE INDEX chicago_funnel_time ON chicago_funnel(visited);
