// Only the seven synthetic secondary viewers change sides. The other 193
// binders stay opposite all eight viewers. Listing IDs and caps stay fixed.
const viewers = "user_id IN ('p1','p2','p3','p4','p5','p6','p7')";
const number = "CAST(substr(card_uuid,6) AS INTEGER)";

export function layoutQuery(dense) {
  const offset = dense ? 0 : 40;
  return `SELECT
    (SELECT count(*) FROM binder_items WHERE ${viewers}
      AND id=user_id||'-'||${number} AND card_uuid='card-'||${number}
      AND ${number} BETWEEN 0 AND 79 AND card_name='Pilot card '||${number}
      AND kind=CASE WHEN ${number} BETWEEN ${offset} AND ${offset+39} THEN 'available' ELSE 'wanted' END) listings,
    (SELECT count(*) FROM collection_entries WHERE ${viewers}
      AND ${number} BETWEEN ${offset} AND ${offset+39} AND card_uuid='card-'||${number}
      AND card_name='Pilot card '||${number} AND finish='unspecified' AND owned_quantity=2) inventory,
    (SELECT count(*) FROM collection_entries WHERE ${viewers}) totalInventory,
    (SELECT count(*) FROM binder_items WHERE ${viewers}) totalListings,
    (SELECT count(*) FROM trades) trades`;
}

export const validLayout = { listings: 560, inventory: 280, totalInventory: 280, totalListings: 560, trades: 0 };

export function layoutChange(dense) {
  const offset = dense ? 0 : 40;
  const target = `((${number} % 40) + ${offset})`;
  return `UPDATE collection_entries SET card_uuid='card-'||${target}, card_name='Pilot card '||${target}
    WHERE ${viewers} AND ${number} NOT BETWEEN ${offset} AND ${offset+39};
  UPDATE binder_items SET kind=CASE WHEN ${number} BETWEEN ${offset} AND ${offset+39} THEN 'available' ELSE 'wanted' END
    WHERE ${viewers};`;
}
