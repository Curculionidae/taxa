import test from 'node:test'
import assert from 'node:assert/strict'
import { createTaxonScope, currentName, keepRowsWithinTaxon, rankGroupIndex } from './currentNameScope.js'

const ICZN = 'NomenclaturalRank::Iczn::'
const name = (id, cached, parent_id, rank, extra = {}) => ({
  id, cached, parent_id, cached_valid_taxon_name_id: id,
  rank_string: ICZN + rank, ...extra
})
// Hypera page (id 10). Phytonomus (11) is a synonym kept under Hypera (Hypera).
const NAMES = new Map([
  [1, name(1, 'Hyperini', 5, 'FamilyGroup::Tribe')],
  [5, name(5, 'Hyperinae', 6, 'FamilyGroup::Subfamily')],
  [10, name(10, 'Hypera', 1, 'GenusGroup::Genus')],
  [12, name(12, 'Hypera (Hypera)', 10, 'GenusGroup::Subgenus')],
  [11, name(11, 'Phytonomus', 12, 'GenusGroup::Genus', { cached_valid_taxon_name_id: 12 })],
  [20, name(20, 'Hypera postica', 12, 'SpeciesGroup::Species')],
  [41, name(41, 'Hypera (Kippenbergia)', 10, 'GenusGroup::Subgenus')],
  [40, name(40, 'Hypera (Kippenbergia) arator', 41, 'SpeciesGroup::Species')],
  [22, name(22, 'Phytonomus arator', 11, 'SpeciesGroup::Species', { cached_valid_taxon_name_id: 40 })],
  [92, name(92, 'Brachypera', 1, 'GenusGroup::Genus')],
  [91, name(91, 'Brachypera (Antidonus)', 92, 'GenusGroup::Subgenus')],
  [90, name(90, 'Brachypera (Antidonus) dauci', 91, 'SpeciesGroup::Species')],
  [80, name(80, 'Phytonomus fasciculatus', 11, 'SpeciesGroup::Species', { cached_valid_taxon_name_id: 90 })],
  [30, name(30, 'Medicago sativa', 31, 'SpeciesGroup::Species')],
  [31, name(31, 'Medicago', 32, 'GenusGroup::Genus')],
  [32, name(32, 'Fabaceae', null, 'FamilyGroup::Family')]
])
function fakeApi() {
  const calls = []
  return {
    calls,
    get(url, { params } = {}) {
      calls.push(url)
      const ids = new URLSearchParams(url.split('?')[1]).getAll('taxon_name_id[]').map(Number)
      const data = ids.map(id => NAMES.get(id)).filter(Boolean)
      return Promise.resolve({ data, headers: { 'pagination-page': String(params?.page || 1), 'pagination-total-pages': '1', 'pagination-total': String(data.length), 'pagination-per-page': String(params?.per || 500) } })
    }
  }
}
const otu = (id, taxonNameId) => ({ id, taxon_name_id: taxonNameId, taxon_name: NAMES.get(taxonNameId) })
const otuById = new Map([
  ['200', otu(200, 20)], // Hypera postica
  ['220', otu(220, 22)], // Phytonomus arator, now Hypera (Kippenbergia) arator
  ['280', otu(280, 80)], // Phytonomus fasciculatus, now Brachypera (Antidonus) dauci
  ['290', otu(290, 90)], // Brachypera (Antidonus) dauci (coordinate OTU)
  ['300', otu(300, 30)] // Medicago sativa
])
const row = (id, subject, object = 300) => ({ id, subject_otu_id: subject, object_otu_id: object, subject: { type: 'Otu', id: subject }, object: { type: 'Otu', id: object } })

test('current name: own valid name, else the valid name a synonym points at', () => {
  assert.deepEqual(currentName(otuById.get('200')), { id: '20', taxon: NAMES.get(20) })
  assert.deepEqual(currentName(otuById.get('280')), { id: '90', taxon: null })
  const resolved = { ...otuById.get('280'), accepted_taxon_name: NAMES.get(90) }
  assert.deepEqual(currentName(resolved), { id: '90', taxon: NAMES.get(90) })
  assert.equal(currentName({ id: 1, name: 'unnamed' }), null)
})

test('rank groups from rank_string, else the rank name', () => {
  assert.equal(rankGroupIndex(NAMES.get(1)), 1)
  assert.equal(rankGroupIndex({ rank_string: 'NomenclaturalRank::Icn::SpeciesAndInfraspeciesGroup::Variety' }), 3)
  assert.equal(rankGroupIndex({ rank: 'subgenus' }), 2)
  assert.equal(rankGroupIndex({ rank: 'order' }), 0)
  assert.equal(rankGroupIndex({}), -1)
})

test('Hypera page keeps today\'s Hypera taxa only', async () => {
  const api = fakeApi()
  const scope = createTaxonScope(NAMES.get(10), api)
  const rows = [row(1, 200), row(2, 220), row(3, 280), row(4, 290)]
  const kept = await keepRowsWithinTaxon(rows, ['subject'], otuById, scope)
  assert.deepEqual(kept.map(r => r.id), [1, 2])
  // One request per level, all names at once: dauci itself, Antidonus, Brachypera, Hyperini
  assert.ok(api.calls.length <= 4, api.calls.join('\n'))
  assert.equal(scope.contains('90'), false)
  assert.equal(scope.contains('40'), true)
})

test('the current taxon\'s own page keeps the records filed under the synonym', async () => {
  const scope = createTaxonScope(NAMES.get(90), fakeApi())
  const kept = await keepRowsWithinTaxon([row(3, 280), row(4, 290)], ['subject'], otuById, scope)
  assert.deepEqual(kept.map(r => r.id), [3, 4])
})

test('a higher page contains both genera; the root contains everything without a request', async () => {
  const api = fakeApi()
  const tribe = createTaxonScope(NAMES.get(1), api)
  const kept = await keepRowsWithinTaxon([row(1, 200), row(3, 280), row(4, 290)], ['subject'], otuById, tribe)
  assert.deepEqual(kept.map(r => r.id), [1, 3, 4])
  const rootApi = fakeApi()
  const root = createTaxonScope({ id: 99, parent_id: null, rank_string: 'NomenclaturalRank' }, rootApi)
  assert.equal(root.everything, true)
  assert.deepEqual((await keepRowsWithinTaxon([row(3, 280)], ['subject'], otuById, root)).map(r => r.id), [3])
  assert.equal(rootApi.calls.length, 0)
})

test('either side: the partner side is only looked up where the first side is outside', async () => {
  // A plant page (Medicago): the weevil is the subject, the plant the object
  const api = fakeApi()
  const scope = createTaxonScope(NAMES.get(31), api)
  const kept = await keepRowsWithinTaxon([row(1, 200), row(3, 280)], ['subject', 'object'], otuById, scope)
  assert.deepEqual(kept.map(r => r.id), [1, 3])
})

test('an unknown name or a missing OTU never hides a record', async () => {
  const api = fakeApi()
  const scope = createTaxonScope(NAMES.get(10), api)
  const lost = new Map([['500', { id: 500, taxon_name_id: 777, taxon_name: { id: 777, cached_valid_taxon_name_id: 778, parent_id: 1 } }]])
  const kept = await keepRowsWithinTaxon([row(7, 500), row(8, 999)], ['subject'], lost, scope)
  assert.deepEqual(kept.map(r => r.id), [7, 8])
})

test('a partial name record (no parent_id) is fetched in full, never read as the root', async () => {
  const api = fakeApi()
  const scope = createTaxonScope(NAMES.get(10), api)
  const partial = new Map([['200', { id: 200, taxon_name_id: 20, taxon_name: { id: 20, cached_valid_taxon_name_id: 20 } }],
    ['280', { id: 280, taxon_name_id: 80, taxon_name: { id: 80, cached_valid_taxon_name_id: 90 } }]])
  const kept = await keepRowsWithinTaxon([row(1, 200), row(3, 280)], ['subject'], partial, scope)
  assert.deepEqual(kept.map(r => r.id), [1])
})

test('superseded: null, nothing decided', async () => {
  const scope = createTaxonScope(NAMES.get(10), fakeApi())
  assert.equal(await keepRowsWithinTaxon([row(3, 280)], ['subject'], otuById, scope, () => false), null)
})
