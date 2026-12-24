import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseStored, selectionKeys } from './geoPrefs.js'

const LISTS = [{ key: 'sri-lanka', iso2: 'LK' }, { key: 'somaliland', iso2: null }]

test('parseStored: areas, the older territories, and rubbish', () => {
  assert.deepEqual(parseStored('{"areas":["sri-lanka",3]}'), ['sri-lanka'])
  assert.deepEqual(parseStored('{"groupings":["europe"],"territories":["LK"]}'), ['LK'])
  assert.deepEqual(parseStored('{"areas":"x"}'), [])
  assert.deepEqual(parseStored('not json'), [])
  assert.deepEqual(parseStored(null), [])
})

test('selectionKeys: keeps checklist keys, maps ISO codes, drops the rest', () => {
  assert.deepEqual(selectionKeys(['LK', 'sri-lanka', 'somaliland', 'atlantis'], LISTS), ['sri-lanka', 'somaliland'])
  assert.deepEqual(selectionKeys([], LISTS), [])
})
