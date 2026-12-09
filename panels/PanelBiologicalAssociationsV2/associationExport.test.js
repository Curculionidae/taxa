import { test } from 'node:test'
import assert from 'node:assert/strict'
import { associationExportCells, associationExportHeader } from './associationExport.js'

// A weevil specimen (CollectionObject) on a plant recorded under a synonym:
// Dorycnium suffruticosum Vill., now Lotus dorycnium L.
const lotus = { id: 2, nomenclatural_code: 'icn', cached: 'Lotus dorycnium', cached_html: '<i>Lotus dorycnium</i>',
  cached_author_year: 'L.', cached_valid_taxon_name_id: 2 }
const synonym = { id: 3, nomenclatural_code: 'icn', cached: 'Lotus suffruticosus', cached_author_year: 'Vill.',
  cached_original_combination: 'Dorycnium suffruticosum', cached_valid_taxon_name_id: 2 }
const weevil = { id: 1, nomenclatural_code: 'iczn', cached: 'Hypera postica', cached_html: '<i>Hypera postica</i>',
  cached_author_year: '(Gyllenhal, 1813)', cached_valid_taxon_name_id: 1 }
const taxa = {
  otuById: new Map([
    ['10', { id: 10, taxon_name_id: 1, taxon_name: weevil }],
    ['30', { id: 30, taxon_name_id: 3, taxon_name: synonym, accepted_otu_id: 20, accepted_taxon_name: lotus }]
  ]),
  dwcBySpecimen: new Map([['CollectionObject:500', { country: 'Germany', stateProvince: 'Saxony', locality: 'Dresden',
    decimalLatitude: 51.05, decimalLongitude: 13.74, eventDate: '2024-06-01', recordedBy: 'T. Collector', catalogNumber: 'SNSD 1' }]])
}
const classification = new Map([['1', { family: 'Curculionidae' }], ['2', { family: 'Fabaceae' }], ['3', { family: 'Fabaceae' }]])
const rows = [{ id: 99, subject: { type: 'CollectionObject', id: 500, label: 'CollectionObject 500' }, subject_otu_id: 10,
  object: { type: 'AnatomicalPart', id: 7, label: 'leaf: Lotus suffruticosus' }, object_otu_id: 30,
  relationship: 'feeding on' }]
const metadata = {
  citations: new Map([['99', [{ id: 1, short: 'Smith, 2000: 12', full: '<i>Smith</i>, A. (2000) Weevils.', sourceType: 'Source::Bibtex' }]]]),
  distributions: new Map([['99', [{ area: 'Germany', isAbsent: false }, { area: 'France', isAbsent: true }]]]),
  depictions: new Map([['99', [{ id: 1 }]]]),
  tags: new Map([['99', ['checked']]]),
  attributes: new Map([['99', [{ id: 1, name: 'abundance', value: 'rare' }]]])
}

const cell = (cells, column) => cells[1][associationExportHeader().indexOf(column)]

test('one header row and one row per association, all columns filled as strings', () => {
  const cells = associationExportCells(rows, taxa, metadata, classification)
  assert.equal(cells.length, 2)
  assert.equal(cells[1].length, associationExportHeader().length)
  assert.ok(cells[1].every(value => typeof value === 'string'))
  assert.equal(cell(cells, 'Association ID'), '99')
  assert.equal(cell(cells, 'Relationship'), 'feeding on')
})

test('the subject specimen carries its record and DwC locality', () => {
  const cells = associationExportCells(rows, taxa, metadata, classification)
  assert.equal(cell(cells, 'Subject name'), 'Hypera postica (Gyllenhal, 1813)')
  assert.equal(cell(cells, 'Subject family'), 'Curculionidae')
  assert.equal(cell(cells, 'Subject record type'), 'CollectionObject')
  assert.equal(cell(cells, 'Subject record ID'), '500')
  assert.equal(cell(cells, 'Subject OTU ID'), '10')
  assert.equal(cell(cells, 'Subject locality'), 'Dresden')
  assert.equal(cell(cells, 'Subject latitude'), '51.05')
  assert.equal(cell(cells, 'Subject collector'), 'T. Collector')
  assert.equal(cell(cells, 'Object record type'), '')
})

test('the object gives the current name and the name it was recorded under', () => {
  const cells = associationExportCells(rows, taxa, metadata, classification)
  assert.equal(cell(cells, 'Object name'), 'Lotus dorycnium L.')
  assert.equal(cell(cells, 'Object name as recorded'), 'Dorycnium suffruticosum Vill.')
  assert.equal(cell(cells, 'Object genus'), 'Lotus')
  assert.equal(cell(cells, 'Object species'), 'dorycnium')
  assert.equal(cell(cells, 'Object authorship'), 'L.')
  assert.equal(cell(cells, 'Object anatomical part'), 'leaf')
  assert.equal(cell(cells, 'Subject name as recorded'), 'Hypera postica (Gyllenhal, 1813)')
})

test('annotations: citations, distributions, depictions, tags, attributes', () => {
  const cells = associationExportCells(rows, taxa, metadata, classification)
  assert.equal(cell(cells, 'Citations'), 'Smith, 2000: 12')
  assert.equal(cell(cells, 'Full references'), 'Smith, A. (2000) Weevils.')
  assert.equal(cell(cells, 'Asserted distributions'), 'Germany; France (absent)')
  assert.equal(cell(cells, 'Depictions'), 'Present')
  assert.equal(cell(cells, 'Tags'), 'checked')
  assert.equal(cell(cells, 'Data attributes'), 'abundance: rare')
})

import { associationTsv } from './associationExport.js'
test('the file is tab separated, one record per line', () => {
  assert.equal(associationTsv([['a', 'b\tc'], ['line\nbreak', '']]), 'a\tb c\nline break\t\n')
})

import { tsvCell } from './associationExport.js'
test('a cell cannot become a formula, and quotes stay inside their cell', () => {
  assert.equal(tsvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`)
  assert.equal(tsvCell('+49 123'), "'+49 123")
  assert.equal(tsvCell('@home'), "'@home")
  assert.equal(tsvCell('- leaf'), "'- leaf")
  // Coordinates and other numbers stay numbers.
  assert.equal(tsvCell('-33.51'), '-33.51')
  assert.equal(tsvCell('+7'), '+7')
  assert.equal(tsvCell('1e-3'), '1e-3')
  assert.equal(tsvCell('"quoted" name'), '"""quoted"" name"')
  assert.equal(tsvCell('Smith, A. (2000) Weevils.'), 'Smith, A. (2000) Weevils.')
  assert.equal(tsvCell(null), '')
})
