# OverlayPanelDescendants

The package's built-in descendants panel, unchanged, plus curator-mode pencils. Id
`panel:overlay-descendants`, used instead of `panel:descendants` in `config/taxa_page.yml`.
Experimental (2026-10-19).

For everyone, synonyms of the descendants (on a genus page: the species' synonyms) are not
clickable at any depth and read as plain text, so the valid names stand out. The page's own
synonyms and every valid name, also in expanded branches, stay links. This is a scoped style in `OverlayPanelDescendants.vue` only: the links stay in the
HTML (no hydration mismatch, and the curator lookup still reads their hrefs), they just take the
text colour and ignore clicks. Curator pencils keep working on all of them.

In curator mode (`?curator=1`, see `panels/_shared/curatorMode/`) every taxon name and every
synonym in the tree gets a pencil linking to its TaxonWorks edit page
(`/tasks/nomenclature/new_taxon_name?taxon_name_id=…`). For the public it renders exactly
the package panel and makes no extra requests.

When the panel has nothing to show ("No records found.": no descendants, no synonyms), the tree
has no names to put pencils on, so `decorateEmpty` puts an "Edit taxon name" link (pencil and
text) after that text, to the page's own taxon name (`taxonId` prop, no lookup). A bare OTU
without a taxon name gets none.

**Not a copy.** `OverlayPanelDescendants.vue` renders the package panel (imported through its own
`main.js`, the one internal path used) inside a `display: contents` div, and
`lib/decorateTree.js` adds the pencils to the rendered tree, watching it with a
MutationObserver because branches load as they are expanded. It relies on the package
markup: a tree node is an `<li>` with a direct child link to `/otus/<id>`, its synonyms sit in
`ul.synonyms > li > span + span`. If a package update changes that, the pencils silently
stop appearing; the panel itself is unaffected. The added links carry `data-tw-edit` and are
removed again when curator mode is left.

`/otus/:id/inventory/taxonomy` carries no taxon name ids (nodes have an OTU id, synonyms are
bare HTML), so `lib/taxonNameIds.js` looks them up only while curator mode is on: one
batched `/otus?otu_id[]=` and one `/taxon_names?taxon_name_id[]=…&synonymify=true` per batch
of nodes, and matches each shown synonym by its text (original combination, with or without
author parentheses, or current form). A synonym whose text cannot be matched, or that two
names share, gets no pencil.

To go back: put `panel:descendants` back in `config/taxa_page.yml`.
