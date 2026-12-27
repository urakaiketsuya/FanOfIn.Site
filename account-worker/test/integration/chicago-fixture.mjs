// Use only on a fresh synthetic database.
export function chicagoFixture() {
  const rows = (n) => `WITH RECURSIVE seq(i) AS (SELECT 0 UNION ALL SELECT i+1 FROM seq WHERE i<${n-1})`;
  return [
    `UPDATE trade_event_catalog SET publication_state='published' WHERE id='2027-03'`,
    `${rows(201)} INSERT INTO users(id,google_subject,email,display_name,profile_slug,profile_discoverable,created_at,updated_at)
      SELECT 'p'||i,'p'||i,i||'@test','Pilot '||i,'pilot-'||i,1,'now','now' FROM seq`,
    `INSERT INTO event_binders(id,user_id,event_id,visibility,updated_at)
      SELECT id,id,'2027-03','public','now' FROM users`,
    `${rows(80)} INSERT INTO binder_items(id,user_id,kind,card_uuid,card_name,quantity,updated_at)
      SELECT id||'-'||i,id,CASE WHEN (id='p0')=(i<40) THEN 'available' ELSE 'wanted' END,
        'card-'||i,'Pilot card '||i,2,'now' FROM users CROSS JOIN seq`,
    `INSERT INTO collection_entries(user_id,card_uuid,card_name,owned_quantity,proxy_quantity,updated_at)
      SELECT user_id,card_uuid,card_name,2,0,'now' FROM binder_items WHERE kind='available'`,
    "INSERT INTO event_binder_entries SELECT user_id,user_id,id,quantity FROM binder_items",
  ];
}
