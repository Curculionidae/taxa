import { test } from 'node:test'
import assert from 'node:assert/strict'

import { loadSummaryIndexes, loadOtuScopeMembership } from './loadStandardAssociations.js'

// A fake axios-like api that records every request as one string (path plus
// query string plus params) and answers one page of `rows`.
function fakeApi(rows = []) {
  const calls = []
  const get = async (url, config = {}) => {
    const params = new URLSearchParams()
    Object.entries(config.params || {}).forEach(([k, v]) => params.append(k, String(v)))
    calls.push(`${url}${params.size ? (url.includes('?') ? '&' : '?') + params : ''}`)
    return { data: rows, headers: {} }
  }
  return { api: { get }, calls }
}

test('loadSummaryIndexes: the taxon query adds coordinate OTUs by default', async () => {
  const { api, calls } = fakeApi([])
  await loadSummaryIndexes(77, api)
  assert.equal(calls.filter((c) => c.includes('coordinatify')).length, 1)
})

test('loadSummaryIndexes: coordinatify false asks for the name\'s own associations only', async () => {
  const { api, calls } = fakeApi([])
  await loadSummaryIndexes(77, api, undefined, undefined, undefined, { coordinatify: false })
  assert.equal(calls.length, 3)
  assert.equal(calls.filter((c) => c.includes('coordinatify')).length, 0)
  assert.ok(calls.some((c) => c.includes('otu_query%5Btaxon_name_id%5D%5B%5D=77')))
})

test('loadOtuScopeMembership: coordinatify false leaves it off the /otus scope check', async () => {
  const { api, calls } = fakeApi([{ id: 5 }])
  const inScope = await loadOtuScopeMembership([5, 6], 77, api, undefined, [10], { coordinatify: false })
  assert.deepEqual(inScope, new Set(['5']))
  assert.ok(calls.length >= 1)
  assert.ok(calls.every((c) => !c.includes('coordinatify')))
})

test('loadOtuScopeMembership: coordinate OTUs are included by default', async () => {
  const { api, calls } = fakeApi([{ id: 5 }])
  await loadOtuScopeMembership([5], 77, api, undefined, [10])
  assert.ok(calls[0].includes('coordinatify=true'))
})

// ---- loadSpecimenDwc: DwC for exactly the specimens of the index ----
import { loadSpecimenDwc } from './loadStandardAssociations.js'

function dwcApi(records) {
  const calls = []
  const get = async (url, config = {}) => {
    calls.push(url)
    const query = new URLSearchParams(url.split('?')[1])
    const co = query.getAll('collection_object_query[collection_object_id][]').map(Number)
    const fo = query.getAll('field_occurrence_query[field_occurrence_id][]').map(Number)
    const data = records.filter(r =>
      (r.dwc_occurrence_object_type === 'CollectionObject' && co.includes(r.dwc_occurrence_object_id))
      || (r.dwc_occurrence_object_type === 'FieldOccurrence' && fo.includes(r.dwc_occurrence_object_id)))
    // The pagination headers TaxonWorks sends: one page per batch.
    return { data, headers: { 'pagination-total': String(data.length), 'pagination-total-pages': '1', 'pagination-page': '1' } }
  }
  return { api: { get }, calls }
}

const indexRow = (id, subject, object = { id: 9, type: 'Otu', label: 'Quercus' }) => ({ id, subject, object })

test('loadSpecimenDwc: one request per specimen type, keyed by specimenKey', async () => {
  const { api, calls } = dwcApi([
    { id: 11, dwc_occurrence_object_type: 'CollectionObject', dwc_occurrence_object_id: 1, country: 'Germany' },
    { id: 12, dwc_occurrence_object_type: 'FieldOccurrence', dwc_occurrence_object_id: 5000, country: 'Czech Republic' }
  ])
  const rows = [
    indexRow(1, { id: 1, type: 'CollectionObject', label: 'CollectionObject 1' }),
    // An AnatomicalPart wrapping a FieldOccurrence counts as that specimen.
    indexRow(2, { id: 77, type: 'AnatomicalPart', label: 'nidus: FieldOccurrence 5000; uuid; somewhere' }),
    indexRow(3, { id: 8, type: 'Otu', label: 'Hypera postica' })
  ]
  const dwc = await loadSpecimenDwc(rows, api)
  assert.equal(calls.length, 2)
  assert.ok(calls.every(url => url.startsWith('/dwc_occurrences?')))
  assert.equal(dwc.get('CollectionObject:1').country, 'Germany')
  assert.equal(dwc.get('FieldOccurrence:5000').country, 'Czech Republic')
  assert.equal(dwc.size, 2)
})

test('loadSpecimenDwc: each specimen is asked for once, in batches of 50 (URL length)', async () => {
  const { api, calls } = dwcApi([])
  const rows = Array.from({ length: 250 }, (_, i) =>
    indexRow(i, { id: i % 150, type: 'CollectionObject', label: '' }))
  await loadSpecimenDwc(rows, api)
  // 150 distinct specimens: three batches of 50 ids, each URL short enough
  // for the server (see SPECIMEN_DWC_BATCH_SIZE).
  assert.equal(calls.length, 3)
  assert.ok(calls.every(url => url.length < 4000))
  const asked = calls.flatMap(url => new URLSearchParams(url.split('?')[1])
    .getAll('collection_object_query[collection_object_id][]'))
  assert.equal(asked.length, 150)
  assert.equal(new Set(asked).size, 150)
})

test('loadSpecimenDwc: no specimens, no request', async () => {
  const { api, calls } = dwcApi([])
  const dwc = await loadSpecimenDwc([indexRow(1, { id: 8, type: 'Otu', label: 'Hypera' })], api)
  assert.equal(calls.length, 0)
  assert.equal(dwc.size, 0)
})

test('loadSpecimenDwc: null once the view is no longer current', async () => {
  const { api } = dwcApi([])
  const rows = [indexRow(1, { id: 1, type: 'CollectionObject', label: '' })]
  assert.equal(await loadSpecimenDwc(rows, api, () => false), null)
})
