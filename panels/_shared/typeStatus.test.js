import { test } from 'node:test'
import assert from 'node:assert/strict'
import { typeLabelStyle, shownIndividualCount } from './typeStatus.js'

const paper = (cell) => typeLabelStyle(cell).backgroundColor

test('typeLabelStyle: name-bearing types get the red label', () => {
  assert.equal(paper('holotype of Aus bus Author, 1900'), 'var(--pp-type-label)')
  assert.equal(paper('lectotype of Aus bus Author, 1900'), 'var(--pp-type-label)')
})

test('typeLabelStyle: paratype and paralectotype get the yellow label', () => {
  assert.equal(paper('paratype of Aus bus Author, 1900'), 'var(--pp-type-label-other)')
  assert.equal(paper('paralectotype of Aus bus Author, 1900'), 'var(--pp-type-label-other)')
})

test('typeLabelStyle: a name-bearing type wins in a mixed cell', () => {
  assert.equal(paper('paratype of Aus bus | holotype of Aus cus'), 'var(--pp-type-label)')
})

test('typeLabelStyle: black print on both', () => {
  assert.equal(typeLabelStyle('paratype').color, 'var(--pp-type-label-ink)')
  assert.equal(typeLabelStyle('holotype').color, 'var(--pp-type-label-ink)')
})

test('shownIndividualCount: 1 with syntypes, paratypes or paralectotypes reads "?"', () => {
  assert.equal(shownIndividualCount({ individualCount: 1, typeStatus: 'paralectotypes of Aus bus' }), '?')
  assert.equal(shownIndividualCount({ individualCount: 1, typeStatus: 'syntypes of Aus bus Author, 1900' }), '?')
  assert.equal(shownIndividualCount({ individualCount: '1', typeStatus: 'Paratypes of Aus bus' }), '?')
  assert.equal(shownIndividualCount({ individualCount: 1, typeStatus: 'syntypes of Aus cus | paratypes of Aus bus' }), '?')
})

test('shownIndividualCount: a real count, a singular type or no type stays as it is', () => {
  assert.equal(shownIndividualCount({ individualCount: 3, typeStatus: 'syntypes of Aus bus' }), 3)
  assert.equal(shownIndividualCount({ individualCount: 1, typeStatus: 'syntype of Aus bus' }), 1)
  assert.equal(shownIndividualCount({ individualCount: 1, typeStatus: 'one of the syntypes of Aus bus' }), 1)
  assert.equal(shownIndividualCount({ individualCount: 1, typeStatus: 'paralectotype of Aus bus' }), 1)
  assert.equal(shownIndividualCount({ individualCount: 1 }), 1)
  assert.equal(shownIndividualCount({ individualCount: 1, typeStatus: 'holotype of Aus cus | paratypes of Aus bus' }), 1)
})
