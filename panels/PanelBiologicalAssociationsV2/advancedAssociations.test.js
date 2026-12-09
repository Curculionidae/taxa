import { test } from 'node:test'
import assert from 'node:assert/strict'
import { advancedParticipant } from './advancedAssociations.js'

// OTU 736069: Dorycnium suffruticosum Vill., filed under Lotus as TaxonWorks
// wants a synonym, so its `cached` reads "Lotus suffruticosus" (see
// publishedTaxonName in makeBiologicalAssociation.js).
const lotus = {
  id: 1630374, nomenclatural_code: 'icn', cached: 'Lotus dorycnium', cached_html: '<i>Lotus dorycnium</i>',
  cached_author_year: 'L.', cached_valid_taxon_name_id: 1630374
}
const synonym = {
  id: 1630373, type: 'Protonym', nomenclatural_code: 'icn', cached: 'Lotus suffruticosus',
  cached_html: '<i>Lotus suffruticosus</i>', cached_author_year: 'Vill.',
  cached_original_combination: 'Dorycnium suffruticosum',
  cached_original_combination_html: '<i>Dorycnium suffruticosum</i>', cached_valid_taxon_name_id: 1630374
}
const otu = { id: 736069, name: 'Dorycnium suffruticosum', taxon_name_id: 1630373, taxon_name: synonym,
  accepted_otu_id: 1447207, accepted_taxon_name: lotus }
const row = { id: 320169, object: { type: 'Otu', id: 736069, label: 'Lotus suffruticosus Vill.' }, object_otu_id: 736069 }
const taxa = { otuById: new Map([['736069', otu]]), dwcBySpecimen: new Map() }
const classification = new Map([
  ['1630373', { family: 'Fabaceae', genusOtuId: 1447000 }],
  ['1630374', { family: 'Fabaceae', genusOtuId: 1447000 }]
])

test('original names show a plant synonym as published, without the link of the genus it is filed under', () => {
  const original = advancedParticipant(row, 'object', taxa, true, classification, true)
  assert.equal(original.genus, 'Dorycnium')
  assert.equal(original.species, 'Dorycnium suffruticosum Vill. now Lotus dorycnium L.')
  assert.equal(original.genusNames[0].otuId, null)
  assert.equal(original.speciesNames[1].otuId, 1447207)
})

test('current names stay the accepted name, linked as before', () => {
  const current = advancedParticipant(row, 'object', taxa, false, classification, true)
  assert.equal(current.genus, 'Lotus')
  assert.equal(current.species, 'dorycnium L.')
  assert.equal(current.genusNames[0].otuId, 1447000)
})

// ---- loadAdvancedMetadata: requests in flight per kind ----
import { loadAdvancedMetadata, METADATA_CONCURRENCY } from './loadAdvancedAssociations.js'

function slowApi() {
  let inFlight = 0
  const state = { peak: 0 }
  const get = async () => {
    state.peak = Math.max(state.peak, ++inFlight)
    await new Promise(resolve => setTimeout(resolve, 2))
    inFlight--
    return { data: [], headers: { 'pagination-total': '0', 'pagination-total-pages': '1', 'pagination-page': '1' } }
  }
  return { api: { get }, state }
}
const manyIds = Array.from({ length: 1000 }, (_, i) => i + 1)

test('loadAdvancedMetadata: two batches in flight by default (the Advanced table, which loads several kinds at once)', async () => {
  const { api, state } = slowApi()
  await loadAdvancedMetadata(manyIds, 'tags', api)
  assert.equal(state.peak, 2)
})

test('loadAdvancedMetadata: a caller can ask for more (Raw data, METADATA_CONCURRENCY)', async () => {
  const { api, state } = slowApi()
  await loadAdvancedMetadata(manyIds, 'tags', api, () => true, new Map(), METADATA_CONCURRENCY)
  assert.equal(state.peak, METADATA_CONCURRENCY)
})

// ---- Species filter: binomials, not bare epithets (ts, 2026-12-08) ----
import { filterAdvancedRows, filterValues, translateNameFilters } from './advancedAssociations.js'

function plantOtu(id, cached, author = 'L.') {
  return { id, name: null, taxon_name_id: id + 1000,
    taxon_name: { id: id + 1000, nomenclatural_code: 'icn', cached, cached_html: `<i>${cached}</i>`,
      cached_author_year: author, cached_valid_taxon_name_id: id + 1000 } }
}
const sativaTaxa = { otuById: new Map([
  ['1', plantOtu(1, 'Medicago sativa')], ['2', plantOtu(2, 'Avena sativa')], ['3', plantOtu(3, 'Medicago lupulina')]
]), dwcBySpecimen: new Map() }
const sativaRows = [1, 2, 3].map(id => ({ id, object: { type: 'Otu', id, label: '' }, object_otu_id: id }))
  .map(raw => ({ id: raw.id, object: advancedParticipant(raw, 'object', sativaTaxa), subject: {} }))

test('the Species filter offers the binomial, so one sativa does not select the other', () => {
  assert.deepEqual(sativaRows.map(row => filterValues(row, 'object.species')),
    [['Medicago sativa'], ['Avena sativa'], ['Medicago lupulina']])
  // The cell itself still reads as the epithet beside the Genus column.
  assert.equal(sativaRows[0].object.species, 'sativa')
  const settings = { filters: { 'object.species': ['Medicago sativa'] } }
  assert.deepEqual(filterAdvancedRows(sativaRows, settings).map(row => row.id), [1])
})

test('the Species filter keeps authorship when it is shown, and synonyms as they read', () => {
  const current = advancedParticipant(row, 'object', taxa, false, classification, true)
  assert.equal(current.speciesFilter, 'Lotus dorycnium L.')
  const original = advancedParticipant(row, 'object', taxa, true, classification, true)
  assert.equal(original.speciesFilter, 'Dorycnium suffruticosum Vill. now Lotus dorycnium L.')
})

test('switching to original names carries a selected binomial across', () => {
  const before = [{ id: 1, object: advancedParticipant(row, 'object', taxa, false, classification) }]
  const after = [{ id: 1, object: advancedParticipant(row, 'object', taxa, true, classification) }]
  const filters = translateNameFilters(before, after, { 'object.species': ['Lotus dorycnium'] }, 'object')
  assert.deepEqual(filters['object.species'], ['Dorycnium suffruticosum now Lotus dorycnium'])
})

// ---- Species filter search: epithet only (ts, 2026-12-08) ----
import { filterSearchTexts } from './advancedAssociations.js'

test('the Species search reads the epithet, so sati does not find Isatis tinctoria', () => {
  const isatisTaxa = { otuById: new Map([['1', plantOtu(1, 'Medicago sativa')], ['2', plantOtu(2, 'Isatis tinctoria')]]),
    dwcBySpecimen: new Map() }
  const rows = [1, 2].map(id => ({ id, object: advancedParticipant({ id, object: { type: 'Otu', id, label: '' },
    object_otu_id: id }, 'object', isatisTaxa, false, new Map(), true), subject: {} }))
  const texts = filterSearchTexts(rows).get('object.species')
  assert.equal(texts.get('Medicago sativa L.'), 'sativa')
  assert.equal(texts.get('Isatis tinctoria L.'), 'tinctoria')
  const found = [...texts].filter(([, text]) => text.includes('sati')).map(([value]) => value)
  assert.deepEqual(found, ['Medicago sativa L.'])
  assert.equal(filterSearchTexts(rows).get('object.genus'), undefined)
})

test('a synonym is searched by both epithets, without the genera', () => {
  const original = advancedParticipant(row, 'object', taxa, true, classification, true)
  assert.equal(original.speciesSearch, 'suffruticosum now dorycnium')
})

// ---- review 2026-12-08: Species filters saved as epithets ----
import { ADVANCED_FILTER_VERSION, defaultAdvancedSettings, normalizeAdvancedSettings } from './advancedAssociations.js'

test('Species filters saved as bare epithets are dropped, other filters stay', () => {
  const old = { columns: ['subject.genus', 'subject.species'], per: 100,
    filters: { 'subject.species': ['sativa'], 'object.species': ['postica'], 'subject.genus': ['Medicago'] } }
  const settings = normalizeAdvancedSettings(old)
  assert.deepEqual(settings.filters, { 'subject.genus': ['Medicago'] })
  assert.equal(settings.per, 100)
  assert.equal(settings.filterVersion, ADVANCED_FILTER_VERSION)
})

test('Species filters saved as binomials survive the next read and every later update', () => {
  const saved = normalizeAdvancedSettings({ ...defaultAdvancedSettings(),
    filters: { 'subject.species': ['Medicago sativa'] } })
  assert.deepEqual(saved.filters, { 'subject.species': ['Medicago sativa'] })
  // What the table writes to the session and reads back on the next page.
  const reread = normalizeAdvancedSettings(JSON.parse(JSON.stringify(saved)))
  assert.deepEqual(reread.filters, { 'subject.species': ['Medicago sativa'] })
  // updateSettings merges a change into the current settings.
  const updated = normalizeAdvancedSettings({ ...reread, sort: { key: 'subject.genus', direction: 'desc' } })
  assert.deepEqual(updated.filters, { 'subject.species': ['Medicago sativa'] })
})
