# OverlayPanelNomenclature

The package's nomenclature panel (`panel:nomenclature`), unchanged, with the UUIDs that
TaxonWorks prints in its type-material lines removed. Added 2026-12-12.

TaxonWorks writes every identifier of a type specimen into the catalog's `type_label`,
including the UUID it assigns itself, e.g.
"Holotype; male, adult; 7969d101-32b7-49f0-87e4-d6ac4d85ac0d; deposited at: …".
The overlay deletes each free-standing UUID with its "; " separator (`lib/stripUuids.js`),
editing only the visible text, never the markup, so link targets stay intact. A UUID that is
part of something longer ("urn:uuid:…", a URL) is kept. Museum catalog numbers are never
UUID-shaped and stay.

Shown to everyone, not only in curator mode. A `MutationObserver` re-cleans the panel when it
re-renders (show all, another taxon).

Reads from the package HTML: `li > p` (the `type_label` paragraph of `PanelCitationRow.vue`).
If a package update changes that markup the UUIDs simply show again. To drop the overlay, put
`panel:nomenclature` back in `config/taxa_page.yml`.

## Hover link to the references

Hovering a catalog entry highlights the source it cites in the nomenclature references panel;
hovering a reference highlights every entry citing it. In the panel under the mouse only the
hovered row is highlighted. Shared with `OverlayPanelNomenclatureReferences` through
`panels/_shared/nomenclatureSourceHover.js`. Both package panels read the same catalog from the
OTU store (timeline items carry `source_id`), and their rows are matched by the `title` of
`li > span[title]`. A reference hidden under "show more" is highlighted but not revealed.
