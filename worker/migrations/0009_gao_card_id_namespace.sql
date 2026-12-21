ALTER TABLE submitted_matches
  ADD COLUMN card_id_namespace TEXT CHECK (card_id_namespace = 'card-uuid');

ALTER TABLE partial_match_submissions
  ADD COLUMN card_id_namespace TEXT CHECK (card_id_namespace = 'card-uuid');
