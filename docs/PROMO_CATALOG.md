# Promo catalog

The public catalog at `/cards/promos` joins [reviewed distributions](../app/src/features/cards/promos/distributions.json) to the current Grand Archive catalog by edition UUID. The same join powers `/cards/:slug?edition=:uuid`. A card name or collector number can refer to more than one printing.

## Updating a distribution

1. Match the exact set, artwork, rarity and edition UUID in the [Grand Archive Index](https://index.gatcg.com/). Preserve the Index number if the printed footer differs. Record the printed number separately in `distributionLookup.ts`.
2. Check the official announcement, event prize chart, product sheet or distribution partner notice for the method and eligibility. For Sapphire Pack records, check the edition’s circulation template as well as the Regional rules. A deck pool match by itself is insufficient.
3. Add the UUID to a record only if its eligibility, timing and sources all apply. Add separate records for repeat appearances. The first record is the summary in the grid. The detail page lists all events and reads variant descriptions and images from the edition’s circulation data.
4. Label dates according to what the source establishes, such as a product release, tournament, draw or shipment. Use null for unknown timing. Promo set dates and announcement timestamps do not establish an individual release.
5. Remove resolved rows from the [review queue](promo-review.csv) and run the promo catalog tests in `app/test/promoCatalog.test.ts`.

The review queue is outside the app bundle. It includes secondary reports, suggested pack matches, incomplete eligibility evidence and article images awaiting an edition ID. If an article shows an additional variant of a known card, do not attach it to a different edition.

## December 2026 evidence review

Use the season selector on [Omnidex leaderboards](https://omni.gatcg.com/leaderboards) to locate reward guides. Page 1 gives season dates, page 2 shows the player rewards, and the judge page varies by season. Read the pictured cards in tier order. Mortal Ambition awards Staggering Strike before Cone of Frost. From Abyssal Heaven the first foil requires Silver. Keep peak ranks separate from the Ascendant finish requirement. The [Mercurial Heart notice](https://www.gatcg.com/article/omnidex-mercurial-heart-season-rank-rewards-notice) adds a profile deadline specific to that season.

The [Distorted Reflections](https://www.gatcg.com/article/dtr-regionals) and [Radiant Origins](https://www.gatcg.com/article/radiant-origins-regionals) announcements explicitly limit the named decks’ exclusive foils to Sapphire Packs. For P25-106, 125, 134 and P26-034 through 062 we matched the deck printing, foil circulation and printed Regional footer. Each entry links its edition artwork. For the P23 spirits, the Index circulation stamps identify the cities for each edition.

The [Freezing Hail announcement](https://x.com/grandarchivetcg/status/1938064405989937351) was checked through the [embedded original post](https://vtubernewsdrop.com/nova-aokami-grand-archive-freezing-hail-promo-card/). It establishes the convention debut and leaves purchase and pickup conditions unspecified. The Anime Expo stamps on Flame-Rune Swordsman and Thunderclap still need distribution notices. The Alchemical Revolution rank assignments still need a primary reward chart.

The eight article-only P26 rows link to their individual card API responses in the review queue. Recheck the editions for a matching P26 rarity and artwork before assigning any ID.
