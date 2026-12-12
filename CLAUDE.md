# TaxonPages — Curculionoidea project

Git repo root: `taxa/` (i.e. `/home/jakobj/Data/01Aktuelle_Projekte/0_TaxonWorks/TaxonPagesDev/taxa`).


TaxonPages is distributed as the NPM package `@sfgrp/taxonpages`. This project consumes it — custom panels, config, and components live locally; the framework comes from `node_modules`.

API: `https://sfg.taxonworks.org/api/v1` · token in `config/api.yml`.
Dev server: `npm run dev` → http://localhost:5173/ (SPA) · `npm run dev:ssr` → http://localhost:6173/ (SSR)

## Project layout

```
taxa/
  panels/          ← custom panels (all work happens here)
  config/          ← api.yml, taxa_page.yml, style/theme.css
  components/      ← local component overrides
  node_modules/@sfgrp/taxonpages/src/  ← package source (read-only)
```

Custom panels each need a `main.js` (registers the panel id) and are wired up in `config/taxa_page.yml`.

### Panel naming
- `Panel<Name>V2` (`panel:<name>-v2`): a panel we rebuilt ourselves to replace a package panel (PanelMapV2, PanelContentV2, ...).
- `OverlayPanel<Name>` (`panel:overlay-<name>`): renders the package panel unchanged and only changes its rendered HTML (curator-mode pencils; `OverlayPanelNomenclature` removes TaxonWorks UUIDs from type lines). Never a copy of the package code. Swap it in for the package panel in `config/taxa_page.yml` and leave the original line commented out. See `panels/_shared/curatorMode/readme.md`.
CLI: `taxonpages package list/add/remove/unpack` manages panels and packages.

### For CLAUDE
- List of feature requests for TaxonWorks. Append if a new need is arising (ask me first): `docs/TaxonWorksWishlist.md`
- To do list for CLAUDE: `docs/Task_toDo.md`
- TaxonWorks API documentation: https://github.com/SpeciesFileGroup/taxonworks_api (local copy may be available)
- TaxonWorks source repo: https://github.com/SpeciesFileGroup/taxonworks (local copy may be avalable)
- TaxonPages framework source (the actual npm package's upstream dev repo, SpeciesFileGroup/taxonpages, forked as weevil-see/taxonpages): sibling directory `../taxonpages` (i.e. `TaxonPagesDev/taxonpages`). Its `setup` branch there is just a config scaffold; the real framework source history is on its `development` branch. Currently running `@sfgrp/taxonpages` v0.7.4 there vs this project's pinned v0.7.2 — useful for checking what changed before upgrading, or for reading the framework's own panel/service code when `node_modules` alone isn't enough context.

## Critical: path alias

`@/` resolves to **`node_modules/@sfgrp/taxonpages/src/`**, NOT to the local `taxa/` tree.
So `@/utils/request`, `@/components/...`, `@/constants/objectTypes` etc. all come from the package.

## Framework internals: panel/module discovery

Verified against the framework's own `src/plugins/vite/discoverPackages.js`: a `panels/<Name>/` folder
only registers as a real panel if it contains a `main.js` (`discoverLocalPanels` filters on
`existsSync(.../main.js)`); a `modules/<name>/` folder only registers as a module if it has a `router/`
subdirectory. This is why `panels/_shared/` and `panels/_gbifShared/` (no `main.js`) are silently
invisible to the panel system, not an assumption, confirmed from source.

The framework also ships its own built-in panels
(`node_modules/@sfgrp/taxonpages/src/modules/otus/components/Panel/*`) and, notably, its own built-in
dichotomous-key viewer at `node_modules/@sfgrp/taxonpages/src/modules/keys/` (built on a `VuePinpoint`
library, an entirely different UI/architecture from ours). Per the framework's local-folder-priority
rule, this project's own `modules/keys/` fully shadows and replaces that core module, the core keys
viewer is dead code as far as this project is concerned. Don't be confused finding "keys" in both
places; only this project's own `modules/keys/` is ever reached.

## Tailwind v4 — color utilities

Use `text-secondary`, `bg-secondary`, `border-secondary` (maps to `--color-secondary`).
**`text-secondary-color` is NOT a valid utility** — generates no CSS. It looks fine on `<a>` tags (browser default link color) but silently fails on `<span>`, `<div>`, `<button>`. All occurrences have been purged; do not reintroduce it.

Other useful tokens: `text-base-content`, `bg-base-foreground`, `border-base-muted`, `text-secondary-content`.

### Surface / background tokens — the vanilla scheme (theme-safe in dark + light)

The color palette is always derived from the TaxonPages package's own `VCard.global.vue` / `VModal` / `theme.css`, individual panels should never have their own color palette. Every panel and
component should follow it so dark mode stays readable:

| Role | Token |
|---|---|
| Page background (the ground the layout paints) | `bg-base-background` |
| **Panel / card / any raised surface** — where your content and text live | `bg-base-foreground` + `text-base-content` |
| Muted label / secondary text (labels only, never values) | `text-base-soft` |
| Border between surfaces | `border-base-muted` (a.k.a. `border-base-border`) |
| Nested raised block inside a card | keep it `bg-base-foreground` and separate it with a **border** — or `bg-base-muted`. Never a different fill just for "depth". |
| Accent / link text | `text-secondary` (standing `text-base-content`, `hover:text-secondary` for in-content links) |

**Rules that keep dark mode legible:**
- **Never put content on `bg-base-background`.** In dark mode it is near-black; text sitting
  directly on it (especially default `text-base-content` / white) is white-on-black and reads
  as broken. Content always sits on `bg-base-foreground`.
- **Don't distinguish sibling cards by fill.** Same `bg-base-foreground`, separated by a
  border (optionally a subtle `--tp-card-shadow`). A "recessed" darker fill inverts in dark
  mode. (This is why `modules/keys/components/GuidedChoice.vue` was reverted from
  `bg-base-background` to `bg-base-foreground` — 2026-08-30.)
- **`*-content` colors are text-on-fill only.** `text-secondary-content` / `text-primary-content`
  are white and are only legible *on* `bg-secondary` / `bg-primary`. On a card they are
  invisible (white-on-white in light mode). Use `text-secondary` / `text-base-content` instead.

### Every colour is a theme token — no literals

Enforced across `panels/` `components/` `modules/` as of 2026-08-30 (audit + purge).

**Never use:**
- Tailwind's default palette — `text-red-500`, `bg-blue-600`, `text-gray-400`, … (any
  `<util>-<colour>-<number>`). Every one is a fixed sRGB value that ignores the theme.
- hex / `rgb(...)` / `hsl(...)` literals in `.vue` / `.js` / `style` blocks.
- arbitrary colour values — `bg-[#4c9c2e]`, `text-[rgb(...)]`.

**Use instead** — the token utilities the package's `@theme` generates (all resolve to a
package `--tp-*` var; the whole set is re-tintable from `config/style/theme.css`):

| Purpose | Utilities |
|---|---|
| Surfaces / text / borders | `*-base-background`, `*-base-foreground`, `*-base-content`, `*-base-soft`, `*-base-muted`, `*-base-border`, `*-base-lighter` |
| Brand | `*-primary`, `*-primary-content`, `*-secondary`, `*-secondary-content` |
| Status | `*-danger`, `*-success`, `*-warning` (package-provided — portable to any TaxonPages repo) |
| Map categories | `*-map-georeference`, `*-map-aggregate`, `*-map-asserted`, `*-map-type-material`, `*-map-collection-object`, `*-map-field-occurrence` |
| Chrome | `*-footer-*`, `*-scrollbar-*`, `*-card-shadow`, `*-card-border`, `*-tree-line` |

**One carve-out:** `text-white` is allowed *only* as the label colour on a saturated status
fill (`bg-danger`/`bg-success`/`bg-warning`) or a map-category disc — this is what the
package's own `VButton` solid variants do. Never `text-white` on a `base-*` surface.

**A colour a panel needs that has no package token** (e.g. a brand green, a data-series
accent): do **not** add it to `config/style/theme.css` or `config/vendor/tailwind.css`
`@theme` — a distributed panel wouldn't carry those, so the class would generate no CSS.
Instead put a plain CSS custom property in a `*-tokens.css` beside the panel and import it
from the panel:
- generic → `panels/_shared/panel-tokens.css`; feature-scoped → e.g. `panels/_gbifShared/gbif-tokens.css`
- prefix `--pp-` ("project panels"), define in `:root` **and** `.dark`
- consume as `var(--pp-<name>)` via inline `:style` or a scoped class — never a `bg-*`/`text-*` utility
- a host repo can still retint it by redefining `--pp-<name>` in its own `:root`

Existing: `--pp-accent-identified` (phenology "Identified" series), `--pp-gbif` (GBIF green), `--pp-type-label` / `--pp-type-label-other` + `--pp-type-label-ink` (type-status chip: red for name-bearing types, yellow for paratypes and other type material, black print; picked by `typeLabelStyle()` in `panels/_shared/typeStatus.js`), `--pp-bio-chip` / `--pp-bio-chip-ink` / `--pp-bio-chip-ring` (green biological-association chip on specimen rows, same green as the package VBadge), `--pp-adventive` / `--pp-adventive-ink` (purple for anything tagged "Adventive": AD polygons and specimen markers on the map, via `--pp-map-adventive`, and the specimen chip from `panels/_shared/adventive.js` in the map popup, DwcTable and the specimen list).

## Vue whitespace condensing — rendering spaces between elements

Vite compiles Vue templates with `whitespace: 'condense'`. This silently strips:
- whitespace-only text nodes between elements
- leading/trailing whitespace in text nodes adjacent to block/virtual elements (`<template>`, `<em>`, `<RouterLink>`, etc.)

**Symptom**: "WordAuthor, Year" runs together with no space — most common when splitting a name into an `<em>` part and an authorship plain-text suffix.

**Wrong approaches** (both fail):
```html
<!-- space stripped between </template> and text node -->
<template v-if="plain"> {{ plain }}</template>

<!-- leading space stripped from text interpolation adjacent to element -->
{{ plain ? ' ' + plain : '' }}
```

**Correct fix**: move anything after a Vue element into a `<span v-html>`. Build the suffix as a computed HTML string (starting with `' '`) and escape user data with a small `escHtml` helper:
```js
function escHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}
const labelSuffix = computed(() => {
  // … build HTML string starting with ' ' …
  return parts.length ? ' ' + parts.join(' ') : ''
})
```
```html
<template v-else>{{ name.italic }}</template><span v-html="labelSuffix" />
```

Note the `<template>` closing tag and `<span>` opening tag are on the **same line** with no whitespace between them — that ensures the italic part and the span touch at exactly one boundary, which Vue condense does not strip.

## makeAPIRequest

Axios instance pre-configured with TaxonWorks base URL and `project_token`. Imported from `@/utils/request` or `@/utils`.

```js
import { makeAPIRequest } from '@/utils/request'

// As a function (GET shorthand used in the package):
makeAPIRequest('/collection_objects/123/dwc')

// As axios instance (preferred in custom panels):
makeAPIRequest.get('/images', { params: { per: 10, extend: ['depictions'] } })
makeAPIRequest.get(`/citations?${params}`)
```

**Use only for the TaxonWorks API.** For external APIs (iNaturalist, GRSciColl) use `axios` directly or `fetch`.

### Known API gap — institution names
TaxonWorks stores repositories internally (collection objects have a `repository_id`) but does **not** expose them via the public API. There is no `/repositories` endpoint and no `extend[]=repository` option on collection objects. The DWC endpoint only returns `institutionCode` (abbreviation, e.g. `"ZMUH"`) and `institutionID` (a GRBio URL). To resolve a full institution name, use GRSciColl (see `panels/_shared/DwcTable.vue` for the lookup implementation).

## Global components (no import needed)

VModal, VCard, VCardHeader, VCardContent, VSpinner, VButton, VPagination, VTable (+ cell/row variants),
IconClose, IconPlusCircle, IconSearch, RouterLink, ClientOnly, ImageViewer, GalleryImage, GalleryThumbnailList.

Full list in README.md.

VModal usage:
```html
<VModal @close="myRef = null">
  <template #header><div class="text-sm font-medium">Title</div></template>
  <div class="px-4 pb-4 text-sm" v-html="content" />
</VModal>
```
When inside a fixed overlay (like GalleryViewer), wrap in `<Teleport to="body">`.

## TaxonWorks depiction types

| `depiction_object_type` | Meaning | Name source |
|---|---|---|
| `Otu` | Direct OTU depiction | `dep.label` before `: ` |
| `CollectionObject` | Specimen image | DWC `/collection_objects/:id/dwc` → `scientificName` |
| `FieldOccurrence` | Field occurrence image | DWC `/field_occurrences/:id/dwc` → `scientificName` |
| `CollectingEvent` | Collecting event (ignore) | — |
| `null` / `undefined` | Synthetic (e.g. iNat) | `dep.label` is the taxon name |

**CO `dep.label` is a catalog identifier** (`"CollectionObject 123; uuid: (CollectionObject)."`) — never use it as a display name. Always use `scientificName` from the DWC endpoint.

**OTU `dep.label` format**: `"Genus species Author Year: figure description. (Otu)."` — name is everything before `: `.

## DwcTable component

Lives in `panels/_shared/DwcTable.vue` — shared across panels (same pattern as `panels/_gbifShared/`: a `_`-prefixed folder with no `main.js`, so the panel loader ignores it; plain relative imports pull it into whichever panel needs it).

**Depended on by:**
- `panels/PanelMapV2/PanelMapV2.vue` — marker/list-row "show details"
- `panels/PanelMapV2/components/Search/OtuSearch.vue` — search result rows
- `panels/PanelGallery/GalleryViewer.vue` — image viewer overlay; wrap in `<Teleport to="body">` since GalleryViewer itself renders inside a fixed-position overlay
- `panels/PanelBiologicalAssociationsV2/PanelBiologicalAssociationsV2.vue` — subject/object "ⓘ" button

If you change this file, check all four call sites — none of them keep their own copy.

Exposes: `show({ id, type })` where `type` is `'CollectionObject'` or `'FieldOccurrence'`.

**Layout** (redesigned 2026-08-25 — "specimen label" reading order, not a flat field list): identity block right under the header — name (linked, italic), type-status badge, "Identified by", "Held at" (repository), prior-determination history, media thumbnails, in that order. Then an always-visible `Collecting event` section (was `Location` until 2026-11-09) that carries `Recorded by`/`Date`, the locality fields, elevation/depth (no heading of their own), and last method/sampling effort/time/field no./field notes/event remarks; every verbatim value with an interpreted twin sits in brackets after it, only when not identical (date, locality, elevation, depth, Lat/Lon, datum/verbatimSRS; `withVerbatim()` in the script), e.g. "1957-09-16 [verbatim: 16.IX.57]"; "800 m" next to 800.0 counts as identical; when only the verbatim value exists the row label says "Verbatim locality" etc. (`rowLabel`) (collection-event fields live there, not in the identity block — locality must never be duplicated or misattributed by sitting next to a bare place name). Then `Biological associations` (see below). Then the `Verbatim label`, always visible in a bordered box as the last block before "More details" (moved out of "More details" 2026-11-09). Everything else — catalog provenance, secondary ID paperwork, georeference protocol, morphology — is behind a single `<details>` "More details" disclosure.

**Verbatim vs interpreted labels** (checked against TW source `app/models/concerns/shared/dwc/collecting_event_extensions.rb`, 2026-11-09): TW never exports DwC `locality` for CO/FO, only `verbatimLocality` (so that row always reads "Verbatim locality"); `samplingProtocol` is always the CE's `verbatim_method` (label "Verbatim method"); `recordedBy`, `habitat` and `fieldNumber` are structured values (collector roles, ENVO environments, FieldNumber identifier) that fall back to `verbatim_collectors` / `verbatim_habitat` / `verbatim_field_number`, and the DwC record doesn't say which one you got. `verbatimSRS` and `verbatimIdentification` are never filled.

**Contrast rule:** only `<dt>` labels / section headers may be faint gray (`opacity-40/50`, `text-base-soft`). Actual field values are always full-contrast text — this was an explicit correction from the user after values were originally styled too faint.

**Repository/"Held at" resolution:** `institutionCode` and `collectionCode` are resolved separately via GRSciColl (GBIF API) — they're different record types (e.g. code `"NHRS"` resolves to institution "Swedish Museum of Natural History" *and*, confusingly, a collection called "Department of Entomology"). Falls back to the raw code when GRSciColl has no single unambiguous match (private/unregistered collections, e.g. a personal collection code, will never resolve this way — there is no public API for TaxonWorks' own `repository_id`/`/repositories` records, confirmed 404 on both the API and the web app without login).

**Biological associations section:** shows associations this specific CO/FO participates in, *including* ones only reachable through a wrapping `AnatomicalPart` (a nidus, an egg, ...) — flagged by the user as important, easy to miss otherwise. No server-side filter exists for "associations of the specimen an AnatomicalPart wraps", so it fetches every association for the specimen's OTU (`otu_query[otu_id][]=X`, usually a handful of records) and matches client-side using `resolveSpecimenRef()` from `panels/_shared/specimenRef.js` — the same helper the BA panel uses to go the other direction (AnatomicalPart → wrapped specimen). When our side is an AnatomicalPart, its part name prefixes the relationship reading, e.g. **"egg collected from *Corylus avellana*"**, not just "collected from ...".

**For database maintainers (curator mode only):** the header carries a pencil linking to the TaxonWorks edit task (`/tasks/accessions/comprehensive?collection_object_id=` or `/tasks/field_occurrences/new_field_occurrences?field_occurrence_id=`), and "More details → Record → TaxonWorks ID" links to the record page `/collection_objects/:id` or `/field_occurrences/:id`. The public sees no pencil and the ID as plain text. See "Curator mode" below.

**`associatedMedia` URL format**: pipe-separated absolute URLs like `https://sfg.taxonworks.org/api/v1/images/aa7639596f6a04744668dbec7c7493a3` (hex fingerprint, not numeric ID). To fetch via `makeAPIRequest`, extract the path with `/\/api\/v1(.+)/` and call `makeAPIRequest.get(m[1])`. The response has `{ id, thumb, original, medium, ... }` at the top level.
Import example (from `panels/PanelBiologicalAssociationsV2/`): `import DwcTable from '../_shared/DwcTable.vue'`

## specimenRef.js

`panels/_shared/specimenRef.js` — exports `isSpecimenType(type)` and `resolveSpecimenRef(entity)`. Resolves a biological-association subject/object entity to the physical CollectionObject/FieldOccurrence it refers to, even when the entity is an `AnatomicalPart` wrapping one (parses `"nidus: FieldOccurrence 4996; <uuid>; ..."`-style `object_label` text — TaxonWorks never exposes the wrapped specimen as a structured field). Depended on by `PanelBiologicalAssociationsV2/makeBiologicalAssociation.js` (locality/collector lookup, the "ⓘ" button), `_shared/DwcTable.vue` (finding associations reachable via a wrapping AnatomicalPart), and `PanelSpecimenOccurrences/components/SingleSpeciesOccurrences.vue` (indexing every association for the OTU once to show the primary one inline on each list row). If you change it, check all three call sites.

## Curator mode (hidden "Edit in TaxonWorks" links)

`?curator=1` shows curators pencils/links into TaxonWorks across the site (red "Leave curator mode" button in the top bar). Everything lives in `panels/_shared/curatorMode/`; **read its `readme.md`** before touching it or adding a link. New links: `TwEditLink.vue` in our own templates, an `OverlayPanel<Name>` for package panels. A component that checks the mode itself gets it with `const isCuratorMode = useCuratorMode()`, never by importing `isCuratorMode` alone (the mode must start after hydration, for SSR). Project-root `layout.js` places the two buttons in framework layout regions.

## Country checklists (`/checklists`)

One local module, `modules/checklists/`: the public page, a placement engine that decides which country checklist every asserted distribution, specimen and field occurrence belongs to, the hand-edited rules file `rules/placement.yml` (explanations cite it as `placement.yml:<line>`), and the scripts that build the cache `public/checklists/` (`npm run checklists`, `npm run checklists:measure`, `compare.mjs`). The curator page `/checklists/curator` (curator mode, `?curator=1`) looks up one record, area or OTU and shows the area tree, the unplaced records and the rules. **Read `modules/checklists/README.md`** before changing any of it; `DESIGN.md` is the approved design with an "As built" note. `scripts/update-caches.sh` rebuilds this cache with the others.

**The curator page runs the real cache-build code, never its own.** Every decision, record mapping, screening (which rows count), label, reason and step text is a shared function in `modules/checklists/placement/` that the build (`scripts/buildContext.mjs`, `scripts/build.mjs`) calls too. The curator page (`CuratorPage.vue`, `components/`, `placement/live.js`) may only fetch from TaxonWorks (per record instead of in bulk) and show the result. Before adding logic to `live.js` or a curator component, check whether the build does the same; if so, move it into `placement/` and call it from both. The lookup exists to show exactly what the next build does; a parallel copy drifts and makes it lie.

## scientificName.js

`panels/_shared/scientificName.js` — shared scientific-name text helpers: `escHtml` (null-safe HTML
escaping), `splitScientificName` (splits "Genus (Subgenus) species [sic] Author, Year" into an italic
name part + plain authorship part), `typeStatusHtml` (builds italicized HTML for a DwC typeStatus
string, e.g. "holotype of Genus species Author, Year").

Consolidated 2026-09-12 from 7 independently copy-pasted implementations across `DwcTable.vue`,
`ImageLightbox.vue`, `PanelSpecimenOccurrences/components/SingleSpeciesOccurrences.vue`,
`PanelSpecimenOccurrences/components/SpeciesBars.vue`,
`PanelBiologicalAssociationsV2/makeBiologicalAssociation.js`, `PanelMapV2/components/MapPopup.vue`,
`modules/keys/composables/useKeyTaxonNames.js`, `modules/keys/components/TaxonLink.vue`. Fixed two real
bugs found in the process:
- `typeStatusHtml` splits on the LAST `" of "` (not the first): `DwcTable.vue` and
  `SingleSpeciesOccurrences.vue` previously split on the first, mis-italicizing statuses like "one of
  the syntypes of Aus bus Author, 1900".
- `escHtml` is null/undefined-safe (returns `''`, not the literal string "null"/"undefined"): 6 of the
  7 prior copies weren't.

`MapPopup.vue` keeps its own separate `splitName` (a different regex-based algorithm for OTU
target-label name/author splitting, not typeStatus parsing), deliberately not folded in.

If you change this file, sanity-check all 8 call sites (listed in the file's own docblock).

## Institution name lookup

The TaxonWorks DWC response has `institutionCode` (abbreviation, e.g. `"ZMUH"`) and `institutionID` (a GRBio URL, e.g. `"http://grbio.org/institution/..."`).

To get the full institution name, use the GRSciColl API (public, CORS-enabled):
```js
// Precise: use institutionID as identifier (returns exactly one result if registered)
fetch(`https://api.gbif.org/v1/grscicoll/institution?identifier=${encodeURIComponent(institutionID)}`)

// Fallback: search by code (may return multiple results — handle ambiguity)
fetch(`https://api.gbif.org/v1/grscicoll/institution?code=${encodeURIComponent(code)}`)
// Response: { results: [{ name: "Zoologisches Institut...", code: "ZMUH" }, ...] }
```

**Open issue**: what to display when the code search returns multiple matches — noted in `to do.txt`, pending developer input on whether a `/repositories` endpoint will be added.

## GalleryViewer (panels/PanelGallery/)

- `parsedDepictions`: three-pass computed (OTU first, then CO/FO, then iNat synthetic). CO/FO name suppressed when an OTU depiction is present on the same image (they'd be the same name — showing twice is confusing).
- `dwcCache = reactive({})`: keyed by `depiction_object_id`. Vue 3 reactivity triggers recompute when properties are assigned.
- DWC prefetched for current image ± 1 on index change.
- iNat fallback images have `depictions: [{ label: taxonName }]` with no `depiction_object_type`.

## Image store (useImageStore)

Fetches `/otus/:id/inventory/images.json` with `extend: ['depictions', 'attribution', 'source', 'citations']`.

**No image endpoint serialises `citations`.** `extend[]=citations` is silently
ignored by `/otus/:id/inventory/images` (the `image_inventory` helper has never
rendered a citations array) and by `/images`. The one TW commit that adds it to
the `/images/:id` show route is unmerged (checked against sfg, 2026-09). All you
get per image is `attribution`, and `source` **only** when the image has an
`is_original: true` citation (that origin citation's source label). So
`image.citations` is always empty from the store; the `'citations'` in the
`extend` arrays here and in `PanelGallery.vue`'s subordinate fallback are dead
no-ops (harmless, left in case TW ever ships it).

To show an image's real citation list, fetch it separately:
`panels/_shared/imageCitations.js` → `fetchImageCitations(imageIds)` does the
batched `GET /citations?citation_object_type=Image&citation_object_id[]=…&extend[]=source`
(same call the keys / BA / AD / map panels make for their object types) and
returns `Map<imageId, Citation[]>`. `panels/_shared/ImageLightbox.vue` calls it
lazily for the visible image + neighbours, so every lightbox caller
(PanelGallery, PaneliNaturalist, PanelSpecimenOccurrences,
PanelBiologicalAssociationsV2, DwcTable's media strip, keys LeadFigures) shows
citations with no per-caller wiring.

## OTU route

```js
{ name: 'otus-id', params: { id: otuId } }
```
