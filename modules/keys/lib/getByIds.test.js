import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getByIds } from './getByIds.js'

// Stand-in for the TaxonWorks server: refuses long URLs like nginx does (414).
function fakeServer(calls) {
  return async (url) => {
    calls.push(url)
    if (url.length > 8000) throw new Error('414 Request-URI Too Large')
    const ids = new URL(url, 'http://x').searchParams.getAll('taxon_name_id[]')
    return { data: ids.map((id) => ({ id: Number(id) })) }
  }
}

test('413 ids (key 35817, Myllocerus) are split so no URL is refused', async () => {
  const calls = []
  const ids = Array.from({ length: 413 }, (_, i) => 1000000 + i)
  const rows = await getByIds(fakeServer(calls), '/otus', 'taxon_name_id[]', ids)
  assert.deepEqual(rows.map((r) => r.id), ids)
  assert.equal(calls.length, 5)
})

test('duplicate and empty ids are dropped; no ids means no request', async () => {
  const calls = []
  const get = fakeServer(calls)
  assert.deepEqual(await getByIds(get, '/otus', 'taxon_name_id[]', [1, 1, null, 2]), [{ id: 1 }, { id: 2 }])
  assert.equal(calls.length, 1)
  assert.deepEqual(await getByIds(get, '/otus', 'taxon_name_id[]', []), [])
  assert.equal(calls.length, 1)
})

test('extra params go on every request, and a failing request rejects', async () => {
  const calls = []
  await getByIds(fakeServer(calls), '/citations', 'taxon_name_id[]', Array.from({ length: 150 }, (_, i) => i + 1), { 'extend[]': 'source' })
  assert.equal(calls.length, 2)
  for (const u of calls) assert.equal(new URL(u, 'http://x').searchParams.get('extend[]'), 'source')
  await assert.rejects(getByIds(async () => { throw new Error('500') }, '/otus', 'otu_id[]', [1]))
})
