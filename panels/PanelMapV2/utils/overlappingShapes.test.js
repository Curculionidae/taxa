import { test } from 'node:test'
import assert from 'node:assert/strict'
import { geometryContains, mergePopupProperties } from './overlappingShapes.js'

const square = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]

test('point inside and outside a polygon', () => {
  const g = { type: 'Polygon', coordinates: [square(0, 0, 10, 10)] }
  assert.equal(geometryContains(g, 5, 5), true)
  assert.equal(geometryContains(g, 15, 5), false)
})

test('a hole is outside', () => {
  const g = { type: 'Polygon', coordinates: [square(0, 0, 10, 10), square(4, 4, 6, 6)] }
  assert.equal(geometryContains(g, 5, 5), false)
  assert.equal(geometryContains(g, 2, 2), true)
})

test('multipolygon: any part counts', () => {
  const g = { type: 'MultiPolygon', coordinates: [[square(0, 0, 1, 1)], [[...square(20, 20, 30, 30)]]] }
  assert.equal(geometryContains(g, 25, 25), true)
  assert.equal(geometryContains(g, 10, 10), false)
})

test('points and missing geometry never contain', () => {
  assert.equal(geometryContains({ type: 'Point', coordinates: [5, 5] }, 5, 5), false)
  assert.equal(geometryContains(null, 5, 5), false)
})

test('merge keeps clicked feature first and base/target aligned', () => {
  const a = { base: [{ id: 1 }], target: [{ id: 'a' }], shape: { id: 10 } }
  const b = { base: [{ id: 2 }, { id: 3 }], target: [{ id: 'b' }, { id: 'c' }], shape: { id: 11 } }
  const m = mergePopupProperties(a, [b])
  assert.deepEqual(m.base.map((x) => x.id), [1, 2, 3])
  assert.deepEqual(m.target.map((x) => x.id), ['a', 'b', 'c'])
  assert.equal(mergePopupProperties(a, []), a)
})

test('merge drops a record already listed', () => {
  const a = { base: [{ id: 1, type: 'AssertedDistribution' }], target: [{ id: 'a' }] }
  const b = { base: [{ id: 1, type: 'AssertedDistribution' }], target: [{ id: 'a' }] }
  assert.equal(mergePopupProperties(a, [b]).base.length, 1)
})

test('a click on a repeated world copy (lng + 360) still hits', () => {
  const g = { type: 'Polygon', coordinates: [square(30, 50, 40, 60)] }
  assert.equal(geometryContains(g, 35 + 360, 55), true)
  assert.equal(geometryContains(g, 35 - 720, 55), true)
})
