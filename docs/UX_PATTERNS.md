# Interface patterns

Use Material interaction principles with the existing Catppuccin theme. Organize each flow around the player's task and keep cards and decks recognizable across tools.

## Shared defaults

Use `Button`, `Tabs` with `TabPanel`, `Panel`, `DialogSheet`, and `DisclosureChevron` before adding custom controls. Card previews use `CardArtTile` or `VisualCardTile`; card management uses `CardResult`. Keep persistence in feature controllers.

The theme in `app/src/index.css` owns colors and typography. `--spacing-control` defines the 48px minimum control target through `min-h-control` and `min-w-control`. Keep compact button text separate from target size. Use Panel's padding, tone, and elevation variants for surfaces. Essential status always has text, not just color. Respect reduced motion.

## Page hierarchy

Use `PageHeader` for standard route titles and related navigation. Give identity-rich detail
pages the same title scale inside their hero. Keep optional navigation secondary to the
page’s main action. For browse pages, place peer views and the main search before secondary
filters, and give results a stronger visual hierarchy than their controls. Start with one
column on phones and let tabs and actions wrap.

## Choose an interaction

| User need | Pattern | Required behavior |
| --- | --- | --- |
| Identify a card or deck | Visible artwork and readable title | Name fallback; known cards link to details; do not hide identity behind expansion |
| Understand a result | Visual comparison and concise labels | No explanatory disclosures or disclaimer panels; keep methodology in calculation docs |
| Edit quantities, loans, or assignments | DialogSheet | Parent retains drafts; local drafts use dirty protection; persistent save action; failed saves keep work and show inline error |
| Move between peer views | Tabs and TabPanel | Roving keyboard focus, selected state, panel association; preserve drafts and existing URL state |
| Confirm successful action | Toast | Specific outcome; add Undo only when a real reversal exists; do not put essential status only in a toast |
| Recover from failed action | Inline error near the task | Explain what remains saved or unsaved, provide retry, keep entered values |
| Perform a sustained task such as goldfishing | Dedicated page | Keep frequent actions near the work area; sticky controls must not obscure content or keyboard focus |

Show one primary action per task region. Navigation uses links; mutations use buttons. Require explicit acceptance before recommendations change a deck. Keep the selected deck, format, and relevant scope visible when crossing tools.

## Concise recommendations and comparisons

Lead with the actual cards and the decision: savings, a few short tradeoff labels, and one explicit
accept action. Prefer sensible initial selections so results appear without an empty setup step.
Keep common controls compact and touch-friendly. A result should be understandable by scanning
its cards and labels, without reading paragraphs.

Do not repeat full card rules, introductory instructions, methodology, missing-evidence notices,
or cautionary prose across result cards. Use existing card/detail links for deeper reading. Do not
replace removed text with new disclosures or accordions. Qualify estimates in their labels; show
errors, unavailable prices and other blockers only when relevant. Preserve evidence and limitations
in calculation docs without presenting untested recommendations as demonstrated outcomes.

## Collection language

Use `CollectionCopyStatus` and `CollectionStatusHelp` for location summaries. Counts must come from `cardLocationState` or `collectionLocationIndex` in shared; never duplicate their arithmetic in presentation.

* **Owned:** recorded physical copies, including active loans and trade reservations. Proxies are separate.
* **Available to use:** owned copies excluding active loans and trade reservations. Includes copies assigned to other decks.
* **Assigned to decks:** copies recorded in deck locations. A deck recipe alone is not a location assignment.
* **Unassigned:** available copies without a deck assignment. This is not a verified binder location.
* **Lent to players:** copies on active loans, still owned until ownership changes.
* **Reserved for trades:** copies held for trades, unavailable to use. A trade listing alone is not a reservation.

These counts overlap; do not present them as slices of a total. Show reconciliation issues explicitly. Ownership coverage uses `OWNERSHIP_COVERAGE_NOTE` so a complete deck is not mistaken for one physically ready to play. Each deck's coverage is independent unless explicitly checking simultaneous assembly.

## Journey acceptance checks

Exercise the flow at 360–390px and desktop, with keyboard and touch targets checked. Verify loading, empty, unavailable data, failure/retry, and expanded states. Test text zoom and long titles where layout changes. Record checks that could not be run.

1. Find a deck → open its list → check ownership → edit quantities → save → confirm coverage updates. On failed save, retain the draft and retry without double adding.
2. Review missing cards → record an acquisition → return to the deck. Confirm missing counts and collection use the same saved quantities.
3. Locate a copy → assign it to a deck → review an explicit transfer to another deck. The total owned must remain unchanged.
4. Record a loan → verify owned stays constant and available decreases → record return → verify available recovers. Returned loans must not count as active.
5. Open analysis or playtesting with the selected deck → verify title, format, and card quantities survive the transition. Keep the original saved list unchanged until explicitly saved.

Use small representative fixtures for calculation and persistence boundaries. UI screenshots alone do not verify cross-feature data consistency.

## Expressive emphasis

Use larger deck titles and champion art to establish identity. Keep source badges subordinate to the title. `DeckVisualStrip` leads with the champion when known; immutable sources continue to use `DeckPreviewCard`. Editable builds retain their own controller and show their primary navigation action explicitly.

Use independent progress bars for owned and available copies, both against the selected deck scope. Never combine these overlapping counts into a chart. Collection readiness uses shared `deckLocationSummary`; catalog gaps, failed refreshes, and reconciliation issues must not imply a deck is ready. Expand blockers into named cards with direct location links. Sideboard inclusion must change both counts together.

Use the brief `state-arrive` opacity transition for transient feedback, not layout movement. Reduced motion overrides it. Persistent warnings stay visible and text labeled. Selected pill tabs include an outline as well as a tint.

Keep local motion brief (150–220ms). Shared sheets animate entry and user dismissal while preserving modal isolation, discard protection and focus restoration; parent-driven completion can unmount immediately. Tabs and evidence fade without changing draft ownership or remounting inputs. Use `useChangeMotion` for committed quantity and forecast changes; keep exact numbers immediately visible. Card artwork uses brightness feedback on its existing action target, with no grid movement or stagger. Reduced motion removes animation and transition delays as well as duration; programmatic tab scrolling must respect it too.

Import review uses the shared sheet, tabs, named card previews, draft protection, and a persistent confirmation action. Opening a card from an import review uses a new tab so the draft stays available. Library failures retain paste as an alternative; optional favorites failures do not hide owned builds.

Goldfish keeps Draw, Next turn, Memory, and Material within reach. Its footer measures its height and reserves content and focus scrolling space. Tool sheets isolate focus and sit above the footer. The latest action is inline live feedback, not a toast for every draw.

Use `identity-surface` and the controlled accent palette for decorative deck and folder identity. Champion accents are stable across saved deck cards and headers; they do not encode game elements or readiness. Keep status colors and labels separate. Folder cover selection uses `CardResult` inside the existing editor, with a live `DeckFolderPreview`; preserve appearance when changing membership. Keep error and recovery controls in the persistent footer when an expanded picker can scroll them out of view.

Advanced Analysis groups questions by task and gives each a single entry. Related detailed models
are peer tabs under the same question, with separate-input scope stated explicitly. Keep visited
models mounted while the deck workspace remains open so switching views cannot discard drafts.
Card handoffs update the requested scenario without remounting the whole workspace. Lead calculated
results with named card artwork and concise labels distinguishing calculated odds from estimates.
Keep supporting methodology in docs/CALCULATIONS.md. Large result panels should not become sticky overlays on narrow screens.

## Card printings

Use the shared `PrintingChoices` inside the existing sheet, with explicit edition artwork,
readable set/collector labels and a persistent Apply action. Phones use artwork-and-details
rows; desktop uses a wrapping grid. Selecting an edition never implies foil/nonfoil finish.
Keep unspecified copies valid, including legacy inventory and imported lists. Collection and
binder finish is independent of printing: Unspecified finish, Nonfoil, or Foil. Existing
records remain unspecified. Wants may use Any finish; available listings identify an exact
finish pool. Show finish beside quantities in collection review, listings, and offers.
Identify finishes redistributes copies within each printing without changing owned totals or
proxies. Printing identification operates within a selected finish and preserves other finishes.

Collection **Add copies** changes ownership. **Identify existing copies** redistributes the
existing total across printing pools and preserves proxies. Keep all pools for a card in one
atomic save batch and revert that card's pending pools together. Draft saves carry expected
quantities; conflicts retain the draft for review instead of overwriting newer inventory.

Deck printings are optional, section-aware allocations saved with each owner's version, outside
canonical gameplay identity. Deck views show each selected printing directly with its allocated copy count; unspecified
copies use the default artwork. Keep section totals and gameplay identity unchanged.
Quantity reductions and partial moves must explicitly resolve affected printed copies. Ownership
counts shown by the picker are recorded inventory, not exact-printing availability or reservations.
Printing choices survive undo, drafts, version history, public copies, bookmarks and supported
share/text round-trips. Standard external exports disclose that they omit printing choices.

Deck calculator entry points start with four player questions; All calculators retains
full topic navigation. Switching questions preserves the shared deadline, play order,
card selections, and mounted detailed-model drafts. Results lead with the saved plan's
named cards and prompt only for missing role pools. Draw outcomes use labeled bars. Sensitivity
previews use concise comparisons. Previews never alter deck quantities or saved
roles. Catalog gaps and inherited roles needing review remain visible beside plan results.

Deck analysis results use draw-count and Reserve-cost bars with visible values. Natural draws and estimated extra draws retain distinct labels. Saved access comparisons name the selected cards and play order; use “Save for comparison,” not “baseline.” Do not add methodology accordions or opening-size summaries.

Deck Analysis opens on Deck Report. Use peer tabs that retain visited calculators and drafts,
with results and named card artwork before configuration. Associated-card grids wrap and show
copy counts, card-detail links, and name fallbacks; never gate their membership behind “show all.”
Combat metric selection highlights the printed-power ally pool or supported boost sources with
an outline and a Contributes label. Keep attack power distinct from direct-damage access.
Unmodeled-only damage is unavailable, not zero. Package issues show their detected enabler/payoff
or producer/consumer pools explicitly; proposed additions remain separate from selected cards.

## Browse navigation and supporting evidence

Use shared pill Tabs for peer browse views (cards, decks, archetypes, and event results), with TabPanel associations for newly migrated views. Underline tabs remain appropriate inside a focused task such as choosing an import source. Wrap long browse tab sets on phones instead of compressing controls. Controls remain at least 48px tall.

Keep promotional messages outside sticky navigation and stable for the mounted visit. Use PageHeader for signed-out feature entry points. Import entry flows use one framing surface. Shared champion relationships show exact card variants and supported family summaries first, with one inline build-evidence disclosure per relationship; observed and zero-match details remain accessible inside it. Semantic danger, warning, and success colors are explicitly defined for the site's dark surfaces regardless of operating system theme.

## Homepage discovery

Lead with Explore decks and a secondary Build a deck action; keep Collection and Deck Report
in a compact shortcut row. Returning players get their latest saved deck and a
Continue editing action before the introduction. Homepage discovery reads the bounded
`analysis/homepage.json` projection, regenerated with analysis: the latest sighting for
three distinct champions (event date descending, placement ascending to break ties), plus
three established families from different champions ordered by player count. Featured
identity cards are a preview of each family's pool, not an exact tested combo. Link to
the champion's Builds tab for full families and shared relationships. Show result dates,
visible loading/error/retry and empty states; retain navigation when data is unavailable.
Pair one featured recap and a smaller follow-up with a compact, card-led access finding on
desktop; stack on phones. Use a published game summary for the featured recap. Keep the
full report and build comparisons on their detail pages, with analysis assumptions in docs.

## Deck editing reachability

Offer section-specific plus tiles as the first and last items inside populated card
grids, with one tile for empty sections. Use an image-free card silhouette with an
Add cards label and a section-specific accessible name; use a compact row in list mode. Open search with that exact destination selected; keep
section eligibility checks and never silently reroute an addition. Keep Undo/Redo
reachable while scrolling (Builder toolbar or My Decks save bar). Routine feedback
expires after six seconds, or eight seconds with an action; pause while hovered,
focused, hidden, or running an action. Errors and explicitly persistent notices remain
until dismissed. Editor history remains available after an Undo notification expires.

## Action menus

Use `MenuDetails` for floating navigation, display, and deck action menus. Open by
click or keyboard; selecting an action or display value closes the menu. Opening
another menu, clicking outside, moving focus out, navigating, or pressing Escape
also dismisses it. Escape and selections restore focus to the trigger. Keep menu
children mounted so launched tasks retain their state; `DialogSheet` renders in
the document body so closing a parent menu cannot hide its dialog. Keep ordinary
section disclosures separate from action menus.

Run child click actions before dismissing their menu. During pointer interaction,
blur must not hide menu contents: mobile browsers can clear focus or move it
outside before delivering the click. Outside-pointer dismissal and keyboard focus
moves to a known outside target still close the menu. Resume keyboard dismissal
on keydown, including when the menu was opened by touch.

Deck detail pages keep Edit or Save copy and Playtest in the identity header, with
secondary actions in one More menu. Export deck image is a direct item in that menu;
its portaled sheet must remain mounted after menu dismissal. Embedded decklists retain
a local More menu. Verify export opening by touch and keyboard after changing menus.
Deck image exports show a PNG preview with native touch-and-hold image actions
available, plus a named PNG download. Offer native file sharing only when the
browser reports support for that PNG file. Keep the preview available after a
share cancellation or failure; only report actual errors, and never claim that
opening the share sheet saved the image to Photos.
Include the saved deck title and, when known, its owner's display name or the
recorded tournament player's name in the PNG header. Wrap long names before the
card sections. Do not attribute grouped tournament builds to a single player.

## Collection shortcuts

Use the collection's existing Select mode for bulk playset completion. Stage only missing
physical copies and preserve printings, finishes, proxies, filters, and selected cards.
Keep Save quantities directly available; reviewing ordinary additions is optional.
Missing-card acquisition stays in its current view and keeps acquired cards visible with
an Owned or Added to draft label. Deck acquisitions save through the existing retryable
ownership operation; collection acquisitions join the parent quantity draft.
Saved deck cards expose Edit deck and Playtest before secondary details. Edit opens the
existing editor and retains its draft-resume behavior; Playtest carries the saved title,
format, deck identifier, and full list.

## Artist identity aliases

Curated spelling variants share one directory entry and combined card gallery while preserving every original printing credit. Former artist URLs continue to resolve through explicit slug aliases. Search matches all credited spellings. Merge case or spacing variants deliberately; ambiguous names require identity evidence or user confirmation.

Studio artist pages show a responsive grid of credited artists with portraits or initials and card counts when the catalog is available. Each artist links to their own gallery and back to the studio. Relationships are explicit curated catalog associations, not claims of current employment. Studio artwork counts continue to describe the studio’s own credited gallery.

Studio logos may use contained portrait images with padding to preserve their complete mark. Transparent portraits use the avatar surface behind the image so fallback initials do not show through.

User-selected champion avatars may frame an original card image within the portrait circle. Preserve the original file and record its card source and representative-image status in discovery notes. The avatar does not change artist credit attribution.

Wide artist images may specify an explicit portrait focal position to keep the subject visible within the circular avatar. Preserve the original downloaded image.

Supplied portrait screenshots may specify a CSS scale to exclude surrounding screenshot borders while preserving the original image file.

Artist names may use semantic ruby annotations in the directory, profile heading, and studio member list. Curate readings explicitly: prefer artist-confirmed pronunciation, then standard Mandarin pinyin for clearly Chinese names. Never infer a Japanese name reading from kanji or a romanized handle alone. Keep pronunciation separate from identity aliases and raw credits. Search accepts pronunciation with or without Latin tone marks.

Scope each artist pronunciation to an explicit nativeText substring. Latin studio prefixes, handles, and suffixes remain outside the ruby element, and reading text excludes those Latin portions. A display variant without that substring falls back to the plain name.

When the user authorizes tentative readings, retain estimated provenance in curated metadata and research records. Per user preference, pronunciation labels do not display question marks. Replace estimates with artist-confirmed readings when available. Tentative pronunciation does not establish an account identity or alias.

Artist pronunciation annotations target English speakers: display Japanese readings in romaji (ja-Latn), with macrons for long vowels, and Chinese fallbacks in pinyin. Preserve native-script-only ruby scope. Search ignores Latin diacritics.

## Collection category goals

Collection Progress offers Set, Rarity, Artist, Champion and Keyword groups with card previews,
readable names and separate progress bars. Multiple category goals can be pinned to the signed-in account.
Artist and rarity goals require matching catalog printings; set goals offer any-printing card
coverage or each matching printing. Champion groups include champion cards only. Show saved
ownership separately from draft changes, and Needs identification when unknown printing pools
might cover missing editions. Use the existing collection card sheet for acquisitions and
identification; preserve parent quantity drafts when switching Cards/Progress or goal filters.

Use Filter goal for optional category combinations, with one selection per additional category. Apply changes to the current view and preserve quantity drafts. Show selected filter names on details and pinned goals. Pinning a combination creates a separate goal; existing pins retain their scope. Empty combinations offer a clear no-match state.

Account goal saves preserve prior pins until confirmed and offer retry on failure. Offer an explicit import for legacy device goals, retaining the device data until the account save succeeds. Refresh account goals when the window regains focus.

### Profile favorite artists and sets

Edit profile offers up to six curated artist identities and six expansion set families. Search and removal controls edit the same protected draft as cards and decks; Save profile persists the complete showcase atomically with revision conflict and retry handling. Favorites are catalog references, not user-authored labels. Public profiles link selected artists to their galleries and sets to card browsing, omit empty sections, and retain existing profile visibility rules. First and Alter editions share a set-family choice. No database migration is needed.

The profile artist picker and directory share curated credit/reading search. Basic Latin
letters match tone marks and macrons; spaces and punctuation are optional. A save response
that drops artist or set favorites keeps the local draft and reports an error, retaining the
returned revision for retry instead of announcing success.

Merchandise collection uses individual verified items as the progress denominator. Manufacturer product photos must be distinct from bundle overviews, and sleeve quantities must show the pack size. Bundle overview images must be labeled as overviews; owning one component never implies a full bundle. Merchandise releases are distinct from card sets. Saved progress excludes drafts, and unknown product identities stay outside totals. Quantity drafts survive view changes and failed saves. An unconfirmed save must be retried before editing; a conflict retains edits while loading newer saved quantities for explicit review and resubmission.

## Printable deck proxies

Keep Print proxies beside Export deck image. Snapshot the deck when the sheet opens,
show named card previews and copy/page counts, and preserve selected printings. Include
main and material by default with opt-in sideboard; exclude maybeboard and other sections.
Offer Letter and A4 PDFs with nine 63 × 88 mm cards per page, one placement per copy,
external cutting guides and a 20 mm scale check. Keep Actual size / 100% printing guidance
beside Download PDF. Missing artwork blocks download with named errors and a retry that
refreshes both the PDF and preview. Cancel pending work and release object URLs on dismissal.

Deck Analysis Matchups uses a dedicated, always-open overview: a named historical archetype
summary followed by champion-art matchup cards with large win rates and recorded game counts.
Rates describe the matched archetype, not a prediction for the exact current list. No card-impact
bonuses are added together, and no current-list delta is displayed without a validated model.
Opponent archetype names remain visible because multiple builds can share a champion. Missing
art keeps the champion name. Loading, failed fetches with retry, and genuinely empty matchup
results are distinct. Detected card interactions appear openly as card-art groups; the Analysis
view does not inherit Builder disclosures, per-card impact tables, or empty nearest-deck controls.

## Store browsing

Lead with search and Near me; keep optional filters in DialogSheet with removable active
filters outside it. Published schedules use curated review dates, source links and
store-local time summaries; inferred recurrence remains labeled as expected dates.
Never create booked events from a published schedule. Preserve query filters and the
browsing position when returning from store details. Cluster map markers at wide zooms,
link selections to visible result cards, and keep unmapped matches in a separately
labeled group when distance filtering cannot place them. User location coordinates remain
transient page state and are never placed in URLs or persistent storage.

Store browse controls share a wrapping row with the mobile List/Map tabs. Show Clear all
next to active filter chips. Cards lead with name/distance, published schedule, address
and Directions/Website actions; the name opens details. Keep review dates and recorded
activity in details, and show the time-zone note once above results. Desktop uses a
40/60 list/map split with a viewport-height map; mobile uses a short map and a compact
selected-store summary with Directions below it. Preserve 48px controls while compacting.

Fixture analytics opens on automatic Deck report and Comparison report findings.
Show named cards, conditional checkpoints and access odds before optional inputs.
Version reports put changed findings first and retain unchanged findings below.
Keep Adjust scenario in the separate Calculators view using DialogSheet; retain parent-owned adjustments on dismissal.
Keep selected champions and scenario conditions visible with the results. Conditional
checkpoints are never labeled expected performance or an affordable play sequence.

## Statistical reports illustrated with cards

Deck reports lead with one statistical question, directly labeled results, then
associated card artwork and names. Show 7/10/15/20 cards-seen checkpoints together;
no card selection or scenario adjustment is required. Separate draw access from
conditional output. Use paired access dots for version changes and same-model
percentile intervals for damage. Keep a shared scale, text values, and visible
coverage status. Do not encode numerical magnitudes with card artwork size.

Acceptance tasks: identify the effect of a fourth copy; distinguish drawn potential
from resolved damage; identify included cards; compare a 60-card and larger library.
Validate against known-answer calculations, then assess player accuracy and time
against a plain table. Automated checks cannot establish player comprehension.

## Include and exclude filters

Shared facet controls offer explicit Include and Exclude buttons; selecting one replaces the opposite choice. Clicking the active choice removes it. Searchable facets find options without applying a choice merely from typing. Active chips use the word Exclude, remain visible outside the card filter sheet, and remove one selection at a time.

The query and visual picker edit the same state. Supported query fields are `class`, `type`, `subtype`, `element`, `set`, `edition`, `rarity`, and `tag` where that view has the corresponding data. Prefix a field with `-` to exclude it, such as `-subtype:harmony`; quote values containing spaces. Plain text retains name/rules phrase matching in card browsers. Search/Enter applies the query; malformed or conflicting terms leave the previous results intact and show an inline error. Deck-content queries use explicit fields; named deck cards are selected separately. Card browsers also support `name:` (`n:`), `effect:` (`o:`, `oracle:`, `text:`), and `artist:` (`a:`). `t:`, `s:`/`e:`, and `r:` alias type, set family, and rarity; `edition:` remains the exact printing-set filter. Repeated text clauses must all match; `-` excludes a text clause or bare term. `!"Card name"` matches an exact name, case-insensitively. Name and effect searches include reverse faces; artist clauses share the eligible printing with set, edition, rarity, and the artist picker. Text syntax stays in the query when facet chips or pickers change and when URLs are saved. Quoted values support escaped quotes and backslashes. Card search supports case-insensitive `AND`, `OR`, `NOT`, nested parentheses, and `-(...)`. AND (including adjacency) binds before OR. Adjacent flat facet choices retain their existing any-of semantics: `type:ally type:action` matches either; `subtype:harmony AND subtype:melody` requires both. Boolean groups stay in the query rather than becoming independent chips; picker filters apply to the entire expression, and formatting groups the expression before appending facets. Unsupported facets inside groups are still rejected in views without that data. Deck-content queries remain facet-only.

Numeric comparisons support `:`, `=`, `!=`, `<`, `<=`, `>`, and `>=` against finite numbers. GA fields are `memory` (`mem`, `cost_memory`), `reserve` (`res`, `cost_reserve`), `power` (`pow`), `life` (`hp`), `level` (`lv`), and `durability` (`dur`). Colon means equality. For example, `(type:ally OR type:action) reserve<=3 power>=2`. Missing stats and negative catalog sentinels for variable values never satisfy comparisons, including `!=`; negating a comparison includes those nonmatches. Stats use the main card's printed values, not gameplay modifications. Numeric field-to-field comparisons, generic mana costs, regex, incomplete quotes, and unknown fields are rejected. Quote literal text containing reserved syntax. Searches are limited to 512 Boolean tokens and 64 nested groups.

Card Stats and shared deck-editor card results use the same catalog query evaluator. Stats searches apply with Search/Enter and retain the previous query on errors; tournament, minimum-deck, and sorting controls remain independent. Name-only entries without catalog records support plain and scoped name searches. Unknown effect, printing, facet, and numeric predicates remain unknown even under NOT; a known name branch can still satisfy OR. Tags require a view with tag data and are unavailable in Card Stats.

Multiple positive choices in a facet match any; separate facets combine. Exclusions veto any matching value. Deck identity element filters retain their existing all-positive-values semantics. Deck-content exclusions apply to the entire main-plus-material card pool, and do not contribute to relevance scores. Edition/set/rarity restrictions in card browsers must match the same eligible printing; another eligible printing keeps the card visible. Community tags are card-level across printings, so excluding a tag removes any card with that tag.

Facet values serialize with a leading minus for exclusions. Cards, Collection, Quick Buy, and tournament deck-content filters retain their selections in the URL, preserve unrelated navigation parameters, and restore on Back/Forward. Collection and Quick Buy use separate parameter prefixes. Builder retains filters in its existing browser controller while mounted.

## Reports and calculators

Deck Report is the default automatic view; Calculators owns card selections, deadlines,
play order, board assumptions and scenario profiles. Reports receive deck and catalog
inputs only, never calculator state. Use fixed 7/10/15/20 cards-seen checkpoints; retain
conditional-output and coverage labels. Metric highlighting and composition navigation
inspect existing results without changing their assumptions. Ally-power checkpoints
use the existing deterministic model with Musicbox replay disabled; they show sampled
mean potential, not expected resolved combat damage.

Explore in calculator carries the deck and named card into the calculator. Keep visited
tools mounted so their drafts survive returning to the report. Scenario setup belongs
inside Calculators. Deck comparisons default to Comparison Report; Calculators retains
probability controls, adjustable opponent/version scenarios and the all-allies ceiling.
Report and calculator comparisons mount independently, preventing scenario changes from
altering automatic findings. Existing summary, table, forecasts and matchup URLs remain valid.


### Archetype reports

Archetype detail opens on Report: composition intervals, card-illustrated inclusion and copy
counts, then fixed draw checkpoints. No configuration is required. Main and Material remain
separate. Available-list and unresolved-card status stay visible; optional expansion reveals
more observed cards without changing the calculation. Overview, Decks, and Evolution remain
separate tabs. New-release candidates show their own edition prefix/date because the candidate
pool can include both the latest main set and newer Alter editions.

### Deck decision findings and opt-in suggestions

The automatic report leads with three numeric summary tiles and reviewed package
presence outcomes. Keep sections card-and-number led: short headings, compact status
labels, and no explanatory paragraphs. Testing priorities use short chips. Package art identifies the full reviewed pool, current Main/Material
copies, and missing members. Comparable exact lists and matchup evidence remain
inspectable without changing calculator assumptions. Reference differences expand
inline from six cards; historical candidates retain sample scope.

Suggestions begin only after “Suggest improvements”. Goal, required matchup context,
optional quantity locks and a package-access lock belong to that flow. Each candidate
shows exact cut/add art and opens a DialogSheet comparison. Apply is explicit and saves
a local draft; restore original remains available and survives reload. Account decks
are unchanged. Storage failure keeps the preview and reports the error. No generic
strength score or automatic deck mutation is permitted.

Compact card pickers, collection controls, profiles, binder searches, and deck-analysis card pools use the same GA query semantics. They filter live, show linked inline syntax errors, and never change selected cards while editing a query. Their eligible pools, ordering, quantities, ownership and destination restrictions remain independent. These differ from the explicit Search/Enter flow in the main browser and deck editor. The editor also supports exact `edition:` printing sets alongside set families. Artist and tag printing galleries evaluate printing predicates against each displayed edition while retaining reverse-face text; tag predicates retain their established card-level semantics. Spoilers retain broad bare-text matching for class, type and element words, but use the shared Search/Enter draft to preserve cursor placement. Their include/exclude pickers live in a filter sheet with active query chips outside; Group by and Sort are independent beside the results. Spoilers default to an ungrouped newest-first gallery; Set grouping uses the revealed printing and keeps newest-updated sets first. Query, set, sort, and grouping survive navigation in the URL. Searches for deck titles, artists, tag names, strategies and packages remain their own text searches.

## Deck search

Deck searches share Champion and Cards controls. Champion selects a family;
requiring an exact champion card uses Includes cards. All selected names must occur
in the same list's Main + Material; Pantheon archives additionally include their
explicit Boon zone. Sideboards and referenced tokens do not qualify. Printings share
card identity. Preserve existing include/exclude URL filters and keep selected card
art and names outside advanced filter sheets. The picker uses CardResult and explicit
selection; typing never applies a card requirement. Unknown membership cannot qualify.

Browse Decks puts search first, then Cards and Filters. Use one bounded active-filter
summary with removable labels, card thumbnails, and an inline “+N more” expansion;
keep card names and include/exclude status visible. Browse has one Clear all action.
Category resets belong inside the picker. Selected cards remain available while searching
in that picker. Put sorting beside the result count; primary order, second choice, and
priority share a Sort sheet. Filtering and ordering apply immediately without a save step.
Preserve comparison selections and existing URL state when rearranging these controls.

Search applies before pagination and retains source, format, folder and selected decks.
Library and scoped searches use deck-search- URL parameters; Browse Decks retains its
existing champion and content-card parameters. Card-detail and champion-detail links
open scoped Browse Decks. Shared summaries expose only published Main + Material
membership, never private drafts. Loading and unavailable sources retain filters and
provide retry through source status.

## Banlist

Default to Standard and the reviewed official B&R list, including seasonal bans.
Catalog zero-copy limits alone do not identify balance bans: keep other unavailable
cards in a separate view without guessing their restriction reason. Preserve format,
view, and card-name search in the URL. Show only the selected format's status, retain
announced card names while artwork loads or fails, and link the dated official review.
The list-effective date describes the reviewed B&R, not each card's original ban date.
Maintain `features/cards/banlistData.ts` after official announcements; update names,
season labels, effective date, sources, and last-verified date together. Never advance
the verification date just because the catalog synced.

## Deck section headings

Shared read-only deck views use prominent sentence-case section headings, visible copy
counts (distinct types for Tokens), a divider, and the shared chevron. The full header
is a minimum-48px button with expanded state and a linked content region. Main and
Material start open; Sideboard and Tokens start closed. Sections toggle independently,
retain their mounted content, and preserve expansion while switching visual/detailed
views or display settings within the current viewer. Empty sections remain omitted.
Prices stay visible in the header when enabled. Collapse does not alter deck contents,
exports, ownership calculations, or editing drafts.

## Browse deck comparison

Browse results expose an independent Compare checkbox with a Selected label and outline.
One selection spans All Decks, source filters, and Most Played, and persists in this tab's
session storage across navigation and reloads. Filtering never removes selected decks.
The bottom tray shows removable deck labels and a Compare selected action, enabled at two
decks. Additional selections open the shared sheet so the tray stays compact. Reserve its
measured height and focus scroll padding; move it into document flow while the keyboard is open.

Resolve every selected list before navigating; a failed source retains the whole selection
with a named error and retry. Comparison opens Cards on differences and retains an explicit
return to Browse with its filters. Shared decks use the published list and format; tournament
lists keep their actual sections. Most Played selections represent exact Main + Material only,
explicitly labeled, and never borrow a sideboard from an arbitrary player.
Comparison handoffs use a tab-local session token in the URL as well as navigation state.
The token restores exact lists after static-host redirects on refresh; comparison edits update
that snapshot without changing the Browse selection. Share uses the existing portable share link,
not the tab-local token. Blocked storage keeps navigation available and shows a refresh warning.
The selected-decks summary on the comparison page scrolls normally with the page; it is not sticky.

### Baseline-free comparison report

Comparison Report treats every selected deck equally. Automatic paid-model results lead:
absolute turn-5 ranges or readiness percentages with turn 3 visible, labeled deck rows,
shared scales within each metric, and each deck's contributing card art. Readiness and
capacity share one panel. Keep supported zero and unchanged outcomes; missing lists,
missing card data, empty libraries and unsupported models remain distinct from zero.
Draw, Tonoris resource savings/token power, paid spell scenarios, independent defense
windows, and graveyard return/replay retain their existing shared model policies.
No setup or baseline selection is required. Preserve generic effect/combat access below.

The named-card draw explorer lives in Calculators: Main-library access at 7/10/15/20
cards seen, including the two-outcome view. Its selections survive tab switches.
The report retains optional two-deck card inspection: Shared core, Different quantities,
and Distinctive cards, with Main and Material separate and actual copy counts visible.
Sideboards do not feed the automatic forecasts. Summary and Calculators retain their
baseline behavior; report forecasts do not inherit calculator settings.

## Deck display arrangement

Finished deck views share browser-persisted grouping, sorting, and visual sizing. Group by deck
location, set family, element, exact type combination, or no groups. Non-location groups retain
location labels; tokens remain separate. Set grouping uses allocated editions and the earliest
catalog release for unspecified copies, without changing saved quantities or printings.
Sort within each group by deck order, name, numeric cost, quantity, or cheapest available unit
price. Missing prices and nonnumeric costs sort last; zero is a known value. Price sorting loads
quotes and keeps pricing visible, including refresh status and retry. The one-card-per-row visual
layout places artwork beside a linked name and stats at both mobile and desktop widths.

## Deck presentation controls

Keep page navigation separate from the Deck tab's Grid / Rows / List selector and
Customize action. Customize uses DialogSheet with Arrange, Appearance (grid only),
and Show groups. Preferences apply immediately and persist; Done dismisses without
a save or discard step. Keep collection tasks outside display customization. Preserve
existing tab URL keys and mounted drafts when changing visible labels.

## Collected builds

Browse integrates anonymous collected builds with a Collected source filter. Only generated
catalog-based champion names, format, exact card quantities and earliest collection dates enter
the browse projection; never copy imported titles, authors, profile links or descriptions.
Merge Main + Material identities within a format and retain distinct exact section/sideboard
variants. Variant selection flows into saves, analysis, comparison and playtesting. Collection
dates describe discovery, not source publication. Keep verified tournament sightings separate;
builds with tournament sightings are excluded from collected browse results and represented
by tournament results in All Decks. Collection frequency is neither a player count nor a performance or Most Played signal.
Shared publications keep their owner credit; matching collected variants remain linked from
the shared result. Older account servers without quantity signatures leave those results
separate rather than guessing identity from a card-name set.

Basic deck Stats default to Main, with Material and Sideboard kept separate. Tapping a cost
or breakdown bar reveals its exact card pool inline, with artwork, readable names and quantities.
Clear restores focus to the originating bar. Section changes clear local drill-downs; quantity
edits recalculate membership. Keep unknown card data visible and printed conditional resources
separate from unconditional copies. Do not infer playability from printed cost bars.

Deck Basics card access groups names with identical quantities. Rows expose one-copy
access and two-or-more-copy exposure together; the row expands named, linked card art
and fixed-size copy-count scenarios. Cards-seen checkpoints update both measures and
scenario deltas. Native buttons/selects retain keyboard access and 48px targets; section
changes clear the local expansion. Main-only probabilities must not appear on Material
or Sideboard. This view has no deck mutation or automatic recommendation action.

Verification (2026-10-29): access report checked at 390×844 and 1280×900, including
collapsed/expanded rows, keyboard Space, checkpoint changes, Material isolation,
empty Sideboard, section-reset behavior, and 48px controls with no page overflow.
Nine calculation/section tests and app/shared type checks passed. Lint retained seven
existing Fast Refresh warnings. Network-failure injection and browser text zoom were
not exercised; this slice adds no network request.

Observed copy counts accompany Main stats. Card art and names precede exact quantity
bars, including the zero-copy bucket. Show the published build, historical date range,
unique-list and sighting counts, and missing-list status. Six cards appear initially;
Show all expands in place. Unmatched, ambiguous, sparse and unsupported cohorts retain
short explicit states. Fetch failures provide Retry; cached data remains labeled with
its historical coverage. No global quantity win-rate substitution is allowed.

Basic composition, costs and keyword counts now live in Stats. Analysis's Card traits
view retains additional rarity, power and damage characteristics. Analysis access uses
the same compact component and shared probabilities as Stats, preserving per-card
calculator actions. The standalone analysis report no longer repeats its access report
above Deck Stats, and forwards those calculator actions through Stats instead.

Quantity-evidence verification (2026-10-29): real Lorraine report reconciled to 416
unique other lists / 489 sightings. Mobile 390×844 and desktop 1280×900 showed no
horizontal overflow; links and expansion controls met 48px targets. Keyboard Show all
expanded 6→21 cards and collapsed again. Calculator handoff retained Fluffy Shopkeep
and two copies, and Card traits retained the additional charts. Browser loading,
partial coverage, unmatched and Pantheon states were checked. Sparse, ambiguous,
invalid and duplicate-cohort cases are covered by calculation tests; forced network
failure/retry, text zoom, and signed-in saved-deck flows were not browser-tested.

## Tournament player pages

Player profiles open on recent results: format-specific win percentages and match counts,
with champion artwork identifying builds and opponents. Use a common 0–100% bar scale;
card size does not encode performance. Keep the period and event scope visible once.
The compact identity header retains all-time rating and W–L–T; rating history and
milestones follow recent results. Cards, Opponents, Events, and Judged are peer views.
Preserve event filters and card expansions when switching tabs; link tabs through the URL.

The Cards view uses all-time public-deck inclusion within the selected champion and
format (decks containing a card divided by matching available public decks for that player),
split by Main, Material, and Sideboard. Show percentages, counts, artwork and names together.
Start with six cards per section and allow expansion.
Do not mix this denominator with recent match results. Rankings stay ordered by rating and
use wrapping rows on phones, with all-time record separate from recent Standard wins.
Use explicit provisional labels and loading, unavailable, retry and empty states.

Player event previews use compact result rows rather than the event-wide preview.
Join the public-deck index by player and event: show that player's champion, placement,
field size and W–L–T, never the event winner's identity. Keep unavailable results explicit;
an event having decklists does not prove this player's deck is public. Known public decks
expand inline with a shared disclosure indicator and retryable loading. The event title
opens the event focused on that player. Keep event field composition and venue detail on
the event page, and avoid fetching every event's full decklists to render collapsed rows.

## Metagame card usage

Competition → Metagame opens on the latest published 90 days of Standard. Show card
identities, inclusion percentages, registration counts and average copies together,
with a shared 0–100% scale. Main, Material and Sideboard stay separate; sideboard
figures describe registrations, not sideboarding actions. Format, period, champion and
section survive URL navigation/reload. Empty sideboards stay in the inclusion denominator.
Keep missing-list counts and retryable source status visible. Load more cards inline.
Calculation definitions are in `docs/METAGAME_CALCULATIONS.md`.

Player Cards now includes champion-specific Card patterns, defaulting automatically to
the most-played Standard champion. Most played and First seen share section tabs and
card identities; usage covers all available history, while First seen uses a labeled
90-day window. Each dated observation links to the player's event. Keep public-list
scope and missing-list counts visible. Persist champion, format and section in distinct
URL parameters; retain expanded card lists when switching profile tabs. Fetch the card
index only after Cards is visited. Preserve the all-time champion overview above it.

Player Cards adds Recent changes and Signature choices below usage and first appearances. Both show up to six named card images with paired percentage bars on a shared 0–100 scale and visible sample counts. Recent changes uses adjacent 90-day periods; signature choices uses other players on the same champion and format. Insufficient history shows available versus required deck counts. Existing format/champion/section controls scope every report together, without additional setup.

## Deck workbench

Lead with the editable deck: champion-led card artwork, a compact tap-to-rename title, format, save status and Save.
Keep Deck and Stats as peer views; preserve deck edits and visited statistics controls when
switching views. Show artwork, linked names and quantity controls on each card. On phones and in Rows, place controls beside the artwork; larger Card art grids keep quantities on one horizontal row. Use one
Actions sheet for moves, removal and printing choices. Keep one Add action per section;
empty optional sections use compact Add buttons. Suggestions opens optional card suggestions
or cheaper replacements, each requiring explicit acceptance. Do not repeat introductory
instructions, card-stat disclosures, methodology or missing-build notices in the editing flow.
Keep construction problems and save/recovery failures actionable and visible.

Workbench verification (2026-10-30): checked initial loading/empty browsing, imported draft,
rename, keyboard tab navigation, retained Stats section, card action sheets, partial moves,
quantity changes and Undo. Checked 360/390px mobile and 1280px desktop, both display layouts,
48px controls and no page overflow. Seven existing deck-editing tests pass. Signed-in saves,
forced network failures, text zoom and on-screen keyboard behavior were not exercised.

## Page width and collection views

Use PageLayout width="fluid" for card/deck browsing, deck details, comparison, building,
and analysis workspaces. Shared gutters are 16px on phones, 24px on tablets, and 32px
on desktop. Keep account forms and prose pages on bounded widths; constrain individual
reading blocks rather than the entire workspace. Loading, empty and error states use
the same page width as the loaded content.

Collections add columns using available container width rather than stretching a fixed
number of cards. Use CardLayoutControls for Grid / Rows / List. Compatible catalog and
deck surfaces share useDecklistDisplayPrefs so layout and grid density survive navigation.
Card browsing and spoilers use shared Large / Medium / Compact size buttons with pressed states and 48px targets. Their responsive minimum card widths are 12rem / 9rem / 6rem; retain the shared saved preference and readable names at every size.
Preserve catalog filtering and deck-specific grouping/sorting in their feature controllers.
Use fullScreen DialogSheet for expanded card/deck views, with controls outside the scrolling
results, readable names, keyboard dismissal and focus restoration. Small screens may scroll;
never shrink controls or names simply to fit everything into one screen.

Player card patterns offers All champions alongside individual champions. Main, Material,
and Sideboard remain peer sections; Sideboard shows how many public decks contain cards.
Champion-specific Unique choices leads with artwork and brief usage counts, compared with
other players' public decks for that champion. Show the peer sample and missing-list count;
keep the definition in calculation docs. Never claim uniqueness when no peer lists exist.

Player card scope verification (2026-10-30): checked 390px and 1280px layouts,
48px report controls, no horizontal overflow, keyboard section navigation, expanded
usage lists, all-champion sideboards, and empty format/unique-choice states. Six report
fixtures pass, including cross-section uniqueness and empty-sideboard denominators.
Forced source failures, text zoom, and populated unique-card UI were not exercised.

Player card follow-up verification (2026-10-30): populated unique choices checked on
player 1005 / Silvie at 390px and 1280px, with linked artwork, names, usage counts and
no page overflow. An isolated local harness using the production published-data hooks
and status component verified first-load failure → Retry → results, and cached results
surviving a failed refresh → Retry; the selected filter stayed intact. The harness used
its own cache key and temporary endpoints, without changing production datasets. Full
app typechecking now passes. Text zoom and live deployment remain unverified.

## Broadcast match recaps

Match timelines lead with player names, representative champion art, and the recorded
result. Use one quiet Broadcast recap label; keep methodology on its own page, without
warning panels or explanatory accordions. Search and event/champion filters live in the
URL. Preserve the supplied result and uncertainty; never derive a match score from the
subset of games shown on broadcast.

Games are peer tabs with URL-backed selection and visible winner labels. Use a single
reading column on phones and a compact game navigator on desktop. Show named, linked
CardArtTile artwork for mentioned cards, with text fallbacks. Sideboard commentary sits
before its game; Cards discussed does not assert that every mentioned card was boarded
in. Keep predictions explicit in the source text. Approximate life remains labeled.
Decklists retain their own view and player selection across tab changes; roster correction
uses DialogSheet. Do not infer champion identity from ambiguous multi-champion descriptions.

Recap verification (2026-10-31): checked 360/390px mobile and 1280px desktop,
search/empty results, champion-art fallbacks, game selection with arrow keys, 48px game
controls, URL state, decklist loading, and the roster sheet's empty search/dismissal.
No horizontal overflow in the checked views. App typechecking and lint pass (existing
warnings elsewhere). Forced network failure/retry, text zoom and on-screen keyboards
were not browser-tested. Transcript corrections remain separate from this UI change.

Broadcast corrections (2026-10-31): unverified player identities and stage-specific
lists must not auto-attach an event decklist or offer a player override in that recap.
Keep event browsing available separately. Unknown game outcomes use “Outcome unconfirmed”;
never infer winners from an official match score or incomplete broadcast coverage.
Sideboard notes may describe Both players. Original disputed wording is retained in
`BROADCAST_REVIEW_2026-10-31.json`, outside the public recap payload, for source follow-up.

Correction verification: four corpus/regression tests cover all 110 recaps, including
canonical mentions and manifest freshness. App/shared typechecks and focused lint pass.
Checked unavailable Swiss lists, loading, Both players notes, unknown outcomes, keyboard
game navigation, URL selection, 48px controls, and overflow at 360/390px and 1280px.
Forced network errors, text zoom and on-screen keyboards were not retested.

Match search uses opposing champion portraits with a visible VS, player names and the
recorded result. Show each named champion once per side (deduplicating levels), with
readable names and wrapping portraits. Champion filters include every named champion
in mixed builds; recap detail portraits link to their card pages. Keep deck labels
intact across slashes and retain a text fallback when the catalog has no match.

Portrait verification (2026-10-31): checked 360/390px mobile and 1280px desktop,
paired champion identities, Merlin filtering, empty search and clearing filters,
keyboard result focus, 48px controls and no horizontal overflow. App typecheck,
focused lint and 32 timeline tests pass. Forced network failure, text zoom and
on-screen keyboard behavior were not retested.

## Tournament maps in Match Timelines

Group broadcasts by official event ID, combining Swiss and Top Cut coverage. In the Timeline tab, open the
latest matching event, with a dated event selector, field size and recap count. Swiss
and Top Cut are peer URL-backed tabs. Use official pairing scores in the tournament
map and retain broadcast result wording on recap pages. Label the map “Official results”
and distinguish “Broadcast recap” from “Result only”; never derive a bracket from a
subset of broadcast games.

Top Cut opens on the last three rounds. Desktop shows one verified branch of at most
three rounds, with section selection for larger cuts. Draw connectors only from a
unique official winner ID to the immediately following round. Bronze matches stay
outside the championship branch. Phones show one round at a time with Previous/Next
and explicit advancement actions. Swiss shows one round, twelve matches per page.
Player search highlights that player's actual matches, including losses, without
extending their path through an opponent's later wins. Champion/card filtering only
uses known broadcast identities; result-only matches do not acquire inferred decks.
Keep every named champion visible in a matched recap's portrait row.

Tournament-map verification (2026-10-31): checked 390px mobile and 1280px desktop,
48px controls and no horizontal overflow, round navigation, advancement focus restoration,
keyboard stage switching, Swiss pagination, mixed-champion search, empty search/recovery,
and URL state. Worlds shows six verified advancement edges and a separate bronze match;
TheRainGoddess highlights stop before the championship final. All 36 timeline tests,
app/shared typechecks and focused lint pass. Larger-cut windows have synthetic coverage;
forced network failure/retry, text zoom and on-screen keyboard behavior were not exercised.

Tournament portrait fallback: use the player's public Material-deck spirit when no
named champion is available. Keep the spirit name visible and link result-only portraits
to card details. Prefer explicit stage lists; never guess a spirit from the deck's element
or substitute another stage's list where stage-specific evidence is required.

Spirit fallback verification (2026-10-31): checked Las Vegas Top Cut at 390px and
1280px, readable spirit names, keyboard card links, 48px targets, round navigation
and no horizontal overflow. App/shared typechecks, focused lint and 39 timeline tests
pass, including private/conflicting lists and Swiss-stage isolation. Forced image/network
failures, text zoom and on-screen keyboard behavior were not retested.

Match Timelines defaults to Results: all broadcast recap cards grouped by event ID,
with each event named once, newer events first and rounds in order. Keep the portrait
VS layout, original recap result and spirit fallback. Timeline is a separate peer tab
containing the official bracket and Swiss round browser. The view uses `view=timeline`;
search, champion, event and bracket navigation state survive tab switching. Results
remain available when tournament-map metadata is unavailable.

Results/tab verification (2026-10-31): checked 390px mobile and 1280px desktop,
portrait VS cards, event headings, keyboard tab switching, search preservation, saved
round restoration, empty search/recovery, 48px controls and overflow. Grouping fixtures
retain all 110 recaps across 11 events, including metadata-unavailable fallback. Forced
network failure/retry, text zoom and on-screen keyboard behavior were not retested.
App typecheck, focused lint and 11 grouping/champion/tournament tests passed.

Event discovery uses location-led cards and region chips, with a searchable `DialogSheet` grouped by season. Keep the selected event visible on phones and preserve its URL selection between Results and Timeline. Prefer event venue evidence over organizer addresses; retain regional or event-name labels when the city is unknown.


### Unreleased cards and Song decks

The Deck Workbench includes spoiler cards in browsing by default, with a concise
Preview label and an “Include spoiler cards” toggle. Honor an explicit choice to
hide them for the session. Selected previews remain in a restored draft when browsing is off; preview records never enter the official
catalog or tournament statistics. Official catalog records replace matching
previews in full, including art, rules, costs, and printing IDs. If a final name
changes, add its exact name to the preview record's `aliases`; do not fuzzy-match
different cards. The workbench migrates selections and printing keys to that name.

Only level 1 Casella in Material unlocks adding Songs. Existing Songs remain
editable when the unlocking card is removed. Song is an optional persisted
decklist section, carried through versions, text, workspace, and share links.
It does not contribute to the main/material statistical identity.

Deploy the account service with Song support before the frontend. Its health
capability prevents new clients from saving Songs through an older service that
would discard them. Preview cards without official art cannot be exported to TTS.
After official cards arrive, verify the catalog match and a saved-deck round trip.

## Search filters

Card, deck, and builder searches use the shared FilterPanel and FilterGroup controls. Each group starts collapsed on mobile and desktop and remains keyboard-toggleable. Set search matches names and abbreviations (for example PRD or CBL). Use searchSetFamily/searchSetPrefix to group related starter decks, event packs, and other set products into one search choice; exact printing and collection identities remain separate.

## Life tracker and empty deck creation

Life Tracker lives under Tools at `/life-tracker`. Two labeled player panels start
at zero, with independent +1/−1 controls and a floor of zero. Keep the panels stacked at all widths and rotate the top player’s entire panel
180° so players facing each other can read their own total and controls. Totals
are session-only; no setup or account is needed.

My Decks → Add deck offers Start empty deck (Resume deck draft when one exists),
opening `/decks/new` directly in the shared card editor. Keep title, format, cards,
printings and maybeboard in a local draft until the first successful account save.
No champion or recommendation setup is required. Empty drafts remain local; account
saves require a Main or Material card. The first save continues in the saved deck's
editor. Failed saves and differing duplicate builds preserve the draft. Creation
retries must not overwrite an existing owner's maybeboard.

Verification (2026-11-02): checked 360/390px and 1280px layouts, independent life
controls and the zero floor, keyboard activation/tab navigation, card search,
quantity edits, split section moves, undo/redo, refresh recovery, failed saves, and
first-save → saved-deck editing with an isolated local account. Visible editor
controls meet 48px targets; no horizontal page overflow in checked views. App and
account-service typechecks, app lint (existing warnings), and focused draft/editing/
persistence tests pass. Native phone keyboard behavior and production deployment
were not exercised.

Opposing-player follow-up: checked the 180° top panel and upright bottom panel at
390px and 1280px, independent increments, keyboard activation, 80px-high controls,
and no horizontal overflow. Focused lint passes. Native phone keyboard behavior
remains untested.

## Combining package findings

Admin → Research supports selecting findings across filters, source reports and pagination.
Combine selected opens a new editorial draft containing the union of their full card pools,
with each card included once per explicit section. Main and Sideboard lines start at four
copies; Material lines start at one. Explicit source sections take precedence over
catalog defaults; different sections are retained. Pools over 60 card lines produce a visible error
without truncation. Selections remain available after closing the editor. Clear selection
is explicit. The draft uses the existing package editor, save validation and publication
flow. It does not approve, dismiss, replace or inherit evidence from the source findings.
Combined drafts appear in Admin → Packages after saving.

Verification (2026-11-09): focused fixtures cover overlapping and optional cards,
deterministic order, section conflicts, oversized pools and independent draft status.
Browser checks use isolated account/report responses for selection across search and retry,
one-copy deduplication, quantity editing, failed-save recovery, save/reload, keyboard focus,
draft dismissal protection, 48px controls and overflow at 360px and 1280px.
Native phone keyboards and production account saves were not exercised.

Package editing, publication, share links and deck-draft import preserve Main, Material
and Sideboard lines, including the same card in separate sections. Existing quantities
are preserved when reopening a saved package or changing a section; defaults apply only
to new lines. Historical research statistics remain scoped to their original sources.

Verification (2026-11-10): regression fixtures cover four-copy defaults, mixed-section
combining, line limits after section expansion, legacy and Sideboard share-link decoding,
editorial validation, and repeatable deck imports without moving cards between sections.
Local browser checks at 390px and 1280px passed for empty creation, section selection,
copy defaults, failed-save recovery, saved state, keyboard focus, 48px selectors,
overflow, Sideboard share display and new-deck navigation. Account responses were
isolated fixtures; native mobile keyboards and production writes were not exercised.

## Adding packages and cards to decks

New-deck, saved-deck, and Builder editors expose Add package. The sheet searches published
editorial packages by name, champion, or card, shows the exact section-aware card list,
and adds the selection as one undoable edit. Existing copies count toward package quantities;
repeating an import never stacks playsets. Invalid section placement rejects the entire edit.
Package additions remain drafts until the editor's normal save action.

Card details expose Add to deck after the card hero. The sheet offers the current new-deck
draft or any owned saved deck, with deck search, section, and copy count. Add and open editor
adds the requested copies and opens the chosen draft. Saved-deck draft recovery runs before
the addition; Undo restores that recovered draft. The navigation intent is cleared after
consumption so revisiting the history entry does not add the card again. Saving uses the
existing revision checks and retry handling; browsing never writes directly to a saved deck.

Verification (2026-11-10): 20 focused edit, draft, and import tests passed, along with
app type checking and lint (existing unrelated warnings). Local browser checks at
390px and 1280px covered package search, failed load/retry, mixed-section insertion,
Undo, card-to-saved-deck handoff, keyboard containment, touch targets, and overflow.
Additional mobile checks covered empty libraries and preserving an existing new-deck draft.
Account responses were mocked; production saves and native mobile keyboards were not exercised.

Deck Add cards opens on ranked suggestions eligible for the selected destination, excluding
positive-quantity cards already in any deck section (including Maybeboard). Changing the
destination immediately updates suggestions and search results. Submitting a text or facet
search, or applying a filter, searches catalog cards eligible for the selected destination,
including cards already in the deck; clearing search and filters restores suggestions.
Keep selected cards across these views. Missing recommendation context or unavailable
evidence must never block catalog search or manual additions.

The homepage highlights broadcast match recaps and a damage forecast before tournament discovery.
Recap previews reuse match identities and link to individual timelines, with loading, empty,
and retry states. The forecast preview links directly to the example deck's performance view and offers
an entry point for the user's own deck.

Card text search requires every space-separated term across name and rules text, including
reverse faces. Quotes keep phrases together: `LV damage` matches both anywhere, while
`"draw a card" LV` requires the phrase and LV. Existing facet include/exclude rules still apply.

Homepage Damage Forecast previews Water Diao Chan’s printed direct-damage access at
7, 10, 15 and 20 cards seen. Show named card art before the checkpoint controls,
conservative and optimistic expected values, and a labeled optimistic trend. Keep
methodology in the damage forecast documentation; do not graph an invented midpoint
or present the two scenarios as a confidence interval. Homepage headline, report artwork and matchup portraits have brief,
once-per-mount entrances, with feature motion triggered on first visibility. Content stays
visible without observation support. Reduced motion disables entrances and transitions;
keyboard focus stops moving artwork, and hover/focus glow never changes layout.

Suggested-change previews reuse the results-only comparison report alongside changed
cards and package access. Core picks describe observed inclusion without a fabricated
win-rate gain. Dependency checks run again before accepting a swap. Keep save failures
in the sheet's persistent footer beside Apply so they remain visible with long reports.
Verification (2026-11-12): isolated real-catalog preview at 390px and 1280px covered
waiting/empty states, comparison, keyboard focus restoration, 48px controls, overflow,
failed local save and retry. Production account saves and native mobile keyboards were
not exercised.


Comparison propagation (2026-11-12): Review swaps open a card-first sheet with the
shared automatic comparison and an explicit Apply action. Cheaper Builder alternatives
expand the same report inline beneath their cards. My Decks staged changes and saved
versions use it too. Preview exact quantities and keep Main/Material separate from
Sideboard/Song. Report/calculator switching must reset scenario inputs; named source
identity and secondary deck data survive Review → Builder → analysis handoffs.
Starting over or importing an unrelated list clears the old source context.

Verification: 390px/1280px isolated production-component checks passed for Review
preview/apply, exact accepted quantities, dismissal/focus restoration, 48px sheet
buttons, calculator/report switching, missing-data recovery, empty comparisons,
staged changes, Rai standalone/paired reports, and budget comparison expansion and
explicit acceptance. No page overflow or browser exceptions in checked flows. The
budget controller was stubbed; real budget gates and workspace/calculation contracts
were covered by 125 focused tests. Shared/app typechecks, targeted lint (pre-existing
budget-hook warnings), and production build passed. No production account writes,
PHP fixture replay, native keyboard or live deployment checks were performed.

## Deck forecast results

Use `ForecastResult` for automatic paid-model reports: a strong section heading,
one primary percentage or quantity range, visible turn-3 context, and full
`CardArtTile` cards with quantities and names alongside. Keep natural units; never
combine draw, damage, and readiness into a score. Ranges show the middle 80% and
a median dot; probability bars use 0–100%. Comparable marks share a scale.

Turn 5 is the existing simulation horizon, not an empirically established game
length or optimal checkpoint. Turn 3 remains visible. Validating checkpoints
against actual game lengths and champion progression is separate analytics work.

Swap sheets use `SwapImpactReport`: changed Main/Material cards and exact quantity
transitions, then changed turn-3/5 forecasts, with acceptance owned by the caller.
The compact damage preview uses champion/no-allies and single-ally scenarios;
complete comparisons retain other board states. Missing and unsupported forecasts
are not zero impact. Calculators and full comparison reports remain separate.


## One deck editing experience

My Decks supplies the standard editing presentation: champion header, collapsible Main,
Material, Sideboard and Song sections, card quantity controls, bulk selection, and card action
sheets. New and imported drafts use the same `EditableDecklistGrid` through `DeckEditor`.
The controller owns saving, history and draft recovery; shared card controls never save remotely.

Create Deck starts at `/decks/new`; imported/tool drafts use `/decks/draft`. `/deck-builder`
is a compatibility redirect preserving query parameters, hash and navigation state. Keep its
existing import/session codecs while old links remain in circulation. My Decks is the library;
do not promote a separate Guided Deck Builder alongside it.

Deck is for editing; Report is for automatic results; Improve is opt-in. The imported editor
has no second Stats tab duplicating Report. Explicit text-sheet Apply and bulk operations create
one undo step. Invalid bulk destinations or printing reductions reject the entire operation.
Existing saved-deck versioning and failed-save recovery remain owned by My Decks.

New deck drafts retain their stable local source ID when visiting Improve. Return only adopts
the workspace when both its identity and the requested ID match that draft; unrelated active
workspaces must never overwrite it. Printings, Song and Maybeboard survive that transition.

Homepage return visits show the most recently updated saved deck with named champion art
and a direct Continue editing action using the existing deck draft-resume flow. Account
changes remount this private preview; loading, no decks and retry states remain explicit.
The hero spotlights the newest published tournament deck, with placement, event and date.
Moving up this season shows up to two positive champion trends from the existing season
model, preserving its sample gates and weighted-result-share metric. Compare both named
seasons on a 0–100% scale; never label this metric as win rate or deck popularity.
Verification (2026-11-12): homepage hero and trend cards checked at 390px and 1280px,
including keyboard focus, 48px actions and page overflow. Local account fixtures covered
latest-deck ordering, long titles, loading, empty, failed-load/retry, account switching and
editor route/state handoff. Live account access and native touch devices were not tested.

## Navigation and merchandise photo bounties

Group Champions under Cards and archetypes, deck browsing, creation, saved decks, comparison,
reports and improvement under Decks. Use visible group labels inside those two menus.
Collection contains inventory, card locations, trading, products and merchandise. Play contains
Life Tracker, Goldfish Test and Match Log. Story and Community are direct links. Account holds
profile and settings in a desktop utility menu and a labeled mobile menu row. Each route belongs
to one primary section. Query-specific links such as Judges take precedence without removing
active feedback for unrelated browse filters. The Community hub leads with Fan Formats and links
to Discord with the shared invite and decorative brand icon.

Merchandise has Catalog and Bounties peer tabs. Bounties lists entries with neither a resolved
catalog image nor an embedded gallery, using the same source resolution as MerchandisePhoto.
A source-listing link alone does not count as a photo. Transient remote image failures do not
change the catalog's bounty membership. Preserve search/category across tabs, reset pagination
when filters change, and retain the selected tab when clearing filters. The bounty prompt asks
contributors to share images, item identity and source links through Discord.

Verification (2026-11-14): navigation checked at 360/390px and 1280px; bounty results, empty
search/recovery, category filtering and keyboard tab switching checked at 390px and 1280px.
Checked 48px controls, overflow, Escape/focus restoration and Discord destination/new-tab
attributes. Thirteen focused tests, app typecheck and targeted lint passed. Native touch,
production authentication, Discord membership and remote image availability were not tested.

## Deck stats tasks

Deck Stats defaults to Composition: section totals, a dominant cost curve, printed Floating
Memory, and one selectable breakdown. Main, Material, and Sideboard scope only Composition.
Consistency always names its Main-deck scope and selected card, with one primary access result
and hypothetical copy-count comparisons. Preserve the chosen card and checkpoint between task
switches. Compare loads historical build differences only when opened and links to the full
comparison. Keep all probability and composition formulas in shared.

Chart selection opens one shared DialogSheet with named CardResult artwork and exact membership;
it does not append card grids to the report. Closing restores focus to the selected chart control.
Missing catalog entries retain names and valid quantity-based odds. Empty sections and unavailable
historical comparisons remain explicit states, never zero-valued results.

Archetype draw forecasts show named cards with turn-3 and turn-5 access percentages,
using one 0–100% scale. Keep the supported-list count visible and retain unavailable
states. Draw-adjusted cohorts and fixed-cards-seen random access are separate results.
In two-column mobile card grids, place numerical results below the art; the compact
horizontal CardResult layout leaves insufficient space for checkpoint percentages.

## Grouped card search results

Catalog browsing, deck card search, collection/shopping, and card statistics share a
Group by control: None, Element, Set, Class, or Type. Group the full filtered pool
before pagination; retain the chosen sort within every group. Cards may belong to
multiple groups, but repeated printings in one set family count once. Missing
catalog metadata remains visible under Unknown. Each group has its own Show more
action. Grouping never changes selected cards or quantities. The expanded catalog
shares its grouping choice with the normal view.

Verification (2026-11-18): grouping membership/order tests passed. Catalog checks at
390px and 1280px covered element/set grouping, 48px grouping controls, keyboard
access, overflow, expanded-view grouping persistence, and empty search results.
Loading and unavailable community-tag states were observed. Authenticated collection
mutations, native mobile input, and full deck-editor/collection journeys were not exercised.

Follow-up verification (2026-11-18): the deck editor and production collection
controller were exercised at 390px and 1280px with real catalog data. Collection
account methods used an isolated in-memory fixture; no production inventory writes
were made. Checks covered duplicate-group selection/quantity synchronization,
selection through empty searches, one-copy deck insertion, quantity undo and draft
recovery, invalid destination rejection, collection Owned/All views, card-sheet
editing and Escape/focus restoration, shopping deduplication, and 48px grouping
controls without page overflow. A failed collection batch retained the draft;
three failed attempts and the successful retry shared one request ID and saved
one physical copy exactly once. Fixture drafts were cleaned up afterward.

Fixed pagination retaining a previous search's expanded result count. Result
membership/order changes now reset display limits without remounting grouping
controls or feature-owned selections/drafts. Single-card groups use “1 card.”
Both fixes were retested in the browser. Eighteen grouping, collection queue/draft,
and deck mutation tests passed, along with targeted lint. Native mobile keyboards
and live authentication/backend persistence were not exercised.
App typechecking also passed with the unrelated concurrent `jin-fuel-preview.tsx`
verification file excluded; the initial full check reported errors in that file.


## Spoiler reveal gallery

Spoilers reuse grouped card results and per-group Show more, with independent set filtering,
card sorting, and persisted visual sizing. View expands the shared grid-size control inline.
Compact and Medium keep two columns on narrow phones; Large uses one. Desktop uses the
shared size thresholds with auto-fill tracks so short groups never stretch their cards.
Names and revealed artwork remain visible; grouping by Set uses the reveal's product rather
than historical catalog editions. Other grouping memberships follow shared catalog semantics.

Verification (2026-11-18): app typecheck, targeted lint, and four grouping/sorting tests passed.
Browser checks at 360/390px and 1280px covered mobile sizes, short-group desktop alignment,
set/name ordering, persisted URL/view choices, empty searches, invalid query recovery,
48px controls, sheet Escape/focus restoration, and horizontal overflow. Initial route loading
was observed. Native mobile keyboards and remote image failure simulation were not exercised.

## Compact card catalog

Card browsing leads with Cards, Browse/By Set, and a single search field. Explore
contains related card destinations. Artist and optional tag availability belong in
Filters; its persistent footer shows the matching-card count. Sort stays beside
Filters, and grouping/count share a row with View. View expands layout, size, and
full-screen controls inline. Catalog display choices persist independently of deck
presentation; the default is Medium with two columns on narrow phones. Large is
an explicit single-column choice. Keep product promotions out of the result path.

Verification (2026-11-18): local checks at 360/390px and 1280px covered search and
artist empty results/recovery, live filter counts, unavailable local tag contributions,
View expansion, Large/Medium sizing, expanded grouping persistence, tab arrow keys,
sheet focus containment and Escape restoration, 48px controls, and overflow. Initial
route loading was observed. Native mobile keyboards, forced catalog/filter-service
failures, and production deployment were not exercised.

## Returning to search results

Keep shareable search filters in the URL. For browse-only controls that are not URL-backed,
use `useBrowseState` with a stable feature/field key; it restores tab-local searches, filters,
and sorting after visiting a detail page or refreshing. Keep editor drafts, mutations, and
transient dialogs in their feature controllers. Clearing a search must update its saved value.

The app breadcrumb trail retains the actual source URL, including query and hash, when opening
details. Browser Back/Forward and reload retain that trail; direct links use a route parent.
Primary navigation starts a fresh trail, and repeated ancestors are trimmed. Breadcrumb links
wrap on mobile and keep 48px touch targets. Check filtered results → detail → browser Back and
filtered results → detail → breadcrumb, including a changed detail tab and reload.

## Card tag contributions

Keep tag text unchanged while typing; canonicalize it when submitting. Select published
printings for art and character tags, or preview cards for gameplay tags. Preview selections
use card-level targets without inventing printings, remain selected across filters and reloads,
and block submission with a concise error when the chosen tag requires a printing. Review
shows preview artwork, card names, and existing card-level tags. Drafts survive dismissal and
failed submissions; retries preserve the submission ID.

Verification (2026-11-19): local production-route checks at 390px and 1280px covered multiword
input and submission normalization, published-printing and preview selection, preview direct
links, set/untagged filters, empty search, reload recovery, gameplay/art scope changes,
failed-save retry with the same ID, loading, tag/account failure and retry, signed-out and
stale-target blockers, Escape/focus restoration, keyboard containment, 48px sheet controls,
and page/sheet overflow. Account responses were isolated fixtures. Native mobile keyboards,
production account writes, and deployment were not exercised.


## Administrator role assignment

Admin → Users searches names and usernames and opens a role-editing sheet. Community
roles, dedicated card-tag Reviewer access, and Administrator access remain separate.
Reviewers can review tags without comment moderation. Moderators and Staff retain
existing review access. Administrators cannot revoke their own administrator grant.
Role saves are atomic and retry-safe; failures preserve the sheet draft.

Verification (2026-11-19): 390px and 1280px browser checks with isolated account responses
covered search/list loading, empty results, load failure/retry, role save failure/retry,
saved role reopening, keyboard dismissal/focus restoration, 48px sheet targets, and
page overflow. Native mobile keyboards and production authenticated dashboard saves
were not exercised. Backend fixtures cover authorization, rollback and concurrent retries.

Administrator card-tag submissions publish immediately with an approved history entry.
Other submissions remain pending. Submission confirmation reflects the server status and
refreshes local contributions after automatic approval. Both approval paths share the same
catalog validation and atomic override writes; retries never replay superseded changes.
Verification: 390px/1280px fixture-backed submission checks covered the published confirmation,
failed-save recovery, draft reload, preview/printing scope, keyboard focus, 48px controls,
and overflow. Backend tests cover automatic approval rollback and concurrent retries.

## Moving deck copies

Card Actions lists the eligible move destinations. A destination button moves all
copies by default. Adjust the copy count and select printings in the same sheet
to split the line. Escape returns focus to the card's Actions control. A full
move returns focus to the source section when it remains visible.

Card search offers Add 1 on each result. Select multiple enables the selection
queue for adding several cards together.

Verification (2026-11-22): isolated production-component checks at 390px and 1280px
covered partial/full moves, subsequent quantity editing, destination changes,
Escape/focus restoration, simultaneous nested-sheet teardown, Strict Mode,
48px controls and horizontal overflow. Missing-catalog name fallback was exercised.
Native mobile keyboards, production account saves, printing selection and live
deployment were not exercised.

## Player directory and profiles

Use these rules when adding or reviewing player features.

1. Lead with an overview. Put performance before supporting reports and raw evidence.
2. Give each view one question. Keep report choices visible in a wrapping grid with a clear selected state. Reserve dropdowns for filters. Overview summarizes form, Cards explores choices, Events shows history, Matchups shows opponents and Compare evaluates a shared selection.
3. Use one filter context per report. Keep career totals outside filtered results. Apply identical filters to both sides of a comparison.
4. Repeat visual conventions. Use a number and label for a metric, lines for history, ranked bars for shares, illustrated rows for cards and chronological rows for events. Align tabular numerals. Show ratings with grouping, records as W–L–T, percentages to one decimal and changes in percentage points.
5. Pair percentages with a count and denominator or the record. Distinguish matches, events, known champions, public lists and copies. Missing data gets a dash or explicit status. Zero is a measured value.
6. Label periods where the data appears. Separate fixed recent windows, seasons and career history. Never imply that a filter applies to unsupported data.
7. Provide a route from summaries to evidence through linked cards, events, players or reports. Label estimated art and show coverage.
8. Bound initial collections. Start with three recent events, five champions, six cards, ten history rows or twenty directory results. Offer more on request.
9. Preserve context. Keep shareable report selections in the URL, retain filters when switching views and keep detailed deck inspection local to the event.
10. Start at 360px. Check keyboard navigation, 48px controls, long names, missing art, sparse records, loading and failure. Use desktop columns for related summaries. Avoid page overflow.
11. Show identity alongside performance. Include champions and access to personal card choices, rankings and art.
12. Assign new features to an existing question first. Add a focused report when needed. Keep the overview short enough to reach recent performance on the first phone screen.

Check a long and a sparse profile at phone and desktop widths. Compare directory and profile numbers for identical scopes. Exercise deep links, switching reports and returning from details.

## Art tagging

1. Lead with artwork. Offer zoom and a full card view.
2. Bind visual tags to the exact printing. Keep gameplay changes card-wide.
3. Allow multiple changes to one artwork and retain one-tag batch selection.
4. Visually distinguish current tags, proposed changes and suggestions with text or symbols.
5. Require an explicit action to accept a suggestion.
6. Show a representative image where one is available. Keep tag names readable.
7. Prioritize existing tags and aliases over creating duplicates.
8. Support skipping, undoing changes and resuming a draft.
9. Preserve drafts across navigation, sign-in, review dismissal and submission failures. Honor explicit printing and tag links.
10. Support touch, keyboard and small screens without relying on hover or shortcuts.
11. Show pending, approved and rejected states. Review all changes before submission.
12. Favor accuracy over volume. Ask for a short reason for new tags and removals. Keep labels brief and avoid explanatory panels.
13. Separate gallery links from editing controls. Opening a gallery must preserve the draft.
14. Show up to four published art tags with a short source label. Prioritize exact name or alias matches, then subtypes, other printings, linked tags and recent submissions. Exclude current tags and draft edits.
15. Suggest a linked tag only if it appears alongside an active tag on at least two distinct printings. Recompute links when the draft changes.
16. Queue official printings with images and no art tags. Gameplay tags do not count. Keep skipped drafts available and track submitted printings separately until the tab closes.
17. Advance on an explicit skip or a confirmed pending or approved addition. Keep the current printing and draft on submission failure.
18. Keep tag management in the gallery and restrict writes to tag reviewers. Pick portraits from matching printings and fall back to automatic portraits when artwork is removed.
19. Show the source, destination and affected card count before merging. Preserve the source as a detachable alias. Resolve aliases before counting cards or applying corrections.
20. Apply reviewer links and hidden relationships in both directions. Only show a shared printing count when artwork supports it. Manual links can be suggested without the two-printing threshold.
21. Group pending changes by exact printing or gameplay card. Compare current and proposed tags side by side and align retained tags. Open the exact printing for inspection.
22. Confirm bulk decisions with the affected artwork and submission count. Save the selection atomically. Keep it available for retry after a temporary failure and refresh stale selections.
23. Keep possible missing subjects separate from untagged artwork. Only flag exact published name or alias matches and require an explicit addition.
