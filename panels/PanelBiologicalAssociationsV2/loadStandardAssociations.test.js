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

test('loadSpecimenDwc: a failed batch leaves its specimens blank and is reported, the rest still load', async () => {
  const records = Array.from({ length: 120 }, (_, i) =>
    ({ id: 1000 + i, dwc_occurrence_object_type: 'CollectionObject', dwc_occurrence_object_id: i, country: 'Germany' }))
  const { api: base } = dwcApi(records)
  let call = 0
  const api = { get: async (url, config) => {
    if (++call === 2) throw new Error('connection reset')
    return base.get(url, config)
  } }
  const errors = []
  const rows = records.map(r => indexRow(r.id, { id: r.dwc_occurrence_object_id, type: 'CollectionObject', label: '' }))
  const dwc = await loadSpecimenDwc(rows, api, () => true, { onError: error => errors.push(error.message) })
  // Three batches of 50/50/20 ids; the second fails.
  assert.equal(dwc.size, 70)
  assert.deepEqual(errors, ['connection reset'])
  assert.equal(dwc.get('CollectionObject:0').country, 'Germany')
  assert.equal(dwc.get('CollectionObject:60'), undefined)
})

test('loadSpecimenDwc: specimens already known from a loaded inventory are not asked for again', async () => {
  const { api, calls } = dwcApi([
    { id: 12, dwc_occurrence_object_type: 'CollectionObject', dwc_occurrence_object_id: 2, country: 'Austria' }
  ])
  const known = new Map([['CollectionObject:1', { id: 11, country: 'Germany' }]])
  const rows = [
    indexRow(1, { id: 1, type: 'CollectionObject', label: '' }),
    indexRow(2, { id: 2, type: 'CollectionObject', label: '' })
  ]
  const dwc = await loadSpecimenDwc(rows, api, () => true, { known })
  const asked = calls.flatMap(url => new URLSearchParams(url.split('?')[1])
    .getAll('collection_object_query[collection_object_id][]'))
  assert.deepEqual(asked, ['2'])
  assert.equal(dwc.get('CollectionObject:1').country, 'Germany')
  assert.equal(dwc.get('CollectionObject:2').country, 'Austria')
})

test('loadSpecimenDwc: every specimen known, no request', async () => {
  const { api, calls } = dwcApi([])
  const known = new Map([['CollectionObject:1', { id: 11 }]])
  const dwc = await loadSpecimenDwc([indexRow(1, { id: 1, type: 'CollectionObject', label: '' })], api, () => true, { known })
  assert.equal(calls.length, 0)
  assert.equal(dwc.size, 1)
})

test('loadSpecimenDwc: a record without family takes the one family other records of the same name have', async () => {
  const { api } = dwcApi([
    { id: 11, dwc_occurrence_object_type: 'CollectionObject', dwc_occurrence_object_id: 1, scientificName: 'Apion frumentarium', family: 'Brentidae' },
    { id: 12, dwc_occurrence_object_type: 'FieldOccurrence', dwc_occurrence_object_id: 2, scientificName: 'Apion frumentarium' },
    { id: 13, dwc_occurrence_object_type: 'FieldOccurrence', dwc_occurrence_object_id: 3, scientificName: 'Unknown name' }
  ])
  // A known record (from a loaded inventory) also counts as a name source.
  const known = new Map([['CollectionObject:9', { id: 19, scientificName: 'Unknown name', family: 'Curculionidae' }]])
  const rows = [1, 2, 3].map(id => indexRow(id, { id, type: id === 1 ? 'CollectionObject' : 'FieldOccurrence', label: '' }))
  const dwc = await loadSpecimenDwc(rows, api, () => true, { known })
  assert.equal(dwc.get('FieldOccurrence:2').family, 'Brentidae')
  assert.equal(dwc.get('FieldOccurrence:3').family, 'Curculionidae')
  assert.equal(dwc.get('CollectionObject:1').family, 'Brentidae')
})

test('loadSpecimenDwc: two families for one name leave the family blank', async () => {
  const { api } = dwcApi([
    { id: 11, dwc_occurrence_object_type: 'CollectionObject', dwc_occurrence_object_id: 1, scientificName: 'Ambigua', family: 'Apionidae' },
    { id: 12, dwc_occurrence_object_type: 'CollectionObject', dwc_occurrence_object_id: 2, scientificName: 'Ambigua', family: 'Brentidae' },
    { id: 13, dwc_occurrence_object_type: 'FieldOccurrence', dwc_occurrence_object_id: 3, scientificName: 'Ambigua' }
  ])
  const rows = [1, 2, 3].map(id => indexRow(id, { id, type: id === 3 ? 'FieldOccurrence' : 'CollectionObject', label: '' }))
  const dwc = await loadSpecimenDwc(rows, api)
  assert.equal(dwc.get('FieldOccurrence:3').family ?? null, null)
})

// ---- review 2026-12-08 ----
import { isHarmlessIndexIssue, validateAssociationPage } from './loadStandardAssociations.js'

test('repeated rows are the one harmless index issue', () => {
  const { issues } = validateAssociationPage({ data: [{ id: 1 }, { id: 1 }, { id: 2 }], headers: {} }, 1)
  assert.equal(issues.length, 1)
  assert.ok(isHarmlessIndexIssue(issues[0]))
  assert.equal(isHarmlessIndexIssue('Only the first 10000 records were read; filters and sorting cover those.'), false)
  assert.equal(isHarmlessIndexIssue('The server repeated a page; the list may be incomplete.'), false)
})

test('loadSpecimenDwc: a server that ignores the id filter fails the batch instead of filling in strangers', async () => {
  const errors = []
  const api = {
    // Answers every request with the same unrelated records, as an endpoint
    // that dropped the subquery would.
    get: async () => ({
      data: [{ id: 99, dwc_occurrence_object_type: 'CollectionObject', dwc_occurrence_object_id: 4242, country: 'Peru' }],
      headers: { 'pagination-total': '1', 'pagination-total-pages': '1', 'pagination-page': '1' }
    })
  }
  const rows = [indexRow(1, { id: 1, type: 'CollectionObject', label: 'CollectionObject 1' })]
  const dwc = await loadSpecimenDwc(rows, api, () => true, { onError: error => errors.push(error) })
  assert.equal(dwc.size, 0)
  assert.equal(errors.length, 1)
  assert.match(errors[0].message, /not asked for/)
})

test('loadSpecimenDwc: a record of the other specimen type with the same id is foreign too', async () => {
  const errors = []
  const { api } = dwcApi([])
  api.get = async () => ({
    data: [{ id: 5, dwc_occurrence_object_type: 'FieldOccurrence', dwc_occurrence_object_id: 1 }], headers: {}
  })
  const rows = [indexRow(1, { id: 1, type: 'CollectionObject', label: '' })]
  const dwc = await loadSpecimenDwc(rows, api, () => true, { onError: error => errors.push(error) })
  assert.equal(dwc.size, 0)
  assert.equal(errors.length, 1)
})
