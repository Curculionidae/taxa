# PanelBiologicalAssociationsV2

> **Compatibility:** `@sfgrp/taxonpages` ≥ 0.5.4 (npm package setup)

New experimental panel (`panel:biological-associations-v2`) displaying biological associations for a taxon. Based on the built-in `panel:biological-associations` panel.

Added features: with inline depictions, asserted distributions, and citations that can be clicked to show the full reference. URLs in references are clickable both in the citation popup and the image popup. 

> This panel was developed by vibe coding with [Claude.ai](https://claude.ai).

## Setup

Put this directory (PanelBiologicalAssociationsV2) into the panels folder on the setup branch of your TaxonPages. Add the panel to your `taxa_page.yml` layout:

```yaml
- panel:biological-associations-v2
```

## Field Assistant, Advanced and Raw data views

By default the panel opens in **Raw data** on every taxonomic rank (`DEFAULT_VIEW_MODE` in
`viewModePreference.js`). The buttons at
the upper left select, in this order, **Raw data**, **Advanced** and **Field Assistant**. Raw data
preserves the original detailed table, family/genus summaries, citations, images
and specimen modals.

The chosen view is remembered for the next taxon page and for a newly opened
tab, the same way the Advanced column settings are: it is held in localStorage
and validated by the shared browser-session cookie, so it is not scoped to one
rank or target group, and it expires with the browser session. Someone
comparing several taxa in Advanced therefore keeps Advanced. The view is
restored on mount rather than in the initial state, because the server renders
this panel too and has no storage to read; both renders start in Raw data,
and the restored view is in place before the first request. A
Records drilldown into Raw data is a round trip with its own back button and
does not overwrite the saved view; only the three buttons do. A stored view
this panel no longer has falls back to Raw data.

> In code the first view is still called `standard`: `viewMode === 'standard'`,
> `StandardAssociationsTable.vue`, `standardEvidence.js`. Only its label changed.

The Field Assistant lists the **opposite side** of each association: a beetle page
lists associated plants, and a plant page lists associated beetles. The current
taxon is omitted from the table. If the page's taxon appears in both directions,
the lists remain separate. Descendant taxa are included on genus/family/higher
pages.

- The Field Assistant answers where it is worth looking for this beetle, so it
  **grades** its records rather than filtering them: each record is **green**
  (strong evidence), **orange** (moderate) or **red** (weak or vague). The grade
  depends on two things — the **stage** carried by the Subject's anatomical part
  (`egg`, `larva`, `pupa`, `nidus`, `adult`) and the **relationship**.
  **Which combination earns which colour is not hard-coded: it is the table in
  `evidenceRules.js`**, one line `[stage, relationship, colour]` per case, with
  `'*'` for "any". The most specific line wins regardless of its position
  (stage + relationship before stage + `*` before `*` + relationship before
  `*` + `*`), so `['pupa', '*', 'red']` plus
  `['pupa', 'reared from galls on', 'green']` reads exactly like the rule it
  states. The same file folds spellings (`larvae` → `larva`), says which stage a
  Subject with **no** anatomical part counts as (`NO_STAGE_COUNTS_AS`, currently
  `adult` — this covers most OTU and specimen records and every `[legacy]`
  one), and holds the short label of each colour. A wrong colour or a
  stage/relationship pair listed twice is reported in the browser console.
  Relationship names must match TaxonWorks (case is ignored); a misspelt one
  simply never matches and falls through to the `*` lines. Nothing is hidden: an
  earlier version kept the weaker grades behind a *Show uncertain records*
  switch, which made a plant with no records and a plant with poor records look
  exactly alike. The switch is gone.
- Each row aggregates the records of one associated taxon and can therefore mix
  evidence. It carries **one glowing dot**, the **best** category it has any
  record in: green before orange before red. In the field the question is how good
  the strongest evidence for this plant is, not how the pile splits — that
  breakdown is one tap away (below). The dot's priority order is
  `STANDARD_MARK_STYLES` itself, so it cannot drift from the legend. The count
  beside it sits left-aligned in a box as wide as the widest count in the table,
  so the dots read as one column down the table whether a row counts 1, 10 or
  100 records.
- What green, orange and red **mean** is the same for every row, so it lives once
  in the **Records** column heading, behind the same ⓘ control the Anatomical
  parts heading uses — not repeated in each row. `EvidenceLegendInfo.vue` reads
  `STANDARD_MARK_STYLES` from `standardEvidence.js`, the very list the rows
  render from, and lists under each colour the cases it covers, generated from
  the `evidenceRules.js` table — so editing the table updates the legend too.
- How a **particular row** splits between the categories is the row's own data,
  so it stays at the row: the dot is a **control**, and opening it shows that
  row's full breakdown (“Dianthus carthusianorum — 7 records”, then a line per
  category it actually has). The simplification is in the picture, not in the
  data. Pointing devices get it on hover; a tap or Enter opens it on a touch
  screen, where the native `title` it replaced never appeared at all. Its
  accessible name carries the whole breakdown (“Evidence for …: 3 of 13 records:
  weak or vague evidence”), so a screen reader needs no opening at all, and the dot
  itself is `aria-hidden` decoration. The visible disc stays 8 px, but the
  control is 24 px on both axes and sits 0.75 rem from the count button, so the
  tap target meets WCAG 2.5.8 without changing row height or the dot column's
  alignment. One popover serves the whole table and its anchor moves to the
  active row, rather than one composable instance per row.
- The dot carries no text, so copying the table is unaffected: the control holds
  only an empty span, its breakdown is an `aria-label`, and only the heading's
  ⓘ is marked `data-copy-ignore`. An empty table reads “No records found.” —
  with nothing filtered out, there is no second case to distinguish.
- The four columns are **Anatomical parts**, **Family**, **Associated taxon** and
  a clickable **Records** count. The first column always describes the plant:
  it comes from the associated plant on a beetle page and from the current
  plant on a plant page. The Field Assistant maps the recorded terms to the curated
  Plant Ontology display groups leaf, flower, stem, root and the coupled
  fruit/seed group. Bud has its own icon. The information
  control in the column heading lists every unique underlying term in the
  currently displayed page and any required simplification note. Terms without
  a valid existing icon remain text instead of receiving a biologically
  incorrect image. Raw data view keeps every original term.
- Cells have 2 px of horizontal padding, so two columns sit about 4 px apart
  (ts, 2026-12-22; was 12 px and 24 px).
- Associated taxa use the compact `Genus species` form. Subgenera, authors and
  years are omitted in Field Assistant; Raw data view retains the complete labels.
  Subspecies, varieties and forms keep their epithets and rank markers
  (ts, 2026-12-22): *Hypera postica postica*, *Medicago sativa* subsp.
  *falcata*, *Trifolium pratense* var. *sativum*, *Brassica oleracea* f. *alba*
  (`standardTaxonName` in `groupStandardAssociations.js`). Until then the name
  was cut to the species, so a subspecies row, which is its own row because
  rows are joined by TaxonName, read exactly like its species' row. Which words
  belong to the name is decided by `_shared/scientificName.js`, the project's
  one name splitter (markers subsp., ssp., var., subvar., f., fo., forma;
  author particles such as "de" or "von" are not taken for epithets); epithets
  are italic and the markers upright. That splitter does not know `subf.`, so a
  subform still ends at its form. A subvariety or subform name is now italic
  like the other infraspecific ranks.
- Rows combine OTU, FieldOccurrence and CollectionObject associations, including
  AnatomicalParts wrapping those entities. A direct OTU association is not needed.
- Underlying OTUs are joined by their TaxonName ID, so different OTUs of the same
  taxon combine. Labels alone never merge potentially unrelated taxa.
- Field Assistant higher-rank pages collect both complete Basic-index directions before
  rendering the table. This prevents provisional counts, repeated Vue table
  renders and background enrichment from slowing Firefox. OTU names and the
  required specimen details are resolved in bounded batches before the single
  final table update.
- Raw data view takes each name from the participant's `otu_tag` span, with
  TaxonWorks' own italics, and follows the OTU naming rule every display shares
  (`../_shared/readme.md`, "otuTag.js and otuLink.js"): an OTU whose own
  name differs from its taxon name (`Carex L. Carex sp.`) reads "Carex sp." and
  links to the page of its taxon, Carex L.; one whose own name only repeats the
  taxon name shows the taxon name. A specimen row is not redirected, it links
  to the OTU it is filed under. An association recorded against a genus OTU
  reads "*Carex* L."; only a specimen determined to genus reads "*Carex* sp.".
  The Field Assistant view is unaffected: it groups by TaxonName and already
  shows and links the taxon.
- Associations stored under nomenclatural synonyms and combinations are included
  through TaxonWorks' `coordinatify` OTU expansion. Only on the valid name's page:
  on a synonym's page (`taxon.is_valid === false`) every query leaves
  `coordinatify` off (`coordinatify` computed in the panel, the `{ coordinatify }`
  option of `loadSummaryIndexes` / `loadOtuScopeMembership`), so the panel shows
  only the name's own associations, the rule the package panels follow since
  taxonpages PR 380. The Field Assistant groups them under
  `cached_valid_taxon_name_id`, displays the accepted name and links its accepted
  OTU page. Raw data view retains each association's originally recorded name and
  its link to the OTU the association was recorded against, and prints the
  accepted name after it as `<name> now <accepted name>`, linked to the accepted
  OTU -- the record stays as entered while the OTU that actually carries the
  records is one click away. TaxonWorks writes that `now` construct into the
  `object_tag` of a synonym OTU itself but not into a combination's (which gets a
  `[c]` marker instead), so `extractNameHtml()` drops the tag's own copy whenever
  `resolveAcceptedNames()` supplied one, and both cases render through the same
  linked path.
- An Object without an AnatomicalPart names the plant rather than an organ of
  it. Both views leave the cell blank: every one of those rows is about a plant
  already, so a whole-plant filler repeated the column heading and told nobody
  anything. The Field Assistant's icon and its `PO:0000003` mapping were removed
  with it, `makeStandardParticipant()` no longer reports `hasAnatomicalPart`, and
  **Advanced view** dropped its **on plant** text in turn.
- The rows of all three views read at `text-sm`, set on the cells in the panel's
  own style block. TaxonPages' `VTableBody` puts `text-xs` on the `tbody`, a step
  below the panels next to this one — Descendants and synonyms, Nomenclature and
  Type all render their content at `text-sm` — and reading down the page should
  not mean changing text size. Column headings keep the package's `text-xs`, the
  size the Stats panel's headings read at. In the Field Assistant the family heading
  and the direction heading both stay at the row size and separate themselves by
  weight and spacing.
- Rows sort by family and associated taxon. Missing families sort last.
  Pagination is applied after aggregation.
- Explicit `Not available` and `Not specified` anatomy and missing
  classification render as blank cells. Biological properties are not
  interpreted as anatomy.
- The Field Assistant table omits the Relationship column, and has no
  relationship dropdown: the evidence rule above decides each row's colour, not
  whether the row is there. A
  checkbox dropdown in **Raw data** lists every available relationship. Raw data applies
  the selection to the index before it cuts a page, by the relationship names the
  index lists (see "Raw data pages from the index" below). Relationships containing `legacy` or
  `undefined relationship` are initially disabled; informative relationships
  are enabled. Manual choices apply across taxon pages and newly opened tabs
  during the browser session. A session cookie validates preferences held in
  localStorage; without that cookie, stored choices are ignored. Browsers that
  restore the previous session may also restore session cookies after restart.
  Blocked storage falls back to choices within the current panel.
  “Reset to default” at the top of the dropdown restores this initial selection.
  A Records drilldown out of the Field Assistant names its records by id and is
  therefore **not** narrowed again by that dropdown — Raw data would otherwise
  show fewer records than the count that was clicked. The count is every record
  of that taxon, whatever its colour, and the drilldown opens all of them.
  A separate, clickable ⓘ button explains the strength of the displayed
  evidence and links to the Biological relationships documentation. The filter
  itself has no hover hint.
- Normal copy of a selection within one Field Assistant table substitutes the original
  plant-part terms, including unknown terms, when icons are selected:
  it copies the intersected cells in full as both a text table and an HTML table.
  Other text selections keep native browser behavior.
- Clicking the record count opens those exact records in Raw data view; the back
  button returns to the Field Assistant.

For higher-rank Field Assistant pages, two directional
`/biological_associations/basic` requests (`subject_taxon_name_id[]` and
`object_taxon_name_id[]`, both with `descendants=true`) are used in parallel.
All server pages are collected locally and only then published to Field Assistant.
There is no progressive table update and no automatic visible-row enrichment.
`/otus?otu_id[]=...` with `extend[]=taxon_name` is requested only for the unique
OTUs needed to define the final Field Assistant groups, in bounded batches.
Specimens on the opposite side get their locality and family from their OTU's
`/otus/:id/inventory/dwc.json`, `DWC_CONCURRENCY` (6) inventories at once as a
pool. Measured 2026-12-06 on Plantae (OTU 1360916, 2882 records, 296
inventories; cache off, 3 interleaved rounds): 2 at once 46.6 s for the
inventories, 4 (before 2026-12) 23.6 s, 6 15.5 s, 8 11.7-23.7 s with one
request stalling 5.5 s; the median request stayed ~0.30 s up to 6. A weevil
page needs few: its opposite side is mostly plant OTUs, not specimens
(Curculionoidea: one inventory). The
complete, coordinatified Basic index remains available to Raw data where exact
full-scope behavior is required. Raw data reads that index at the summary page
size together with the same two directional requests the Field Assistant makes, all three in
one parallel round. The directional pair names which side of each association the
taxon is on, and each is cheaper than the coordinatified query it runs beside
(2.5 s and 1.3 s against 3.0 s on Entiminae), so the direction arrives with the
rows it describes and costs no request of its own. The taxon's own OTU scope is
never enumerated, and its participants are not asked about one by one either: a
subfamily owns tens of thousands of OTUs while its association index names a few
hundred, and neither reading that inventory page by page (minutes) nor asking
about every participant (nine requests, two seconds) answers more than the index
already holds.

A taxon-name filter cannot see an association that belongs to the taxon through a
specimen's determination, so a few rows of the coordinatified index appear in
neither directional response — 9 of 997 on Entiminae, all with a
CollectionObject subject; on a species page whose specimens are determined to a
synonym they can be most of the index. Only those rows' participants are put to
`/otus?otu_id[]=...&taxon_name_id[]=...&descendants=true&coordinatify=true`
(batches of at most 100, three at a time, one request in practice), and its answer
places those rows alone: their participants are ordinary OTUs that also occur in
rows the index already placed, so testing every row against that answer would pull
rows onto a side they are not on.

**This page's own OTU ID is added to every one of those batches.** TaxonWorks
applies `otu_id[]` first and `coordinatify` to whatever survives it, so an OTU
that belongs to the taxon only as a nomenclatural coordinate answers "no" when it
is asked about alone — nothing in the request matched for it to be a coordinate
of. With the anchor, the answer for *Brachypera dauci* is the same eight OTUs the
full-scope enumeration returns; without it, it is empty and four of the page's
five associations lose their side. The anchor and the coordinates `coordinatify`
adds are both dropped from the answer, which names requested IDs only.
`/otus?otu_id[]=...` with `extend[]=taxon_name` supplies
names and TaxonName IDs in batches of at most 100 OTUs. Synonym OTUs are resolved
to accepted OTUs through `cached_valid_taxon_name_id`, also in batches. Existing per-OTU DwC inventories
resolve specimens and missing families, with at most four requests in flight.
If a FieldOccurrence omits its family, the fallback uses inventory records with
the same complete scientific name and one unambiguous family; other descendants
cannot supply its classification.
Both views fill a missing indexed family from a unique value on the same
OTU or accepted TaxonName. If neither exists, it resolves the actual Family rank
through the documented TaxonName `ancestor_ids`, only when a TaxonName is linked;
these lookups are cached. Placeholder families count as missing. Thus
an AnatomicalPart and a FieldOccurrence retain the classification of their
underlying taxon even when their own `/basic` row has `family: null`.
Mode and taxon changes invalidate older loads. Primary responses are checked for
array data, valid pagination headers, missing row IDs, repeated pages and
incomplete totals. A failed primary load leaves the table empty and offers a
Retry action; optional family, image, distribution and classification failures
keep the base rows visible and are reported separately.
Raw data selects each page from the eligible index IDs before fetching full
records (bounded by the page size), whether or not unnamed OTUs were excluded;
see "Raw data pages from the index" below. Excluded rows therefore cannot
reappear or leave gaps in a page.
The Field Assistant/Raw data buttons clear previous record-group selections. Changing
relationships also re-evaluates the Raw data summary threshold. Header hints and
the relationship dropdown are teleported outside the scrolling table and kept
within the viewport; Escape and outside clicks dismiss them.

The aggregation is analogous to joining OTU metadata with `left_join()` and then
using `group_by(taxon_id)` / `summarise()` in R. Vue `computed()` values
automatically recompute the grouped table when relationship filters change.

## Advanced view

Advanced displays one row per BiologicalAssociation, including both participants.
Genus and Species are separate; Species preserves every species/subspecies epithet.
Subgenus and Tribe are optional columns. **Show author / year**, to the left of
**Columns**, adds roman authorship within Species and defaults to off; authorship
has no separate column. It reaches species names only. An OTU with no epithet of
its own — a genus, or a tribe or subfamily that stays in the Genus column
because its family is a different one — is shown without authorship, as the
Family column always is, and the Genus column therefore reads the same whether
the switch is on or off. Names are shown in current use by default: an OTU filed
under a name that is no longer valid is displayed under its accepted name and
links to the accepted OTU. The Subject and Object buttons name the action rather
than the state (**Show original names** / **Show current names**) and
independently switch to **original name now accepted name** for those records,
including specimen determinations. Both names are complete in the Species cell
and both receive authorship when enabled, but only the accepted name is a link:
the synonym's own OTU page carries its nomenclature and none of the records, so
the link leads where the data is. Names without a synonym
are displayed once. Cached synonym results
from the Field Assistant are reused rather than overwritten when the second side is loaded.
Active name filters are translated when switching synonyms or authorship.
The Species filter lists binomials (**Medicago sativa**, **Avena sativa**), not
the bare epithet the cell shows, so one `sativa` no longer selects every genus
with that epithet. The value follows the cell: with authorship when **Show
author / year** is on, and **original now accepted** when original names are
shown (`speciesFilter` in `advancedAssociations.js`, used through
`FILTER_FIELDS`). Its search box matches the epithet alone (`speciesSearch`,
`filterSearchTexts`, an option's `search` text in `AssociationSelectionMenu.vue`):
**sati** finds Medicago sativa and Pisum sativum, not Isatis tinctoria, and a
genus name finds nothing there. Sorting still uses the epithet. A Species
filter saved in the session before this change held bare epithets, which match
no row now; saved settings carry `filterVersion` (`ADVANCED_FILTER_VERSION`, 2),
and Species filters from settings without it are dropped on reading, every
other setting kept.

- Each column cycles through ascending, descending and the original alphabetical
  order; the third click restores its neutral button and arrow. A null saved
  sort represents this unmodified order. Every column has a searchable checklist.
  Selections are drafted locally and applied together with **Apply**. A search
  works as in Excel (ts, 2026-12-22): typing checks every term found, the
  reader may uncheck some, and **Apply** then selects only the checked terms
  the search shows; every other term is deselected. Clearing the search box
  before **Apply** shows the earlier checks again, and with nothing checked
  among the terms found **Apply** is disabled (`searchNarrows` in
  `AssociationSelectionMenu.vue`; the **Columns** menu keeps the plain
  behaviour, where a search only shortens the list). Relationship
  selection lives in its own column and defaults to **all relationships**,
  including legacy/undefined. Depictions offers only **Present** and **Absent**;
  both are included when the column is enabled. **Depictions** and **Area** are
  hidden by default. Table buttons have transparent backgrounds in all states,
  with gray outlines when inactive and blue outlines when active. No extra dot
  marks a filtered column. The middle group heading is **Relationship**.
- **Columns** controls visibility and provides **Reset to default**. Subject/Object
  Subfamily, Tribe, Subgenus, Depictions, Area, Tags and Data attribute are optional.
  One **Data attribute** checkbox controls both Data attribute and Data value;
  previously saved individual selections are normalized to the pair.
  At least one column remains visible. Hidden column filters remain active and
  are counted above the table; **Reset filters and sorting** clears them.
- The Genus column only ever holds a genus. A participant identified no further
  than its family has no genus and no species, and TaxonWorks files it under a
  one-word name that `splitAdvancedName` can read as nothing but a genus — so the
  family used to sit in Genus, italic, repeating what Family already said. It is
  now shown in **Family**, roman, and keeps the link to its OTU. Two things
  decide: the Family column already carrying that exact name (the 5 family-rank
  OTUs in this project), or — when no family resolved and the OTU has no
  TaxonName at all, hence no rank — an ending of `-aceae` (ICN) or `-idae`
  (ICZN), which no genus in either code can have (Lauraceae, Myrtaceae). A tribe
  or subfamily is deliberately left in Genus: its family is a *different*,
  non-empty name, and Subfamily and Tribe are optional columns that are hidden by
  default, so moving it would drop the name from the table entirely.
- A vertical rule separates the four column groups (Subject, Relationship,
  Object, Metadata) and nothing else — there is none between Family and Genus.
- Both taxonomy sides have separate anatomical columns. Missing anatomy leaves
  the cell blank on either side — nothing is filled in.
- Tags and attributes belong to each **BiologicalAssociation**, not its
  BiologicalRelationship type. Attribute names and values appear in two aligned,
  numbered lists. A combined attribute-name/value filter matches the same
  annotation, never two unrelated annotations on that record.
- **Citations** uses the same individual `citation_source_body` short references
  as Raw data, including year suffixes and page locators. Only a reference is a
  link: an entry whose Source is a publication (`Source::Bibtex`) opens its full
  text in the shared modal. Everything else in the column is shown as plain,
  dimmed text — the `/basic` index files the collector or determiner in the very
  same field whenever a record has no citation of its own (783 of the 3000
  records in this project, e.g. "Yunakov N.N."), a specimen's `recordedBy` is the
  last fallback, and TaxonWorks also files photo credits as `Source::Verbatim`.
  None of those opens anything, so none of them may look like a link; the Field Assistant
  has always rendered them this way. A source whose type could not be resolved
  keeps its link, because losing every reference to one failed lookup is the
  worse failure. The column filter and the clipboard still see the whole column,
  references and names alike. The filter offers one term per publication
  (`Marshall, 1922` stands for both `Marshall, 1922:59` and `…:60`); the cell,
  the sort order and the clipboard keep the page locator.
- Filters and sorting cover **every** record of the taxon, not the records that
  happen to be on screen: a value that only occurs on page 3 is offered by the
  filter menu and selectable from page 1. That is why Advanced reads the whole
  index at once (see below) instead of one server page at a time.
- Paging is a slice of records already in hand, so turning a page is immediate
  and costs no request — which is also the only way the selected page can be
  marked as selected at the moment it is clicked. Filters and sorting return to
  page 1, because their first hit is what was asked for; switching a column,
  author / year or original names on leaves the reader where they were; a new page size keeps the first visible
  record in view, so 51–100 at 50 per page becomes page 2 at 100 per page. The
  count line names the records ("895 of 895 records"), neither the row range
  nor the page: since 2026-12-08 (ts) the page buttons show the last page
  after the "...", so "· page 1 of 18" was dropped. Advanced's pages are
  `AssociationPagination.vue`, a copy of the package's `VPagination` (TaxonPages
  0.8.6) whose only change is that last-page button; Raw data's page buttons
  (above and below its table) use it too; the "..." in front of it
  appears only when pages are actually skipped. Compare it with the package's
  file when TaxonPages is updated. The count line sits with
  **Reset filters and sorting** at the right end of the upper pagination row,
  on the same line as the page buttons, and wraps below them on a narrow screen
  (ts, 2026-12-08). In the header, the group row (Subject, Relationship,
  Object, Metadata) and the column row are 4 px + 4 px apart instead of the
  package's 12 px + 12 px. On desktop and tablet the table has no scroll box
  of its own (ts, 2026-12-22): it runs at full length, only the page scrolls,
  as in Raw data, and the header scrolls away with the first rows. The earlier
  box of 70% of the screen height held the mouse wheel: at its edge the
  browser handed the scrolling to the page only after a pause, and kept
  scrolling the page while the table slid under the pointer (both are the
  browser's normal handling of a scroll box inside a scrolling page). A header
  fixed by script was offered and not chosen. A table wider than the panel
  still scrolls sideways in its frame (`.advanced-scroll`), with the scrollbar
  at the table's end. On a phone (narrower than 640 px, or lower than 500 px
  when held sideways) the box stays (ts, 2026-12-11): it is as tall as the
  screen with the browser's toolbar shown (`100svh`), so scrolled into view it
  fills the screen with the header kept in view, and the page buttons sit
  above and below it. The centered page-size dropdown offers
  **50 or 100**, followed by the words "per page" next to the box (not in
  its options; ts, 2026-12-08). The box's arrow sits 4 px from its right
  border instead of SelectInput's 12 px (`.page-size-select`, same in Raw
  data), closer to the number; pagination is available above and below. Saved
  200-row settings fall back to 50 and removed authorship columns/filters are
  discarded during normalization.
- The current page is marked with `--color-secondary`. `VPagination` itself uses
  `bg-primary`, which in the dark theme is `rgb(23,23,23)` on a `rgb(38,38,38)`
  card — a contrast of 1.2:1, i.e. no visible marking at all. The override is a
  scoped `:deep()` rule on `button[aria-current="page"]` in this panel and in
  Raw data; the package component is untouched.
- Settings are isolated by exact rank and nomenclatural target group (ICZN animals,
  ICN plants). A new tab in the same scope reads the latest selection, sorting,
  columns, name modes, authorship and page size. Existing tabs do not subscribe to storage
  changes, so they retain their own settings. Unknown groups are isolated to
  their taxon page. The existing browser-session cookie validates these settings;
  without it the defaults apply. Browser session restoration may restore cookies.
- Copying a selection adds a **Record type** column right after every Species
  cell (Advanced) and every Label cell (Raw data), and after their headers. It
  holds **CollectionObject** or **FieldOccurrence**, and stays empty but present
  for a record without a specimen, so the columns line up in a spreadsheet; the
  name itself is copied without a suffix and without the info button (ts,
  2026-12-08; before, the type was appended to the name as "(CollectionObject)").
  The cell marks it with `data-copy-extra`, which `tableClipboard.js` turns into
  one more cell. A Raw Label copies as it reads, "now" and the accepted name
  included. The extra column is for copies of rows: a selection within a
  single cell gets none, and if it touches nothing marked `data-copy-text` or
  `data-copy-ignore` (a few words of a Raw Label, say) the browser copies it
  as usual. Header sort/filter controls are omitted from copied tables. The
  shared copy handler supplies both TSV and escaped HTML for spreadsheet paste.

Advanced is loaded as a separate asynchronous component. It reads the whole
taxon from `/biological_associations/basic` — the same cheap, precomputed index
the old panel used, with `otu_query[coordinatify]=true`, `otu_query[otu_id][]=...`
(species pages) or `otu_query[taxon_name_id][]=...&otu_query[descendants]=true`
(above species), and `extend[]=object,subject,biological_relationship,taxonomy,`
`biological_relationship_types` — but through `fetchAllAssociationPages` at
`per=3000`, so every record is in hand before anything is shown. Measured against
the live API: 490 records (genus *Hypera*) are one request of 238 KB in 2.3 s;
2882 (Curculionidae) are one request of 1.26 MB in 8 s; 3554 is the whole
project. The Field Assistant already reads the same volume as the panel's opening view, so
this is a cost the page was paying anyway, and it is paid once instead of once
per page turn. `ADVANCED_MAX_ROWS` stops the collection at 10 000 records with a
warning line rather than reading without end. Every index response is validated;
the first anomaly is the one reported.

Nothing is published until names and families are complete, so the table appears
finished rather than rewriting its own cells while being read. That means two
enrichments on the critical path:

- **OTUs** (`loadOtusByIds`, three batches in flight), because only the OTU
  payload carries the accepted TaxonName the name columns display. Synonyms are
  then resolved through the same `resolveAcceptedNames` helper the Field Assistant and Raw
  data use, which costs one batched request and nothing at all without synonyms.
- **Classification** (`loadAdvancedClassification`), which walks the parent chain
  level by level over `/taxon_names?taxon_name_id[]=…`, 100 ids per request,
  sharing every ancestor between rows. It yields Family, Subfamily, Tribe and the
  genus OTU at once. Advanced no longer uses `loadTaxonomicFamilies`: that helper
  spends one `/taxon_names/:id?extend[]=ancestor_ids` request **per name**, which
  is fine for a 50-row page (~11 requests) and impossible for a whole taxon
  (1061 names without a family on the project root). The Field Assistant and Raw data still
  use it through `enrichAssociationFamilies`.

`fillAssociationFamilies` still runs as a pure pass before publishing, because
the index is not consistent about `family`: the same OTU can carry one on one
record and none on the next. An OTU with no TaxonName at all — OTU 738229
*Vicia angustifolia* on the *Hypera postica* page, for instance — has no
ancestry to fall back on and keeps an empty Family, exactly as before.

Annotations stay progressive and batched per kind — one request per 100 records
for citations, one for depictions, and so on, never one per row. The citations
batch resolves the Sources it refers to in one further `/sources?source_id[]=…`
request (92 distinct sources across the whole project) before it is published,
so a reference is never briefly linked and then demoted, and the modal opens
without another round trip. The lazy per-association citation fetch remains only
as the fallback for a record whose source text was not resolved.

An index response that contradicts itself — a repeated record inside a page, a
record total smaller than the page, a page count that does not match the total —
no longer discards the response. The affected header is ignored and derived from
the data, repeated records are kept once, and the view shows what was read with
a warning line and a Retry. Only a response that cannot be attributed to the
requested page, or that carries a record without an id, still fails outright.

On a species page Advanced keeps the current-OTU scope, so it can legitimately
be empty even when the Field Assistant has descendant associations: the page's own OTU may
have no direct biological associations. Advanced reports that successful empty
state separately from a failed request; use Field Assistant or Raw data for the
higher-rank descendant scope.

`advancedAssociations.js` contains pure row/filter/sort functions;
`loadAdvancedAssociations.js` contains paginated API joins;
`AssociationSelectionMenu.vue` reuses the panel's anchored popover and global
TaxonPages inputs/buttons. In R terms, Advanced performs its joins once and then
`filter()`, `arrange()` and the page slice all operate on the complete table.

The panel owns rows, taxa and classification; `AdvancedAssociationsTable` owns
only the page number, the settings and the annotations. There is no server page
left to disagree about — the arrangement that let a stray write request a page
the reader never chose no longer exists, and neither does the `page-change`
round trip that made a click take a second to become visible.

`VSpinner` is an opaque overlay across the whole card, so it is raised only when
there is nothing to cover: the first build of the view. A retry from the warning
line reloads with rows already on screen and leaves the card uncovered,
announcing itself through `advancedLoadState` and the inline loading line.

## Download (all data, any view)

ts, 2026-12-08. A button with the download icon sits on the right of the panel
heading "Biological associations (N)". It saves every biological association
of the taxon as one tab-separated file, `biological_associations_<taxon>_<date>.tsv`
(UTF-8 with byte order mark, so Excel keeps umlauts), whichever view is open
and regardless of Advanced's filters or the relationship dropdown. The scope
is the taxon with everything below it, coordinatified (`downloadScopeParams()`:
`otu_query[taxon_name_id][]` + `otu_query[descendants]`), on every rank: a
species page's file holds its subspecies too (ts, 2026-12-08; Advanced on a
species page reads that OTU's own records only). An OTU page without a
TaxonName falls back to that OTU. Capped like Advanced at `ADVANCED_MAX_ROWS`.

Nothing loads until the button is pressed, so the panel's own loading is
unchanged. On a press the panel reuses what it already holds and loads the
rest; the spinner replaces the icon meanwhile. A short line left of the button
says what went wrong, with a Retry ("The download could not be prepared.",
"Some specimen records could not be loaded."); the tooltip says it too. When
the index itself was odd, the file is still saved and the line says so in
amber ("The file holds the first 10000 records only.", "The file may be
incomplete: ..."). Repeated rows, which coordinatify produces routinely, are
dropped without a word (`isHarmlessIndexIssue`).

1. Index rows, names and classification: Advanced's if it has loaded exactly
   this scope (above species rank) and nothing in it is missing
   (`advancedRowsComplete`: no index issue beyond repeated rows, no failed
   taxonomy), otherwise the same requests Advanced makes (`/biological_associations/basic`,
   `/otus`, the parent-chain walk), kept apart from Advanced's own state.
2. Annotations: `loadAdvancedMetadata` for citations, asserted distributions,
   depictions, tags and data attributes, two kinds at a time; kinds the
   Advanced table already loaded for the same rows are taken from it
   (`defineExpose({ metadata })`).
3. Specimens: `loadSpecimenDwc` (`/dwc_occurrences`, 50 ids a request, 3 in
   flight) for every CollectionObject/FieldOccurrence, skipping records the
   Field Assistant or Advanced already hold. About seven requests in flight in
   all, below the limits in the next section. Annotations and specimens are
   awaited together (`Promise.allSettled`), so a failure on one side does not
   leave the other running unobserved.

A second press on the same taxon reuses everything and makes no request. After
a failure, what did arrive (annotation kinds, specimen records) is kept, and
the next press asks only for the rest. After a press whose index had a warning,
the next press reads the index again (and with it the annotations, which are
per record); specimen records already in hand are kept. The row cap is the
exception: reading again would stop at the same row, so that index is reused.

A file is only saved complete (ts, 2026-12-09): if any specimen's DwC record
cannot be loaded, no file is written and the line beside the button offers a
Retry, rather than a file with holes in its locality, date and collector
columns. The same holds for annotations.

A download belongs to the taxon it was started for (ts, 2026-12-09). It
carries on when the reader moves to another taxon or leaves the panel, and its
file is saved when it is ready, named after that taxon; scope and file name
are read when the button is pressed. The button spins only on that taxon's
page, so another taxon can be downloaded meanwhile. A failure of a download
for a taxon no longer on screen shows no message (it would sit beside another
taxon's button). The
columns (`associationExport.js`, tested in `associationExport.test.js`): the
TaxonWorks association ID; for Subject and Object the current name with
authorship, the name as recorded (the synonym the record was entered under,
else the current name), family, subfamily, tribe, genus, subgenus, species
epithet, authorship, anatomical part, record type and ID, OTU ID, and the
specimen's catalog number, country, state/province, county, locality,
latitude, longitude, date, collector and determiner from its DwC record; then
relationship, citations, full references, citation notes (collector or
determiner names the index files as citations), asserted distributions
("(absent)" marked), depictions (Present/Absent), tags and data attributes
("name: value"). Several values in one cell are separated by "; ". Cells are
written so a spreadsheet cannot misread them (`tsvCell`): text starting with
= + - @ gets a leading `'` (numbers such as -33.5 stay numbers), and a cell
holding `"` is quoted with the quote doubled, which `read.delim()` and
`readr::read_tsv()` read back as one value. Uses
TaxonPages' own `downloadFile` (`@/utils`) and its download button look
(`IconDownload`, `IconSpinner`, as in the DwC filter). Checked with a mock
(project files `ba-panel/fulldownloadcheck.mjs`), not yet live.

## View switches (ts, 2026-12-08)

Switching between Raw data, Field Assistant and Advanced no longer re-reads
what another view already has:

- **One index read per taxon** (`indexRequestCache.js`): every
  `/biological_associations/basic` request goes through `indexApi`, a
  memoised `makeAPIRequest.get` keyed by path and parameters (`extend[]` left
  out; `/basic` never reads it, TaxonWorks 0.68.0 basic.json.jbuilder). Raw
  data's summary reads the combined `otu_query` index and the two directional
  ones; the Field Assistant (above species) then takes the directional ones
  and Advanced (above species) the combined one from memory, and the download
  as well. Cleared on a change of taxon and by every Retry, so a retry asks
  TaxonWorks again. A failed request is not kept.
- **OTUs shared**: Advanced starts from the OTUs the summary or Field
  Assistant loaded (and the other way round, `knownOtus()`); only missing ones
  go to `/otus`, and `resolveAcceptedNames` completes accepted names as before.
- **Raw data records kept**: every record Raw data has built (`rawRecordCache`,
  up to 3000, newest kept) comes back without a request or spinner, and Raw
  data returns to the page it was left on after a visit to another view (not
  for a drilled-down group; a new relationship selection starts at page 1
  again). Until 2026-12-22 whole pages were kept (`rawPageCache`, 30 pages);
  see "Raw data pages from the index" below. Records from a page whose
  optional parts fell back to less (a specimen inventory, families, accepted
  names, image sources or OTU links whose own requests failed) are shown but
  not kept. An OTU-link lookup another panel started and that fails is not
  noticed: `_shared/otuLink.js` is left unchanged on purpose (ts, 2026-12-09),
  so such records may stay in memory with fallback names until a Retry or a
  change of taxon. Every Retry empties the store, so a gap is not served
  again from memory.
- **Field Assistant and Raw data keep their own rows**: the Field Assistant
  stores its index in `standardAsSubjectRows`/`standardAsObjectRows` and
  `standardHasExcluded`. Until 2026-12-08 it wrote over Raw data's
  `summaryAs*Rows` and `hasExcludedAssociations`; above species rank those come
  from other indexes (the directional pair), so a Field Assistant visit changed
  Raw data's relationship list and its paging by id on genus pages. A drilldown
  out of the Field Assistant pages by the Field Assistant's rows; the Raw data
  button leaves such a drilldown for Raw data's own records.

Mock check (project files `ba-panel/viewswitchcheck.mjs`, genus page, 120
records), requests per step before → after: Raw page 2 → Advanced 5 → 3 (only
its citations), → Field Assistant 2 → 0, → back to Raw data 5 → 0 (and on
page 2 instead of page 1), → page 1 again 5 → 0. Not yet measured live.

## Raw data pages from the index (ts, 2026-12-22)

Changing the relationship selection or the page size used to empty Raw data's
table and ask TaxonWorks for the whole page again: five requests
(`/biological_associations`, `/depictions`, `/asserted_distributions`,
`/citations`, `/basic`) for every new combination, plus
`/biological_relationships` once. ts chose variant B of three:

- **Pages are cut from the index.** The index Raw data reads first anyway
  (`summaryScopeRows`, every record of the taxon query whose participants carry
  a name) is filtered by the relationship selection and an opened group, sorted
  by id and sliced into pages (`rawScopeRows()`). TaxonWorks' API pages
  `/biological_associations` in the same order (`api_index` orders on
  `biological_associations.id`, TaxonWorks source), so a page holds the same
  records as before; with unnamed OTUs excluded the set is the same and the
  order is now strictly by id. This is the strategy of 2026-12-05 (ts: Raw data
  should load like Advanced), which went with the restore to 53adbce on
  2026-12-08. The records shown still come from the live
  `/biological_associations` endpoint; only which records belong on a page
  comes from the index. The relationship filter matches the names the index
  lists instead of looking up relationship ids.
- **Records are kept, not pages** (`rawRecordCache`, above). A page whose
  records were all shown before needs no request at all: a relationship
  switched back on, 100 → 50 per page, a page visited again, and also a new
  selection whose first records were already loaded. Otherwise only the
  missing records are asked for, by id (`fetchRawRecords()`); 50 → 100 asks
  for the 50 new ones.
- **The table stays on screen while loading.** Relationship changes, the page
  size and the page buttons (`keepRows`) leave the current table in place,
  dimmed (`.raw-table-busy`, `aria-busy`), until the new page is ready; the
  "Loading association records…" line is then for screen readers only, so the
  table does not jump. Opening a group or switching the view still starts
  with an empty table.
- **No loading ahead.** Reading the rest of the taxon in the background (variant
  C) would make every change instant but put more requests on the shared
  server on every visit; that goes against "fewer requests is the lever" above
  and against the view-switch decision of 2026-12-08 (no idle or hover
  preloading), so it was not built.

Mock check (`ba-panel/rawreloadcheck2.mjs` and `rawreloadcheck3.mjs`, genus
page, 240 records, 4 relationships, 300 ms per request), before → after: a new
relationship selection 5–6 requests with the table empty for 0.6–0.9 s → 5
requests with the table dimmed; after 100 per page, back to 50 and switching
off "reared from" and then "feeding on": 6 and 5 requests → 0 and 0; 50 → 100
asks for 50 ids instead of 100. Page contents identical to before in every
step; with unnamed OTUs (`rawexcludedcheck.mjs`) the same 213 records over all
pages, now in id order. Not yet measured live.

## Request pool and concurrency limits (speed-up from PR #1)

Re-applied 2026-12-08 (ts) after the panel was restored to 53adbce: the loader
layer of PR #1 "Speed improvement" (commits afd646d and 06c72a7, merged as
723389f), unchanged. Its Raw data column-filter part is not included, because
Raw data has no column filters in this state.

- Batched loads run as a **pool** (`concurrency.js`, `mapWithConcurrency()`)
  instead of in rounds: a new request starts as soon as any one finishes, so a
  slow request no longer holds back the ones queued behind it. Results keep
  the input order; a change of taxon or view stops the pool (null, like every
  other loader here); after a failed request no new one starts. Used by
  `fetchRowsInBatches()` (and so `loadOtusByIds()`, 3 at once),
  `loadAdvancedMetadata()` and the Field Assistant's inventories.
- Field Assistant inventories: 6 at once (`DWC_CONCURRENCY`), see "API calls".
- Advanced metadata: 2 batches of 100 ids per kind
  (`DEFAULT_METADATA_CONCURRENCY`), the same peak load as before. Advanced
  loads up to five kinds at once (tags, attributes, depictions, areas,
  citations); 4 each would put 20 requests in flight, past the ~12 the shared
  server takes without slowing down. `METADATA_CONCURRENCY` (4) was measured
  for Raw data column filters, which this state does not have; nothing in the
  panel uses it now.
- `loadSpecimenDwc()`, used by the download: asks `/dwc_occurrences` for
  exactly the specimens an index refers to, 50 ids a request
  (`SPECIMEN_DWC_BATCH_SIZE`; the server resets the HTTP/2 connection for a URL
  of ~6.4 KB, 100 ids, and every other request in flight fails with it), 3 at
  once (`SPECIMEN_DWC_CONCURRENCY`). On Curculionoidea that was 16 requests
  instead of 297 per-OTU inventories. Every record that comes back has to be
  one of the specimens asked for (`assertRequestedSpecimens`); a server that
  ignored the id subquery would otherwise page through the whole project's DwC
  records. Not yet confirmed live that TaxonWorks applies the subquery.
  `familiesByName()`/`withFamilyByName()` are the Field Assistant's family
  fallback by name, shared with it.

Do not raise these limits for the second or so they would gain on a shared
server; fewer requests is the lever that matters.

## Configuration

Set via `bind:` in `taxa_page.yml`, same mechanism as `subMaxImages` on the gallery panel:

```yaml
- - - id: panel:biological-associations-v2
      bind:
        collapseAboveRank: 'GenusGroup'
        collapseThreshold: 15
```

| Prop | Type | Default | Description |
|---|---|---|---|
| `collapseAboveRank` | String | `'SpeciesGroup'` | Rank-group cutoff, inclusive: this rank and anything narrower (e.g. `'GenusGroup'` → genus, species, infraspecies) shows the flat per-record table in Raw data view; anything broader always shows the grouped family/genus summary. One of `'HigherClassificationGroup'`, `'FamilyGroup'`, `'GenusGroup'`, `'SpeciesGroup'`, `'SpeciesAndInfraspeciesGroup'` (same values as `rank_group` elsewhere in `taxa_page.yml`). |
| `collapseThreshold` | Number | `Infinity` | A flat-eligible page still escalates to the grouped summary if its record count exceeds this. `Infinity` (the default) disables the escalation. |

In Raw data view, a flat-eligible page (per `collapseAboveRank`) loads the flat table first; if its total exceeds `collapseThreshold` it then re-fetches as the grouped summary instead. Pages above the rank cutoff go straight to the grouped summary and never pay for the flat fetch.

**This project (ts, 2026-12-08):** `collapseAboveRank: 'GenusGroup'` and no
`collapseThreshold`. Raw data pages the records on every genus-group page
(genus, subgenus) and species-group page, however many there are; family-group
pages (family, subfamily, tribe, subtribe) and everything above, the project
root included, keep the Family/Genus summary and page only after a group is
opened. Until then it was `'SpeciesGroup'` with `collapseThreshold: 15`.

On those summary pages "Group by" offers **Family**, **Genus** and **None**
(ts, 2026-12-08). None drops the grouping and shows every record of the taxon
in the paged table, exactly as a genus page does: same 50 / 100 dropdown,
page buttons, relationship filter and header count (`groupBy` 'none',
`canGroup`/`showSummary` and `setGroupBy()` in the panel). The Group by row
stays above the table, so Family or Genus brings the summary back at once from
the index already loaded. The choice is saved for the browser session like the
view and the page size, under its own key (`RAW_GROUP_BY`,
`readRawGroupBy()`/`writeRawGroupBy()` in `viewModePreference.js`, restored in
`restoreViewMode()` before the first request), so the next taxon page, a new
tab or a reload opens with the same grouping; anything unknown falls back to
Family. Mock check: project files `ba-panel/reviewfixcheck.mjs none` (family
page: None → 50 rows, 3 pages, 119 in the header; page 2 kept across a visit
to Advanced; Genus and back to None without a request; None still chosen
after a reload).

Whenever Raw data shows the paged table (a flat page, Group by None, or a
group opened from the summary or from the Field Assistant), a **50 / 100** dropdown followed
by "per page" sits above it, in the slot where Advanced shows its own
(`RAW_PAGE_SIZES`, `readRawPerPage()`/`writeRawPerPage()` in
`viewModePreference.js`, `setRawPerPage()` in the panel). Changing it keeps the
first visible record in view, like Advanced (records 51–100 at 50 per page are
page 1 at 100 per page). The choice is kept for the browser session like the
view itself, under its own key, separate from Advanced's page size; the `per`
prop is only the starting value. The summary has no dropdown.

`collapseAboveRank` decides only Raw data's summary. Advanced and the Field
Assistant follow their own rule (`isSpeciesRankPage`): a species-group page
reads the page OTU (Advanced) and the shared `otu_query` index (Field
Assistant), every broader page the TaxonName's descendants and the directional
indexes, exactly as with the earlier `'SpeciesGroup'` setting. Following
`collapseAboveRank` would have sent a genus page in Advanced to the genus OTU's
own records only.

## Differences from the built-in panel

- **Depictions** shown as thumbnails inline in the table; clicking opens the shared `../_shared/ImageLightbox.vue` with figure label, attribution, and source reference
- **Asserted distributions** shown as a list of area names per row (absent records struck through)
- **Citations** shown as clickable short references (e.g. "Masur & Wartmann, 2025:93"); clicking opens a modal with the full formatted reference, with URLs rendered as clickable links
- Order and Genus columns removed to reduce horizontal clutter
- Families are resolved for OTUs, FieldOccurrences and CollectionObjects where
  classification is available; unresolved families remain blank.

## API calls

Advanced uses the same primary request as the built-in panel:
`/biological_associations/basic` with `otu_query[coordinatify]=true`,
`otu_query[otu_id][]=...`, the five legacy `extend` values, and one `page`/
`per` pair. Pagination is read from `pagination-page`,
`pagination-per-page` and `pagination-total`. This bounded page-wise flow is
intentional: it avoids the browser slowdown caused by loading the complete
association index before rendering Advanced.

In Raw data view, after loading the records of the page that are not in memory yet (one call to `/biological_associations?biological_association_id[]=...&extend[]=...`, see "Raw data pages from the index"), four additional batch requests are fired in parallel:

1. `/depictions?depiction_object_type=BiologicalAssociation&depiction_object_id[]=...`  
   Returns depiction records for associations on the current page.

2. `/depictions/gallery?depiction_id[]=...`  
   Returns full image data in one call: thumb/original URLs, figure label, and attribution. This is the same endpoint used by the gallery panel internally (`useGallery.js`).  
   Followed by one batch call to `/images?image_id[]=...&extend[]=source` to fetch publication sources for all images at once.

3. `/asserted_distributions?biological_association_id[]=...`  
   Returns asserted distribution records grouped by association ID.

4. `/citations?citation_object_type=BiologicalAssociation&citation_object_id[]=...&extend[]=source`  
   Returns citation records with the full source object embedded — no separate `/sources` call needed.

The depiction, gallery, image-source, distribution and citation lists consume
all server pages, including server-capped page sizes. Stale loads stop paging.

## Lightbox

The shared `../_shared/ImageLightbox.vue` (see `../_shared/readme.md`). A BA plate is
not an Otu/CO/FO depiction, so `makeGalleryImage()` shapes each image with the plate
text as top-level fields the lightbox renders as a caption block (label bold, caption
beneath) rather than a fake `depictions` entry:

- `figure_label` — plate label, shown bold
- `caption` — free-text caption, shown beneath
- `attribution.label` — copyright and license
- `source.label` — full publication reference with clickable URLs
- `depictions: []` — no Otu/CO/FO structure, so no name block and no ⓘ button

## Notes

- `useOtuPageRequest` is called with key `panel:biological-associations-v2` to avoid cache collisions with the built-in panel
- The `citations` plain string from the basic endpoint is kept as a fallback for rows where no structured citations are found via `/citations`
- The subject/object "ⓘ" button opens `../_shared/DwcTable.vue` (shared with PanelMapV2 and PanelGallery — see `../_shared/readme.md`). A subject/object can be an `AnatomicalPart` wrapping a CollectionObject/FieldOccurrence (e.g. a nidus) rather than the specimen directly; `resolveSpecimenRef()` in `makeBiologicalAssociation.js` parses the wrapped specimen's type+id out of `object_label` so locality/collector lookup and the info button still work for those rows
- **Label cell for a CO/FO entity:** a CollectionObject/FieldOccurrence subject or object has no clean taxon-name span in its `object_tag` — only a catalog-string `object_label` (`"FieldOccurrence 5000; <uuid>; <locality>"`). The panel resolves the determination name from the specimen's DWC record (`scientificName`, authorship included), fetched in the same per-OTU `dwc.json` call that supplies the Area-column locality. `buildLabelParts()` renders it italic-name + roman-authorship and the template links it to the OTU page; the "Collection Object"/"Field Occurrence" tag + ⓘ button are unaffected. When the entity is an `AnatomicalPart` wrapping the specimen, its part name stays as a `"Nidus of …"` prefix. Falls back to the raw `object_label` only when no DWC record is found (undetermined specimen, or one absent from the OTU inventory).

## Verification

```bash
node panels/PanelBiologicalAssociationsV2/makeBiologicalAssociation.test.js
node panels/PanelBiologicalAssociationsV2/standardAssociations.test.js
node --test panels/PanelBiologicalAssociationsV2/panelBehavior.test.js
node --test panels/PanelBiologicalAssociationsV2/advancedAssociations.test.js
node --test panels/PanelBiologicalAssociationsV2/advancedTable.test.js
npm test
npm run build
```

`advancedTable.test.js` runs `AdvancedAssociationsTable.vue`'s own `<script setup>`
through the same fake HTTP boundary as `panelBehavior.test.js`. That component is
where the Advanced page number and the metadata loading live, and the panel-level
suite replaces every `.vue` import with `{}` — so anything only reachable there
was previously untested. It covers the batched citation request across every
record, metadata starting when the view becomes active, turning a page without a
single request, a filter reaching a record that is not on the visible page, the
filter menu offering values from records that are not on screen, sorting ordering
all records rather than one page, a filter returning to page 1 while a column
change leaves the reader put, a new page size keeping the first visible record in
view, the count line's records and page, the name and authorship switches reading
the panel's classification (they rebuild rows outside `displayRows`, so a name
filter would otherwise translate into a family that does not exist), and
fetching each metadata kind once when two watchers fire in the same tick.

The panel-level suite adds reading every index page before publishing, the
batched ancestor walk supplying families with no per-name `/taxon_names/:id`
lookup left on the Advanced path, an index family copied across records of the
same OTU, the accepted-name resolution for a synonym OTU,
the first index anomaly being the one reported, and the card-wide spinner staying
down when a retry reloads rows that are already on screen.
`advancedAssociations.test.js` covers what may be linked in the Citations column:
a publication is a reference with its full text, a `Source::Verbatim` credit and
an index collector name are dimmed notes, and both remain selectable in the
column filter. `standardAssociations.test.js` covers the bulk-load concurrency
returning identical rows in identical order, abandoning a stale bulk load, and
the row ceiling stopping with a labelled partial list. For the Records dot,
`standardEvidence.test.js` covers the frozen mark order and its theme tokens,
the best mark being the strongest category a row has (and `null` for a row with
nothing classified), all three categories surviving a row with no counts, the
breakdown listing only the categories a row has, and the accessible name built
from them; `standardTable.test.js` covers the one dot a row paints for each
evidence mix, opening and closing one row, a second row moving
the single popover rather than adding one, `closeMarks` clearing the click and
hover flags together, hover being ignored without a hovering pointer (otherwise
a tap leaves the popover stuck open), and a row leaving the table taking its
popover with it. `viewModePreference.test.js` covers the saved view: the three
views keeping their labels and their order, a choice read back by the next page
and the next tab, the preference dying with the browser session, a stored view
the panel no longer has falling back to Raw data (and an unknown one
never being written), and blocked storage leaving the default in place instead
of throwing (tests added 2026-12-08; the text above had described them before
they existed). The same file tests Raw data's Group by choice (order and
labels, Family by default, read back, unknown values ignored, gone with the
session). The restore on mount (`restoreViewMode`) and a Records
drilldown into Raw data leaving the saved view alone (`showStandardRecords`)
have no unit test: the panel itself is only checked in a browser.

Each of these was checked once against the defect it exists for, by
reintroducing that defect in a throwaway copy under `panels/.redcheck/` — never
in the files the dev server is watching, which is what produced a half-applied
served module on 2026-09-16.

Regression cases cover FO-only associations, multiple OTUs of one taxon,
wrapped parts, colliding CO/FO IDs, both directions, higher ranks, alphabetical
ordering, complete server pagination and stale requests. Component-setup tests
also cover Field Assistant/Raw data transitions, filter threshold changes, and metadata
pagination using a fake HTTP client. OTUs without TaxonNames and placeholder
families have dedicated regression cases.

Advanced regression cases cover independent synonym switches, preserved name
filters, complete subspecies names, default relationships, attribute/value pairing,
rank/group session isolation, HTTP session support, bounded metadata batches,
shared ancestry caching and stale view transitions. Browser checks on 2026-09-14
covered Dianthus carthusianorum (FO details), Hypera conmaculata (both synonym
directions), Ixapion variegatum (attributes and subspecies), Donus elegans (tags),
Adosomus roridus (depictions and reference modals), and Hypera (490 records,
pagination and global filtering). New-tab persistence and rank/group
resets were checked; menus were verified at 390 px in both themes. A temporary
browser fixture verified actual copy events with FO/CO suffixes and icon text
(since 2026-12-08 a separate Record type column, checked against a mock).

The later Advanced updates were checked on the same date: all relationships;
centered 50/100 selection; optional tribes on both
sides; full original/accepted pairs with optional roman authorship; preserved
name filters; transparent buttons with gray/blue outlines; and exclusion of Donus elegans' unnamed
plant OTU in all three views. Regression tests additionally exercise exclusion
before Raw data page slicing/counting and migration of removed settings. Mobile
menus were checked at 390 px in dark and light themes. The three-click sort cycle
restores the exact original order and neutral button. Depictions/Area default to
hidden; one Data attribute option toggles both columns. Citation short labels
and the individual Reference modal match Raw data (Skuhrovec, 2005b:228); citation
filters and Field Assistant's separate legacy/undefined defaults were also checked.
The production build is also required; if the local read-only `node_modules`
environment prevents it from writing its generated source asset, that
environmental limitation is reported separately from source/test failures.
