# Personal card tags

Release 1 adds private, account-wide card tags. Use the tag icon on an Index or Collection tile, including unowned cards, or edit My tags on a card page. Assignments save independently of collection drafts. Cards → My Tags shows a gallery with name, recent and count sorting. Rename, recolor or delete a tag there. The tile display setting is local to the browser.

## Search

| Query | Matches |
| --- | --- |
| `mytag:"Combo Piece" element:fire` | Fire cards in Combo Piece |
| `mytag:control mytag:staple` | Cards in both tags |
| `mytag:control OR mytag:staple` | Cards in either tag |
| `mytag:favorite -mytag:trade` | Favorites outside Trade |
| `is:tagged` or `is:untagged` | Cards with or without personal tags |
| `mytag:favorite tag:forest` | Personal favorites with the community tag Forest in Index |

Personal filters are held in memory. Copying the page URL excludes personal filters and any mixed Boolean expression containing them. Regular URL filters still work. Personal tag searches are available in Index and Collection. Deck-specific roles, deck editor search and bulk tagging are future work.

## Storage and operations

The owner comes from the authenticated session. The private API at `/v1/me/card-tags` reads the library and accepts POST with an optional cardUuid. PATCH and DELETE target a tag ID. PUT and DELETE on `/:id/cards/:uuid` set membership idempotently. Creation and initial membership share one D1 batch. The account export includes personalCardTags. Account deletion cascades to definitions and memberships. Personal tags stay separate from community proposals and published decks.

Names use Unicode NFKC normalization, trim surrounding whitespace and match case-insensitively. The worker checks the content policy and accepts 1–40 characters and 12 palette colors. Database limits are 250 tags per account and 25 per card. Membership uses the card UUID across printings. Assignments on editorial previews use their provisional identity until the catalog provides a permanent one. There is no automatic transfer between different UUIDs in this release.

## Release coordination

Migration 0045_personal_card_tags.sql follows the deployed 0044 share-preview migration. Preserve both features and their health checks when integrating later changes. Confirm that only the expected migration is pending before applying it.

Follow docs/ACCOUNT_SERVICE_OPERATIONS.md for backup, rollback IDs, remote migration inspection and application, worker deployment and health checks before releasing the SPA. Verify the account service reports schema.ready and the expected requiredVersion. The app release smoke test checks this version. Validate private tags with a signed-in test account and confirm another account cannot see them. Include an unowned card, multiple printings, a failed save and an unchanged collection draft.
