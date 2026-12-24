import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checklistKeys, checklistsOf, taxonKeys } from './checklistMatch.js'

const rec = (otu_id, scientificName, scientificNameAuthorship, extra = {}) => ({
  otu_id, scientificName, scientificNameAuthorship,
  family: 'Curculionidae', tribe: 'Cyphicerini', genus: scientificName.split(' ')[0], ...extra
})
const LK = checklistKeys([
  rec('1', 'Myllocerus (Myllocerus) dentifer (Fabricius, 1792)', '(Fabricius, 1792)'),
  rec('2', 'Myllocerus (Myllocerus) undecimpustulatus undatus Marshall, 1916', 'Marshall, 1916'),
  rec('3', 'Myllocerus zeylanicus Marshall, 1916', 'Marshall, 1916'),
  rec('4', 'Ptochus refutus Marshall, 1916', 'Marshall, 1916', { reassessed: [{}] })
])
const lists = new Map([['sri-lanka', LK], ['india', new Set()]])
const where = (rank, name, otuId) => {
  const s = checklistsOf({ rank, name, otuId }, lists, new Set(['sri-lanka', 'india']))
  return s && [...s]
}

test('species: found by name with or without subgenus, whatever its OTU', () => {
  assert.deepEqual(where('species', 'Myllocerus (Myllocerus) dentifer', 99), ['sri-lanka'])
  assert.deepEqual(where('species', 'Myllocerus zeylanicus'), ['sri-lanka'])
  assert.deepEqual(where('species', 'Myllocerus viridanus', 98), [])
})

test('species: found by OTU id when the name changed since the build', () => {
  assert.deepEqual(where('species', 'Novogenus zeylanicus', 3), ['sri-lanka'])
})

test('a listed subspecies lists its species, but not another subspecies', () => {
  assert.deepEqual(where('species', 'Myllocerus undecimpustulatus'), ['sri-lanka'])
  assert.deepEqual(where('subspecies', 'Myllocerus (Myllocerus) undecimpustulatus undatus'), ['sri-lanka'])
  assert.deepEqual(where('subspecies', 'Myllocerus undecimpustulatus maculosus'), [])
})

test('higher taxa: by their column; subgenus by the names of its species', () => {
  assert.deepEqual(where('genus', 'Myllocerus'), ['sri-lanka'])
  assert.deepEqual(where('NomenclaturalRank::Iczn::FamilyGroup::Tribe', 'Cyphicerini'), ['sri-lanka'])
  assert.deepEqual(where('tribe', 'Lixini'), [])
  assert.deepEqual(where('subgenus', 'Myllocerus (Myllocerus)'), ['sri-lanka'])
  assert.deepEqual(where('subgenus', 'Myllocerus (Other)'), [])
})

test('a reassessed record is no evidence', () => {
  assert.deepEqual(where('genus', 'Ptochus'), [])
  assert.deepEqual(where('species', 'Ptochus refutus', 4), [])
})

test('a rank the checklists do not carry, or no name: null (unknown)', () => {
  assert.equal(where('supertribe', 'Lixitae'), null)
  assert.equal(where('species', ''), null)
  assert.equal(taxonKeys({ otuId: 5 }), null)
})

test('a selected checklist that did not load: listed elsewhere still counts, absence does not', () => {
  const selected = new Set(['sri-lanka', 'nepal'])
  const at = (name) => checklistsOf({ rank: 'species', name }, lists, selected)
  assert.deepEqual([...at('Myllocerus zeylanicus')], ['sri-lanka'])
  assert.equal(at('Myllocerus viridanus'), null)
})

test('a subspecies of which only the species is listed: null (unknown)', () => {
  assert.equal(where('subspecies', 'Myllocerus (Myllocerus) dentifer minor'), null)
  assert.equal(where('variety', 'Myllocerus zeylanicus ater'), null)
  assert.deepEqual(where('subspecies', 'Myllocerus viridanus minor'), [])
})

test('records of one OTU with different classification: all of them count', () => {
  const keys = checklistKeys([
    rec('7', 'Stenancylus stenosomus Aut, 1900', 'Aut, 1900', { genus: 'Liolepta' }),
    rec('7', 'Stenancylus stenosomus Aut, 1900', 'Aut, 1900', { genus: 'Stenancylus' })
  ])
  assert.ok(keys.has('genus:Liolepta') && keys.has('genus:Stenancylus'))
})
