// p1..p96 originally select all 40 wants and 40 offers. Retain the first
// four of each, and add 960 private foil offers per owner.
export const levels = [0,44,96];
export function sparseLayout(n) {
  if (!levels.includes(n) || !n) throw Error("Unknown sparse cohort");
  const owners = `SELECT id FROM users WHERE id='p'||CAST(substr(id,2) AS INTEGER)
    AND CAST(substr(id,2) AS INTEGER) BETWEEN 1 AND ${n}`;
  const cohort = `user_id IN (${owners})`;
  const removed = `(CAST(substr(card_uuid,6) AS INTEGER) BETWEEN 4 AND 39
    OR CAST(substr(card_uuid,6) AS INTEGER) BETWEEN 44 AND 79)`;
  const tag = "card_uuid GLOB 'private-sparse-*'";
  return {
    seed: [
      `DELETE FROM event_binder_entries WHERE listing_id IN
        (SELECT id FROM binder_items WHERE ${cohort} AND ${removed})`,
      `WITH RECURSIVE seq(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM seq WHERE i<960)
       INSERT INTO binder_items(id,user_id,kind,card_uuid,card_name,edition_uuid,finish,quantity,updated_at)
       SELECT id||'-private-'||i,id,'available','private-sparse-'||i,'private-sparse-'||i,
         'edition-private-'||i,'foil',2,'now' FROM (${owners}) CROSS JOIN seq`,
      `INSERT INTO collection_printing_entries(user_id,card_uuid,card_name,edition_uuid,finish,owned_quantity,updated_at)
       SELECT user_id,card_uuid,card_name,edition_uuid,finish,2,'now' FROM binder_items WHERE ${cohort} AND ${tag}`,
    ],
    restore: [
      `DELETE FROM collection_printing_entries WHERE ${cohort} AND ${tag}`,
      `DELETE FROM binder_items WHERE ${cohort} AND ${tag}`,
      `INSERT INTO event_binder_entries SELECT user_id,user_id,id,2 FROM binder_items
        WHERE ${cohort} AND ${removed}`,
    ],
    check: `SELECT
      (SELECT count(*) FROM event_binder_entries WHERE ${cohort}) selections,
      (SELECT count(*) FROM binder_items WHERE ${cohort}) listings,
      (SELECT count(*) FROM collection_printing_entries WHERE ${cohort}) printings`,
    before: { selections:80*n, listings:80*n, printings:0 },
    after: { selections:8*n, listings:1040*n, printings:960*n },
  };
}
