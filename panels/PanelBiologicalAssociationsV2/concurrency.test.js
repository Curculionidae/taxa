import { test } from 'node:test'
import assert from 'node:assert/strict'

import { mapWithConcurrency } from './concurrency.js'

const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms))

test('mapWithConcurrency: never more than `limit` calls in flight', async () => {
  let inFlight = 0
  let peak = 0
  await mapWithConcurrency([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 3, async item => {
    inFlight++
    peak = Math.max(peak, inFlight)
    await tick(item % 3)
    inFlight--
    return item
  })
  assert.equal(peak, 3)
})

test('mapWithConcurrency: results keep the input order, however the calls finish', async () => {
  const result = await mapWithConcurrency([30, 10, 20, 0], 4, async ms => {
    await tick(ms)
    return ms * 2
  })
  assert.deepEqual(result, [60, 20, 40, 0])
})

test('mapWithConcurrency: a pool, not rounds -- a slow call does not hold back the next', async () => {
  let slowDone = false
  const startedWhileSlowRan = []
  await mapWithConcurrency(['slow', 'a', 'b', 'c'], 2, async item => {
    if (item !== 'slow' && !slowDone) startedWhileSlowRan.push(item)
    await tick(item === 'slow' ? 40 : 1)
    if (item === 'slow') slowDone = true
  })
  // With rounds of two, 'b' and 'c' would wait for 'slow' to finish; with a
  // pool each starts as soon as the call before it is done.
  assert.deepEqual(startedWhileSlowRan, ['a', 'b', 'c'])
})

test('mapWithConcurrency: a missing or invalid limit runs one call at a time, never none', async () => {
  for (const limit of [undefined, NaN, 0, -3]) {
    let inFlight = 0
    let peak = 0
    const result = await mapWithConcurrency([1, 2, 3], limit, async item => {
      peak = Math.max(peak, ++inFlight)
      await tick(1)
      inFlight--
      return item * 2
    })
    assert.deepEqual(result, [2, 4, 6], String(limit))
    assert.equal(peak, 1, String(limit))
  }
})

test('mapWithConcurrency: starts nothing new once isCurrent() turns false, and returns null', async () => {
  let current = true
  const started = []
  const result = await mapWithConcurrency([1, 2, 3, 4, 5], 2, async item => {
    started.push(item)
    if (item === 2) current = false
    await tick(1)
    return item
  }, () => current)
  assert.equal(result, null)
  assert.deepEqual(started, [1, 2])
})

test('mapWithConcurrency: a rejected call rejects the whole map', async () => {
  await assert.rejects(
    mapWithConcurrency([1, 2, 3], 2, async item => {
      if (item === 2) throw new Error('boom')
      return item
    }),
    /boom/
  )
})

test('mapWithConcurrency: an empty list resolves to an empty list', async () => {
  assert.deepEqual(await mapWithConcurrency([], 4, async () => 1), [])
})

test('mapWithConcurrency: starts no new call once one has rejected', async () => {
  const started = []
  await assert.rejects(mapWithConcurrency([1, 2, 3, 4, 5, 6], 2, async item => {
    started.push(item)
    await tick(1)
    if (item === 1) throw new Error('boom')
    return item
  }), /boom/)
  await tick(20)
  // 1 and 2 were in flight when 1 failed; nothing after that may start.
  assert.deepEqual(started, [1, 2])
})
