# Promo catalog

The public catalog at `/cards/promos` joins [reviewed distributions](../app/src/features/cards/promos/distributions.json) to the current Grand Archive catalog by edition UUID. The same join powers `/cards/:slug?edition=:uuid`. A card name or collector number can refer to more than one printing.

## Updating a distribution

1. Match the exact set, artwork, rarity and edition UUID in the [Grand Archive Index](https://index.gatcg.com/). Preserve the Index number if the printed footer differs. Record the printed number separately in `distributionLookup.ts`.
2. Check the official announcement, event prize chart, product sheet or distribution partner notice for the method and eligibility. For Sapphire Pack records, check the edition’s circulation template as well as the Regional rules. A deck pool match by itself is insufficient.
3. Add the UUID to a record only if its eligibility, timing and sources all apply. Add separate records for repeat appearances. The first record is the summary in the grid. The detail page lists all events and reads variant descriptions and images from the edition’s circulation data.
4. Label dates according to what the source establishes, such as a product release, tournament, draw or shipment. Use null for unknown timing. Promo set dates and announcement timestamps do not establish an individual release.
5. Remove resolved rows from the [review queue](promo-review.csv) and run the promo catalog tests in `app/test/promoCatalog.test.ts`.

The review queue is outside the app bundle. It includes secondary reports, suggested pack matches, incomplete eligibility evidence and article images awaiting an edition ID. If an article shows an additional variant of a known card, do not attach it to a different edition.
