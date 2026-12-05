import test from 'node:test'
import assert from 'node:assert/strict'
import {
  RAW_COLUMNS, RAW_FILTERS, currentGenusSpecies, effectiveRawSettings, filterAndSortRawRows,
  makeRawFilterRows, normalizeRawSettings, rawColumnOptions, rawLabel, rawOptionLabel, rawOptionRows, rawPartLabel
} from './rawFilters.js'

const otu = (id, taxonId, cached, extra = {}) => ({
  id, taxon_name_id: taxonId,
  taxon_name: { id: taxonId, cached, cached_author_year: 'Author, 1900', rank_string: 'NomenclaturalRank::Iczn::SpeciesGroup::Species' },
  ...extra
})
const taxa = {
  otuById: new Map([
    ['1', otu(1, 11, 'Hypera postica')],
    ['2', otu(2, 12, 'Hypera arator', {
      accepted_taxon_name: { id: 13, cached: 'Hypera (Kippenbergia) arator', cached_author_year: '(Linnaeus, 1758)' },
      accepted_otu_id: 3
    })],
    ['5', otu(5, 15, 'Medicago sativa')],
    ['6', otu(6, 16, 'Trifolium pratense')]
  ]),
  dwcBySpecimen: new Map()
}
const index = [
  { id: 101, subject: { id: 9, type: 'AnatomicalPart', label: 'larvae: Hypera postica', family: 'Curculionidae' },
    subject_otu_id: 1, object_otu_id: 5, relationship: 'feeding on',
    object: { id: 5, type: 'Otu', label: 'Medicago sativa', family: 'Fabaceae' }, citations: 'Smith, 2000' },
  { id: 102, subject: { id: 2, type: 'Otu', label: 'Hypera arator', family: 'Curculionidae' },
    subject_otu_id: 2, object_otu_id: 6, relationship: 'reared from',
    object: { id: 8, type: 'AnatomicalPart', label: 'leaf: Trifolium pratense', family: '' }, citations: '' }
]

test('filter rows carry the Raw data columns, the recorded name first', () => {
  const rows = makeRawFilterRows(index, taxa)
  assert.equal(rows[0].subject.label, 'Hypera postica')
  assert.equal(rows[0].subject.part, 'larvae')
  assert.equal(rows[0].object.part, '')
  assert.equal(rows[1].subject.label, 'Hypera arator now Hypera (Kippenbergia) arator')
  assert.equal(rows[1].object.part, 'leaf')
  assert.equal(rows[1].relationship, 'reared from')
  assert.deepEqual(RAW_COLUMNS.map(column => column.key), [
    'subject.part', 'subject.label', 'relationship',
    'object.part', 'object.label', 'area', 'citations'])
})

test('a filter keeps only matching records, in index order', () => {
  const rows = makeRawFilterRows(index, taxa)
  const byId = new Map(rows.map(row => [String(row.id), row]))
  const kept = filterAndSortRawRows(index, byId, { filters: { 'object.part': ['leaf'] }, sort: null })
  assert.deepEqual(kept.map(row => row.id), [102])
  const blank = filterAndSortRawRows(index, byId, { filters: { 'object.part': [''] }, sort: null })
  assert.deepEqual(blank.map(row => row.id), [101])
})

test('sorting orders the whole list; a drilldown sorts but does not filter', () => {
  const rows = makeRawFilterRows(index, taxa)
  const byId = new Map(rows.map(row => [String(row.id), row]))
  const desc = filterAndSortRawRows(index, byId, { filters: {}, sort: { key: 'object.label', direction: 'desc' } })
  assert.deepEqual(desc.map(row => row.id), [102, 101])
  const drill = filterAndSortRawRows(index, byId,
    { filters: { 'object.part': ['leaf'] }, sort: { key: 'object.label', direction: 'asc' } }, { applyFilters: false })
  assert.deepEqual(drill.map(row => row.id), [101, 102])
})

test('without filter rows (still loading) the index passes unchanged', () => {
  assert.equal(filterAndSortRawRows(index, null, { filters: { 'object.part': ['leaf'] }, sort: null }), index)
})

test('options are distinct terms; the collector stands in for a missing citation', () => {
  const rows = makeRawFilterRows(index, taxa)
  assert.deepEqual(rawColumnOptions(rows, 'subject.part', (a, b) => a.localeCompare(b)), ['', 'larvae'])
  assert.deepEqual(rawColumnOptions(rows, 'citations', (a, b) => a.localeCompare(b)), ['', 'Smith, 2000'])
  assert.deepEqual(rawColumnOptions(rows, 'subject.part', (a, b) => a.localeCompare(b), ['nidus']), ['', 'larvae', 'nidus'])
})

test('area and citation settings wait for their data', () => {
  const settings = { filters: { area: ['Germany'], 'object.part': ['leaf'] }, sort: { key: 'citations', direction: 'asc' } }
  assert.deepEqual(effectiveRawSettings(settings, false), { filters: { 'object.part': ['leaf'] }, sort: null })
  assert.deepEqual(effectiveRawSettings(settings, true), settings)
})

test('saved settings are checked, and the relationship filter is not stored here', () => {
  assert.deepEqual(normalizeRawSettings({ filters: { relationship: ['x'], 'subject.part': ['leaf'], bogus: ['y'] },
    sort: { key: 'area', direction: 'desc' } }), { filters: { 'subject.part': ['leaf'] }, sort: { key: 'area', direction: 'desc' } })
  assert.deepEqual(normalizeRawSettings(null), { filters: {}, sort: null })
  assert.equal(normalizeRawSettings({ sort: { key: 'nope', direction: 'asc' } }).sort, null)
})

test('rawLabel falls back to the genus or family name', () => {
  assert.equal(rawLabel({ speciesNames: [], genusNames: [{ name: 'Hypera' }], familyNames: [] }), 'Hypera')
  assert.equal(rawLabel({ speciesNames: [], genusNames: [], familyNames: [{ name: 'Fabaceae' }] }), 'Fabaceae')
})

test('a Subject part reads "Larvae of", an Object part "leaf of"; filters drop the "of"', () => {
  assert.equal(rawPartLabel('larvae'), 'Larvae of')
  assert.equal(rawPartLabel('adult female'), 'Adult female of')
  assert.equal(rawPartLabel('leaf', false), 'leaf of')
  assert.equal(rawPartLabel(''), '')
  assert.equal(rawPartLabel(null), '')
  assert.equal(rawOptionLabel('subject.part', 'larvae'), 'Larvae')
  assert.equal(rawOptionLabel('object.part', 'leaf'), 'leaf')
  assert.equal(rawOptionLabel('object.part', ''), '(Blank)')
  assert.equal(rawOptionLabel('relationship', 'feeding on'), 'feeding on')
})

// ---- Genus and species filters of the Label column (current name only) ----
const ICZN = rank => `NomenclaturalRank::Iczn::${rank}`
const ICN = rank => `NomenclaturalRank::Icn::${rank}`
const name = (id, cached, rank_string, extra = {}) => ({ id, cached, rank_string, ...extra })
const named = (id, taxonName, extra = {}) => ({ id, taxon_name_id: taxonName?.id, taxon_name: taxonName, ...extra })
const nameTaxa = {
  otuById: new Map([
    ['1', named(1, name(11, 'Hypera postica', ICZN('SpeciesGroup::Species')))],
    ['2', named(2, name(12, 'Hypera postica tenuis', ICZN('SpeciesGroup::Subspecies')))],
    ['3', named(3, name(13, 'Hypera (Kippenbergia) arator', ICZN('SpeciesGroup::Species')))],
    // Recorded as Phytonomus arator, now Hypera (Kippenbergia) arator
    ['4', named(4, name(14, 'Phytonomus arator', ICZN('SpeciesGroup::Species'), { cached_valid_taxon_name_id: 13 }), {
      accepted_taxon_name: name(13, 'Hypera (Kippenbergia) arator', ICZN('SpeciesGroup::Species')), accepted_otu_id: 3 })],
    ['5', named(5, name(15, 'Hypera', ICZN('GenusGroup::Genus')))],
    ['6', named(6, name(16, 'Hypera (Kippenbergia)', ICZN('GenusGroup::Subgenus')))],
    ['7', named(7, name(17, 'Hyperini', ICZN('FamilyGroup::Tribe')))],
    ['8', named(8, name(18, 'Fabaceae', ICN('FamilyGroup::Family')))],
    ['9', named(9, name(19, 'Medicago sativa subsp. falcata', ICN('SpeciesAndInfraspeciesGroup::Subspecies')))],
    ['10', named(10, name(20, 'Vicia sativa var. nigra', ICN('SpeciesAndInfraspeciesGroup::Variety')))],
    ['11', named(11, name(21, 'Medicago × varia', ICN('SpeciesAndInfraspeciesGroup::Species')))],
    ['12', { id: 12, name: 'unnamed morphospecies' }],
    ['13', named(13, name(23, 'Lotus corniculatus', '', { rank: 'species' }))],
    ['14', named(14, name(24, 'Lotus corniculatus'))],
    ['15', named(15, name(25, 'Lotus'))],
    ['16', named(16, name(26, '<i>Trifolium</i> <i>pratense</i>', ICN('SpeciesAndInfraspeciesGroup::Species')))],
    // A synonym moved to another genus whose accepted name sits at subspecies rank
    ['17', named(17, name(27, 'Phytonomus tenuis', ICZN('SpeciesGroup::Species')), {
      accepted_taxon_name: name(12, 'Hypera postica tenuis', ICZN('SpeciesGroup::Subspecies')) })]
  ]),
  dwcBySpecimen: new Map()
}
const otuRow = (otuId, type = 'Otu') => ({ id: 500 + otuId, subject_otu_id: otuId,
  subject: { id: type === 'Otu' ? otuId : 9000 + otuId, type, label: 'x' } })
const gs = (otuId, type) => currentGenusSpecies(otuRow(otuId, type), 'subject', nameTaxa)

test('genus and species: species, subspecies, subgenus', () => {
  assert.deepEqual(gs(1), { genus: 'Hypera', species: 'Hypera postica' })
  assert.deepEqual(gs(2), { genus: 'Hypera', species: 'Hypera postica' }, 'no subspecies')
  assert.deepEqual(gs(3), { genus: 'Hypera', species: 'Hypera arator' }, 'no subgenus')
})

test('genus and species come from the current name, never the recorded synonym', () => {
  assert.deepEqual(gs(4), { genus: 'Hypera', species: 'Hypera arator' })
  assert.deepEqual(gs(17), { genus: 'Hypera', species: 'Hypera postica' })
})

test('genus-rank names have a genus only; family-group names and unnamed OTUs neither', () => {
  assert.deepEqual(gs(5), { genus: 'Hypera', species: '' })
  assert.deepEqual(gs(6), { genus: 'Hypera', species: '' }, 'subgenus rank')
  assert.deepEqual(gs(7), { genus: '', species: '' }, 'tribe')
  assert.deepEqual(gs(8), { genus: '', species: '' }, 'family')
  assert.deepEqual(gs(12), { genus: '', species: '' }, 'no TaxonName')
  assert.deepEqual(gs(99), { genus: '', species: '' }, 'unknown OTU')
})

test('botanical names: subsp. and var. are dropped, a hybrid keeps its sign', () => {
  assert.deepEqual(gs(9), { genus: 'Medicago', species: 'Medicago sativa' })
  assert.deepEqual(gs(10), { genus: 'Vicia', species: 'Vicia sativa' })
  assert.deepEqual(gs(11), { genus: 'Medicago', species: 'Medicago × varia' })
  assert.deepEqual(gs(16), { genus: 'Trifolium', species: 'Trifolium pratense' }, 'markup removed')
})

test('without rank_string: the rank name, else only a binomial is trusted', () => {
  assert.deepEqual(gs(13), { genus: 'Lotus', species: 'Lotus corniculatus' })
  assert.deepEqual(gs(14), { genus: 'Lotus', species: 'Lotus corniculatus' })
  assert.deepEqual(gs(15), { genus: '', species: '' })
})

test('a specimen or anatomical part is named through its OTU', () => {
  assert.deepEqual(gs(1, 'AnatomicalPart'), { genus: 'Hypera', species: 'Hypera postica' })
  assert.deepEqual(gs(4, 'CollectionObject'), { genus: 'Hypera', species: 'Hypera arator' })
  // The object side reads its own OTU
  const row = { id: 1, subject_otu_id: 1, object_otu_id: 9, subject: { type: 'Otu', id: 1 }, object: { type: 'AnatomicalPart', id: 77 } }
  assert.deepEqual(currentGenusSpecies(row, 'object', nameTaxa), { genus: 'Medicago', species: 'Medicago sativa' })
})

test('Label filters: the synonym is found by its current genus, the cell keeps the recorded name', () => {
  const index2 = [
    { id: 1, subject_otu_id: 4, object_otu_id: 9, relationship: 'feeding on',
      subject: { id: 4, type: 'Otu', label: 'Phytonomus arator' }, object: { id: 9, type: 'Otu', label: 'x' } },
    { id: 2, subject_otu_id: 1, object_otu_id: 10, relationship: 'feeding on',
      subject: { id: 1, type: 'Otu', label: 'Hypera postica' }, object: { id: 10, type: 'Otu', label: 'x' } },
    { id: 3, subject_otu_id: 7, object_otu_id: 8, relationship: 'feeding on',
      subject: { id: 7, type: 'Otu', label: 'Hyperini' }, object: { id: 8, type: 'Otu', label: 'Fabaceae' } }
  ]
  const rows = makeRawFilterRows(index2, nameTaxa)
  const byId = new Map(rows.map(row => [String(row.id), row]))
  const abc = (a, b) => a.localeCompare(b)
  assert.match(rows[0].subject.label, /^Phytonomus arator now Hypera/)
  assert.deepEqual(rawColumnOptions(rows, 'subject.genus', abc), ['', 'Hypera'])
  assert.deepEqual(rawColumnOptions(rows, 'subject.species', abc), ['', 'Hypera arator', 'Hypera postica'])
  assert.deepEqual(rawColumnOptions(rows, 'object.species', abc), ['', 'Medicago sativa', 'Vicia sativa'])
  const pick = filters => filterAndSortRawRows(index2, byId, { filters, sort: null }).map(row => row.id)
  assert.deepEqual(pick({ 'subject.genus': ['Hypera'] }), [1, 2])
  assert.deepEqual(pick({ 'subject.species': ['Hypera arator'] }), [1])
  assert.deepEqual(pick({ 'subject.genus': ['Hypera'], 'object.species': ['Vicia sativa'] }), [2])
  assert.deepEqual(pick({ 'subject.genus': [''] }), [3], '(Blank) selects the tribe')
  assert.deepEqual(pick({ 'subject.genus': ['Phytonomus'] }), [], 'the recorded genus is not a term')
})

test('the Label column offers Genus and Species; other columns one filter each', () => {
  assert.deepEqual(RAW_FILTERS.map(filter => filter.key), [
    'subject.part', 'subject.genus', 'subject.species', 'relationship',
    'object.part', 'object.genus', 'object.species', 'area', 'citations'])
  const label = RAW_COLUMNS.find(column => column.key === 'object.label')
  assert.deepEqual(label.filters.map(filter => [filter.label, filter.side, filter.current]),
    [['Genus', 'object', true], ['Species', 'object', true]])
  assert.equal(RAW_FILTERS.find(filter => filter.key === 'area').metadata, 'distributions')
  // Saved: genus/species filters kept, an old Label filter dropped; sort stays per column
  assert.deepEqual(normalizeRawSettings({ filters: { 'subject.genus': ['Hypera'], 'subject.label': ['x'],
    'object.species': ['Vicia sativa'] }, sort: { key: 'subject.label', direction: 'asc' } }),
  { filters: { 'subject.genus': ['Hypera'], 'object.species': ['Vicia sativa'] }, sort: { key: 'subject.label', direction: 'asc' } })
  assert.equal(normalizeRawSettings({ sort: { key: 'subject.genus', direction: 'asc' } }).sort, null)
  // Genus and species need no area or citation data
  assert.deepEqual(effectiveRawSettings({ filters: { 'subject.genus': ['Hypera'], area: ['x'] }, sort: null }, false),
    { filters: { 'subject.genus': ['Hypera'] }, sort: null })
})

test('filter menus offer only terms of records the relationship selection lets through', () => {
  // Hypera page (ts, 2026-12-05): the records filed under Hypera lunata, now
  // Brachypera, all carry a legacy relationship, which is hidden by default.
  // Their genus must not be offered, or picking it selects nothing.
  const genusTaxa = { otuById: new Map([
    ['1', otu(1, 11, 'Hypera postica')],
    ['6', otu(6, 16, 'Hypera lunata', { accepted_taxon_name: { id: 17, cached: 'Brachypera (Antidonus) lunata',
      rank_string: 'NomenclaturalRank::Iczn::SpeciesGroup::Species' }, accepted_otu_id: 7 })],
    ['5', otu(5, 15, 'Medicago sativa')]
  ]) }
  const index = [
    { id: 101, subject_otu_id: 1, object_otu_id: 5, relationship: 'feeding on', subject: { type: 'Otu', id: 1 }, object: { type: 'Otu', id: 5 } },
    { id: 102, subject_otu_id: 6, object_otu_id: 5, relationship: 'feeding on (legacy)', subject: { type: 'Otu', id: 6 }, object: { type: 'Otu', id: 5 } }
  ]
  const filterRows = makeRawFilterRows(index, genusTaxa)
  const candidates = index.filter(row => row.relationship === 'feeding on')
  const offered = rawColumnOptions(rawOptionRows(filterRows, candidates), 'subject.genus', (a, b) => a.localeCompare(b))
  assert.deepEqual(offered, ['Hypera'])
  // With the legacy relationship ticked, Brachypera is offered and selects its record
  const all = rawColumnOptions(rawOptionRows(filterRows, index), 'subject.genus', (a, b) => a.localeCompare(b))
  assert.deepEqual(all, ['Brachypera', 'Hypera'])
  const byId = new Map(filterRows.map(row => [String(row.id), row]))
  assert.deepEqual(filterAndSortRawRows(index, byId, { filters: { 'subject.genus': ['Brachypera'] }, sort: null }).map(row => row.id), [102])
  // A selection kept from before stays visible, so it can be undone
  assert.deepEqual(rawColumnOptions(rawOptionRows(filterRows, candidates), 'subject.genus', (a, b) => a.localeCompare(b), ['Brachypera']),
    ['Brachypera', 'Hypera'])
  // Filter rows still loading: nothing to offer yet
  assert.deepEqual(rawOptionRows(null, index), [])
})
