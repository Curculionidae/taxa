import test from 'node:test'
import assert from 'node:assert/strict'
import {
  RAW_COLUMNS, effectiveRawSettings, filterAndSortRawRows, makeRawFilterRows, normalizeRawSettings,
  rawColumnOptions, rawLabel, rawOptionLabel, rawPartLabel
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
