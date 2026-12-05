// Column sorting and filtering for the Raw data view.
//
// Raw data shows one page of fully loaded records at a time, but its filters
// and sorting have to cover every record of the taxon, exactly like Advanced.
// So they work on the whole /basic index the panel already holds: each index
// row is turned into the same column values Advanced computes (reusing
// makeAdvancedRows), filtered and sorted in the browser, and only the ids of
// the visible page are then loaded in full. In R terms: filter() and arrange()
// on the complete data frame, then slice() one page.
import {
  columnValues, filterAdvancedRows, filterValues, makeAdvancedRows, sortAdvancedRows, splitAdvancedName
} from './advancedAssociations.js'
import { plainText } from './makeBiologicalAssociation.js'
import { citationWithoutPages } from '../_shared/citationText.js'

// No Family column (ts, 2026-12-05): the part and the name read as one phrase.
// The Label column is sorted as it reads, but filtered by two lists of its
// own: genus and species of the name in current use (ts, 2026-12-05).
const participantColumns = side => [
  { key: `${side}.part`, side, label: 'Anat. part' },
  { key: `${side}.label`, side, label: 'Label', filters: [
    { key: `${side}.genus`, label: 'Genus', current: true },
    { key: `${side}.species`, label: 'Species', current: true }
  ] }
]

/** The Raw data table's columns, in table order. `metadata` names what has
 * to be loaded for every record before the column can be filtered or sorted.
 * `filters` lists the column's filter menus: one on the column's own value,
 * unless the column names others. */
export const RAW_COLUMNS = [
  ...participantColumns('subject'),
  { key: 'relationship', side: 'biological', label: 'Relationship' },
  ...participantColumns('object'),
  { key: 'area', side: 'metadata', label: 'Area', metadata: 'distributions' },
  { key: 'citations', side: 'metadata', label: 'Citations', metadata: 'citations' }
].map(column => ({
  ...column,
  filters: (column.filters || [{ key: column.key, label: column.label }])
    .map(filter => ({ ...filter, side: column.side, metadata: column.metadata }))
}))

/** Every filter menu of the table, keyed by what it filters. */
export const RAW_FILTERS = RAW_COLUMNS.flatMap(column => column.filters)

const SPECIES_RANKS = ['species', 'subspecies', 'infraspecies', 'variety', 'subvariety', 'form', 'subform']
const GENUS_RANKS = ['genus', 'subgenus', 'supergenus', 'infragenus', 'section', 'subsection', 'series', 'subseries']

/** 'species', 'genus', 'higher' or null (unknown) for a TaxonName. ICZN calls
 * the species ranks SpeciesGroup, ICN SpeciesAndInfraspeciesGroup. */
function rankGroup(taxon) {
  const rankString = String(taxon?.rank_string || '')
  if (/::Species(?:AndInfraspecies)?Group::/.test(rankString)) return 'species'
  if (/::GenusGroup::/.test(rankString)) return 'genus'
  if (rankString) return 'higher'
  const rank = String(taxon?.rank || '').split('::').pop().toLowerCase()
  if (SPECIES_RANKS.includes(rank)) return 'species'
  if (GENUS_RANKS.includes(rank)) return 'genus'
  return rank ? 'higher' : null
}

/** The species epithet without anything below it: "postica tenuis" is
 * postica, "sativa subsp. falcata" sativa; a hybrid keeps its sign. */
function firstEpithet(epithets) {
  const words = String(epithets || '').split(/\s+/).filter(Boolean)
  if (words[0] === '×') return words[1] ? `× ${words[1]}` : ''
  return words[0] || ''
}

/**
 * Genus and species of a participant's name in current use, for the Label
 * column's two filters. Only the current (accepted) name counts, never the
 * recorded synonym; the species is the binomial ("Hypera postica"), so the
 * same epithet in two genera stays two species, and both drop subgenus and
 * anything below species. A genus-rank name has a genus and no species; a
 * family or higher name, and a participant without a TaxonName, neither.
 */
export function currentGenusSpecies(row, side, taxa) {
  const blank = { genus: '', species: '' }
  const entity = row?.[side] || {}
  const otuId = row?.[`${side}_otu_id`] || (entity.type === 'Otu' ? entity.id : null)
  const otu = otuId != null ? taxa.otuById.get(String(otuId)) : null
  const taxon = otu?.accepted_taxon_name || otu?.taxon_name
  const name = plainText(taxon?.cached)
  if (!name) return blank
  const group = rankGroup(taxon)
  if (group === 'higher') return blank
  const { genus, species } = splitAdvancedName(name)
  if (!genus) return blank
  const epithet = firstEpithet(species)
  if (group === 'genus') return { genus, species: '' }
  if (group === 'species') return { genus, species: epithet ? `${genus} ${epithet}` : '' }
  // No rank at all: trust only a name that reads as a binomial; a single word
  // might as well be a family or a tribe.
  return epithet ? { genus, species: `${genus} ${epithet}` } : blank
}

export function defaultRawSettings() {
  return { filters: {}, sort: null }
}

/** Saved settings from another version or another page are checked, never
 * trusted. The relationship filter is not kept here: it is the panel's
 * session-wide relationship selection. */
export function normalizeRawSettings(value) {
  const keys = new Set(RAW_FILTERS.map(filter => filter.key).filter(key => key !== 'relationship'))
  if (!value || typeof value !== 'object') return defaultRawSettings()
  const filters = Object.fromEntries(Object.entries(value.filters || {}).filter(([key, values]) =>
    keys.has(key) && Array.isArray(values) && values.every(item => typeof item === 'string')))
  if (filters.citations) filters.citations = [...new Set(filters.citations.map(citationWithoutPages))]
  const sortKeys = new Set(RAW_COLUMNS.map(column => column.key))
  const sort = sortKeys.has(value.sort?.key) && ['asc', 'desc'].includes(value.sort?.direction) ? value.sort : null
  return { filters, sort }
}

/**
 * The Label cell reads like the name as recorded, followed by the name in
 * current use: "Hypera arator now Hypera (Kippenbergia) arator". Authorship is
 * left out, as in Advanced's default, so one taxon is one filter term.
 */
export function rawLabel(participant) {
  const { speciesNames = [], genusNames = [], familyNames = [] } = participant
  if (speciesNames.length > 1) return speciesNames.map(name => name.name).filter(Boolean).join(' now ')
  if (!speciesNames.length) {
    const names = genusNames.length ? genusNames : familyNames
    return names.map(name => name.name).filter(Boolean).join(' now ')
  }
  return [participant.genus, participant.subgenus ? `(${participant.subgenus})` : '', participant.species]
    .filter(Boolean).join(' ')
}

/**
 * One filter row per index row. `taxa` and `classification` are the same
 * inputs Advanced uses; `metadata` may hold `distributions` and `citations`
 * for every record once they are loaded. Names are the recorded ones
 * (`original`), because that is what Raw data shows first.
 */
export function makeRawFilterRows(indexRows, taxa, metadata = {}, classification = new Map()) {
  const settings = { original: { subject: true, object: true }, showAuthorship: false }
  const indexById = new Map(indexRows.map(row => [String(row.id), row]))
  return makeAdvancedRows(indexRows, taxa, settings, metadata, classification, true).map(row => {
    const indexRow = indexById.get(String(row.id))
    // label: the recorded name as the cell reads; genus and species: the
    // current name, replacing the recorded ones Advanced's helper put there.
    return {
      ...row,
      subject: { ...row.subject, label: rawLabel(row.subject), ...currentGenusSpecies(indexRow, 'subject', taxa) },
      object: { ...row.object, label: rawLabel(row.object), ...currentGenusSpecies(indexRow, 'object', taxa) }
    }
  })
}

/** A part term as it reads in the cell, followed by "of" (ts, 2026-12-05).
 * The Subject starts the row's sentence, so its part is capitalised:
 * "Larvae of" Hypera postica feeding on "leaf of" Medicago sativa. The Object
 * stands mid-sentence and keeps the recorded lower case. Empty stays empty. */
export function rawPartLabel(part, capitalize = true) {
  const term = String(part ?? '').trim()
  if (!term) return ''
  return `${capitalize ? term.charAt(0).toUpperCase() + term.slice(1) : term} of`
}

/** How a filter option is listed. A part keeps its recorded term as the
 * value, so saved selections and Advanced's terms stay the same, and is
 * shown like its cell (capitalised on the Subject side), without "of". */
export function rawOptionLabel(key, value) {
  if (!value) return '(Blank)'
  if (!key.endsWith('.part')) return value
  return rawPartLabel(value, key === 'subject.part').replace(/ of$/, '')
}

/**
 * The filter rows a column's menu takes its terms from: only the records the
 * table can show before any column filter, i.e. those the Relationship column
 * lets through (and, in a drilldown, the group's records). The relationship
 * default leaves out legacy and undefined relationships, so a name that only
 * such records carry -- Brachypera on Hypera (ts, 2026-12-05) -- was offered
 * and then selected nothing. In R terms: the menu's choices are
 * unique(column) of the data frame after the relationship filter(), not of
 * the whole one. `candidateRows` are index rows, `filterRows` their filter
 * rows (makeRawFilterRows); null filter rows (still loading) give none.
 */
export function rawOptionRows(filterRows, candidateRows) {
  if (!filterRows) return []
  const ids = new Set(candidateRows.map(row => String(row.id)))
  return filterRows.filter(row => ids.has(String(row.id)))
}

/** The distinct, sorted terms a column's filter offers. `kept` adds terms
 * that are selected but absent here, as Advanced does: a selection saved on
 * another page of the same scope stays visible and can be undone. */
export function rawColumnOptions(rows, key, compare, kept = []) {
  return [...new Set([...rows.flatMap(row => filterValues(row, key)), ...kept])].sort(compare)
}

/**
 * The part of the settings that can act yet. Area and Citations need the
 * distributions, citations and specimen localities of every record, which
 * arrive after the names; until then a filter or sort on them would act on
 * blanks, so it waits instead.
 */
export function effectiveRawSettings(settings, metadataReady) {
  const metadataFor = key => (RAW_FILTERS.find(filter => filter.key === key)
    || RAW_COLUMNS.find(column => column.key === key))?.metadata
  const ready = key => metadataReady || !metadataFor(key)
  return {
    filters: Object.fromEntries(Object.entries(settings.filters).filter(([key]) => ready(key))),
    sort: settings.sort && ready(settings.sort.key) ? settings.sort : null
  }
}

/**
 * Apply the column filters and the sort to `eligible` index rows and return
 * them in display order. `filterRowById` maps an association id to its filter
 * row; without it (still loading) the rows pass unchanged. `applyFilters`
 * false keeps every row but still sorts -- a drilldown out of the Field
 * Assistant must show the number of records that was clicked.
 */
export function filterAndSortRawRows(eligible, filterRowById, settings, { applyFilters = true } = {}) {
  if (!filterRowById) return eligible
  const pairs = eligible.map(row => [row, filterRowById.get(String(row.id))])
  let modelRows = pairs.filter(([, model]) => model).map(([, model]) => model)
  if (applyFilters && Object.keys(settings.filters).length) {
    modelRows = filterAdvancedRows(modelRows, { filters: settings.filters })
  }
  if (settings.sort) modelRows = sortAdvancedRows(modelRows, settings.sort)
  const byId = new Map(pairs.map(([row]) => [String(row.id), row]))
  const kept = modelRows.map(model => byId.get(String(model.id)))
  // A row without a filter row (should not happen) is never dropped silently
  // unless a filter is active, which it could not satisfy.
  const missing = pairs.filter(([, model]) => !model).map(([row]) => row)
  return applyFilters && Object.keys(settings.filters).length ? kept : [...kept, ...missing]
}

export { columnValues }
