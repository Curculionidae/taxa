import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groupStandardAssociations, standardTaxonName } from './groupStandardAssociations.js'

test('standardTaxonName keeps genus and species, drops subgenus and authorship', () => {
  assert.equal(standardTaxonName('Medicago sativa'), 'Medicago sativa')
  assert.equal(standardTaxonName('Medicago sativa L.'), 'Medicago sativa')
  assert.equal(standardTaxonName('Hypera (Kippenbergia) arator (Linnaeus, 1758)'), 'Hypera arator')
  assert.equal(standardTaxonName('Medicago × varia Martyn'), 'Medicago × varia')
  assert.equal(standardTaxonName('Carex sp.'), 'Carex sp.')
  assert.equal(standardTaxonName('Medicago'), 'Medicago')
})

test('standardTaxonName keeps subspecies, varieties and forms (ts, 2026-12-22)', () => {
  // ICZN: TaxonWorks writes a subspecies as a trinomial without a marker.
  assert.equal(standardTaxonName('Hypera (Hypera) postica postica'), 'Hypera postica postica')
  assert.equal(standardTaxonName('Hypera postica postica (Gyllenhal, 1813)'), 'Hypera postica postica')
  // ICN: TaxonWorks' markers subsp., var., subvar., f. (and older spellings).
  assert.equal(standardTaxonName('Medicago sativa subsp. falcata (L.) Arcang.'), 'Medicago sativa subsp. falcata')
  assert.equal(standardTaxonName('Trifolium pratense var. sativum'), 'Trifolium pratense var. sativum')
  assert.equal(standardTaxonName('Trifolium pratense subsp. pratense var. americanum'), 'Trifolium pratense subsp. pratense var. americanum')
  assert.equal(standardTaxonName('Vicia sativa var. sativa subvar. alba'), 'Vicia sativa var. sativa subvar. alba')
  assert.equal(standardTaxonName('Brassica oleracea f. alba'), 'Brassica oleracea f. alba')
  assert.equal(standardTaxonName('Brassica oleracea forma alba'), 'Brassica oleracea forma alba')
  assert.equal(standardTaxonName('Medicago sativa ssp. falcata'), 'Medicago sativa ssp. falcata')
})

test('standardTaxonName does not take an author particle for an epithet', () => {
  assert.equal(standardTaxonName('Otiorhynchus ovatus de Geer, 1775'), 'Otiorhynchus ovatus')
  assert.equal(standardTaxonName('Sitona lineatus von Heyden'), 'Sitona lineatus')
})

test('standardTaxonName leaves text that is no genus-or-lower name as it is', () => {
  assert.equal(standardTaxonName('Fabaceae'), 'Fabaceae')
  assert.equal(standardTaxonName('Unidentified taxon'), 'Unidentified taxon')
  assert.equal(standardTaxonName(''), '')
  assert.equal(standardTaxonName(null), '')
})

// A weevil page: the plants are the Objects, grouped by their TaxonName.
const plant = (id, taxonNameId, cached, rank) => ({
  id, taxon_name_id: taxonNameId, name: null,
  taxon_name: { id: taxonNameId, cached, rank, cached_valid_taxon_name_id: taxonNameId }
})
const otuById = new Map([
  ['301', plant(301, 31, 'Medicago sativa', 'species')],
  ['305', plant(305, 35, 'Medicago sativa subsp. falcata', 'subspecies')],
  ['306', plant(306, 36, 'Trifolium pratense var. sativum', 'variety')],
  ['307', plant(307, 37, 'Brassica oleracea var. capitata subvar. alba', 'subvariety')]
])
const row = (id, objectOtuId) => ({
  id,
  relationship: 'feeding on',
  subject_otu_id: 201,
  object_otu_id: objectOtuId,
  subject: { id: 201, type: 'Otu', label: 'Hypera postica', family: 'Curculionidae' },
  object: { id: objectOtuId, type: 'Otu', label: otuById.get(String(objectOtuId)).taxon_name.cached, family: 'Fabaceae' }
})

test('the Field Assistant shows a subspecies or variety under its own name, not as its species', () => {
  const groups = groupStandardAssociations(
    [row(1, 301), row(2, 305), row(3, 305), row(4, 306), row(5, 307)], 'subject', otuById)
  const byName = Object.fromEntries(groups.map(g => [g.name, g]))
  assert.deepEqual(Object.keys(byName).sort(), [
    'Brassica oleracea var. capitata subvar. alba',
    'Medicago sativa',
    'Medicago sativa subsp. falcata',
    'Trifolium pratense var. sativum'
  ])
  assert.equal(byName['Medicago sativa'].count, 1)
  assert.equal(byName['Medicago sativa subsp. falcata'].count, 2)
  assert.equal(byName['Medicago sativa subsp. falcata'].otuId, 305)
  // Epithets italic, rank markers upright.
  assert.equal(byName['Medicago sativa'].nameHtml, '<em>Medicago sativa</em>')
  assert.equal(byName['Medicago sativa subsp. falcata'].nameHtml, '<em>Medicago sativa</em> subsp. <em>falcata</em>')
  assert.equal(byName['Trifolium pratense var. sativum'].nameHtml, '<em>Trifolium pratense</em> var. <em>sativum</em>')
  assert.equal(byName['Brassica oleracea var. capitata subvar. alba'].italic, true)
})

test('a row without an italic name has no nameHtml', () => {
  const unnamed = new Map([['401', { id: 401, name: 'Plant on fence', taxon_name_id: null, taxon_name: null }]])
  const [group] = groupStandardAssociations([{
    id: 9, relationship: 'feeding on', subject_otu_id: 201, object_otu_id: 401,
    subject: { id: 201, type: 'Otu', label: 'Hypera postica' },
    object: { id: 401, type: 'Otu', label: 'Plant on fence' }
  }], 'subject', unnamed)
  assert.equal(group.nameHtml, null)
  assert.equal(group.name, 'Plant on fence')
})
