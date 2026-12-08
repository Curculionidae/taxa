import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cachingIndexApi, canonicalRequestKey } from './indexRequestCache.js'

test('the summary and Advanced ask for the same combined index', () => {
  const summary = '/biological_associations/basic?otu_query%5Btaxon_name_id%5D%5B%5D=10&otu_query%5Bdescendants%5D=true'
    + '&otu_query%5Bcoordinatify%5D=true&per=3000&page=1'
  const advanced = canonicalRequestKey('/biological_associations/basic', {
    'otu_query[coordinatify]': true, 'otu_query[taxon_name_id][]': 10, 'otu_query[descendants]': true,
    per: 3000, page: 1, extend: ['object', 'subject', 'biological_relationship']
  })
  assert.equal(canonicalRequestKey(summary), advanced)
  assert.notEqual(canonicalRequestKey(summary.replace('page=1', 'page=2')), advanced)
})

test('index requests are made once; other requests always go through', async () => {
  const calls = []
  const api = { get: async (url, config) => { calls.push(url); return { data: [url], headers: {} } } }
  const cached = cachingIndexApi(api)
  const a = await cached.get('/biological_associations/basic?subject_taxon_name_id%5B%5D=10', { params: { per: 3000, page: 1 } })
  const b = await cached.get('/biological_associations/basic?subject_taxon_name_id%5B%5D=10', { params: { page: 1, per: 3000 } })
  assert.equal(a, b)
  await cached.get('/otus', { params: { 'otu_id[]': [1] } })
  await cached.get('/otus', { params: { 'otu_id[]': [1] } })
  assert.equal(calls.filter(url => url.startsWith('/biological_associations/basic')).length, 1)
  assert.equal(calls.filter(url => url === '/otus').length, 2)
})

test('a failed index request is asked again', async () => {
  let attempts = 0
  const api = { get: async () => { attempts++; if (attempts === 1) throw new Error('reset'); return { data: [] } } }
  const cached = cachingIndexApi(api)
  await assert.rejects(cached.get('/biological_associations/basic?per=1'))
  await new Promise(resolve => setTimeout(resolve))
  await cached.get('/biological_associations/basic?per=1')
  assert.equal(attempts, 2)
})
