// Does a record belong to this taxon page by the name in current use?
//
// A taxon page reads every association TaxonWorks files under its name: all
// descendant names (`descendants`), invalid ones included, plus every OTU of a
// name coordinate with one of them (`coordinatify`). So the Hypera page also
// received records entered as "Phytonomus fasciculatus" -- Phytonomus is a
// synonym kept under Hypera (Hypera) -- although that species is now
// Brachypera (Antidonus) dauci, and with them the records of B. dauci itself.
// ts decided (2026-12-05) that a page shows only taxa that belong to it today;
// those records stay on the page of their current taxon, which reads them too.
//
// The test: the participant's current TaxonName (its own valid name, or the
// valid name its synonym points at) must be the page's TaxonName or lie below
// it. TaxonWorks has no request for "is A below B", so the parent chain of
// each current name is walked upwards in batches, one level per request, all
// names of the page at once and sharing every ancestor -- the same
// `/taxon_names?taxon_name_id[]=` walk Advanced uses for its Family column.
// A chain stops at the page (inside), at the root, or at a rank group broader
// than the page's (outside): from a species on a genus page that is a few
// levels at most. In R terms: a semi_join() of the rows on the set of names
// whose ancestors include the page.

import { fetchRowsInBatches, participantOtuId } from './loadStandardAssociations.js'

const RANK_GROUPS = [
  /::HigherClassificationGroup::/, /::FamilyGroup::/, /::GenusGroup::/, /::Species(?:AndInfraspecies)?Group::/
]
const FAMILY_RANKS = /^(superfamily|epifamily|family|subfamily|supertribe|tribe|subtribe|infratribe)$/
const GENUS_RANKS = /^(genus|subgenus|supergenus|infragenus|section|subsection|series|subseries)$/
const SPECIES_RANKS = /^(species|subspecies|infraspecies|variety|subvariety|form|subform)$/

/** 0 higher, 1 family group, 2 genus group, 3 species group; -1 unknown. */
export function rankGroupIndex(taxon) {
  const rankString = String(taxon?.rank_string || '')
  const index = RANK_GROUPS.findIndex(pattern => pattern.test(rankString + '::'))
  if (index >= 0) return index
  const rank = String(taxon?.rank || '').split('::').pop().toLowerCase()
  if (SPECIES_RANKS.test(rank)) return 3
  if (GENUS_RANKS.test(rank)) return 2
  if (FAMILY_RANKS.test(rank)) return 1
  return rank ? 0 : -1
}

// TaxonWorks' TaxonName JSON always carries `parent_id` (null at the root);
// a record without the field is a partial one and is fetched in full.
function hasParentField(taxon) {
  return !!taxon && Object.prototype.hasOwnProperty.call(taxon, 'parent_id')
}

/**
 * The TaxonName an OTU is known by today, as { id, taxon }: its own name when
 * that is valid, else the valid name it points at. `taxon` is the record when
 * it is already in hand (the OTU's own name, or the accepted name
 * resolveAcceptedNames() added), else null and the walk fetches it.
 */
export function currentName(otu) {
  const own = otu?.taxon_name
  const ownId = otu?.taxon_name_id ?? own?.id
  const validId = own?.cached_valid_taxon_name_id ?? ownId
  if (validId == null) return null
  const id = String(validId)
  if (id === String(ownId)) return { id, taxon: own || null }
  const accepted = otu?.accepted_taxon_name
  return { id, taxon: accepted && String(accepted.id) === id ? accepted : null }
}

export function participantCurrentName(row, side, otuById) {
  const otuId = participantOtuId(row, side)
  return otuId == null ? null : currentName(otuById.get(String(otuId)))
}

/**
 * The page's scope. `cache` maps TaxonName id -> record and may be shared
 * with other walks (names do not change between pages); what is inside is
 * kept per page. `contains(id)` is true for a name the walk could not settle
 * (a failed or missing lookup), so an error never hides a record.
 */
export function createTaxonScope(pageTaxon, api, cache = new Map()) {
  const pageId = pageTaxon?.id != null ? String(pageTaxon.id) : null
  const pageGroup = rankGroupIndex(pageTaxon)
  const inside = new Map(pageId ? [[pageId, true]] : [])
  // A page without a parent is the root of the project's names: all of it.
  const everything = !pageId || pageTaxon.parent_id == null

  // true / false once known; undefined while a name on the chain is missing
  // (added to `missing` for the next request).
  function settle(id, missing, seen) {
    if (inside.has(id)) return inside.get(id)
    if (seen.has(id)) return false // a loop in the parent chain
    seen.add(id)
    const taxon = cache.get(id)
    if (!hasParentField(taxon)) {
      missing.add(id)
      return undefined
    }
    const group = rankGroupIndex(taxon)
    if (taxon.parent_id == null || (group >= 0 && pageGroup >= 0 && group < pageGroup)) {
      inside.set(id, false)
      return false
    }
    const result = settle(String(taxon.parent_id), missing, seen)
    if (result !== undefined) inside.set(id, result)
    return result
  }

  return {
    pageId,
    everything,
    /** Settle `names` ({ id, taxon }); true when done, null once superseded. */
    async load(names, isCurrent = () => true) {
      if (everything) return true
      for (const name of names) if (hasParentField(name?.taxon)) cache.set(name.id, name.taxon)
      let open = [...new Set(names.filter(Boolean).map(name => name.id))]
      // Each round climbs one level; 50 is far above any real hierarchy.
      for (let round = 0; open.length && round < 50; round++) {
        if (!isCurrent()) return null
        const missing = new Set()
        open = open.filter(id => settle(id, missing, new Set()) === undefined)
        if (!missing.size) break
        const rows = await fetchRowsInBatches([...missing], (batch, page, per) => {
          const query = new URLSearchParams()
          batch.forEach(id => query.append('taxon_name_id[]', id))
          return api.get('/taxon_names?' + query, { params: { page, per } })
        }, isCurrent, row => row.id, 3)
        if (!rows) return null
        rows.forEach(taxon => cache.set(String(taxon.id), taxon))
        // Not returned (removed, not visible) or without a parent field:
        // unknown, so the record stays.
        for (const id of missing) if (!hasParentField(cache.get(id))) inside.set(id, true)
      }
      return isCurrent() ? true : null
    },
    contains(id) {
      return everything || inside.get(String(id)) !== false
    }
  }
}

/**
 * Keep the rows whose participant on one of `sides` is within the page's
 * taxon. Sides are tried in order and a later one is only looked up for the
 * rows the earlier ones left out, so a host plant's ancestry is rarely
 * needed. A participant without a current name (OTU not loaded) keeps its row.
 * Returns the kept rows in their order, or null once superseded.
 */
export async function keepRowsWithinTaxon(rows, sides, otuById, scope, isCurrent = () => true) {
  if (!scope || scope.everything || !rows.length) return rows
  const kept = new Set()
  let open = rows
  for (const side of sides) {
    if (!open.length) break
    const names = open.map(row => participantCurrentName(row, side, otuById))
    if (await scope.load(names, isCurrent) === null) return null
    const next = []
    open.forEach((row, index) => {
      const name = names[index]
      if (!name || scope.contains(name.id)) kept.add(row.id)
      else next.push(row)
    })
    open = next
  }
  return rows.filter(row => kept.has(row.id))
}
