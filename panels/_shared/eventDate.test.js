import { test } from 'node:test'
import assert from 'node:assert/strict'
import { formatEventDate, eventDatePhrase } from './eventDate.js'

test('formatEventDate: eventDate wins when present', () => {
  assert.equal(formatEventDate({ eventDate: '1990-06-12', day: 12, month: 6, year: 1990 }), '1990-06-12')
})

test('formatEventDate: falls back to day.month.year when year is present', () => {
  assert.equal(formatEventDate({ day: 12, month: 6, year: 1990 }), '12.6.1990')
})

test('formatEventDate: year only', () => {
  assert.equal(formatEventDate({ year: 1990 }), '1990')
})

test('formatEventDate: without a year the month is written out', () => {
  assert.equal(formatEventDate({ day: 12, month: 6 }), '12 June')
  assert.equal(formatEventDate({ month: '5' }), 'May')
  assert.equal(formatEventDate({ day: 3 }), '3')
  assert.equal(formatEventDate({ month: 13 }), '13')
})

test('eventDatePhrase: in May, on 16 May, otherwise the plain date', () => {
  assert.equal(eventDatePhrase({ month: 5 }), 'in May')
  assert.equal(eventDatePhrase({ day: 16, month: 5 }), 'on 16 May')
  assert.equal(eventDatePhrase({ month: 5, year: 1890 }), '5.1890')
  assert.equal(eventDatePhrase({ eventDate: '1973-10', month: 10, year: 1973 }), '1973-10')
  assert.equal(eventDatePhrase({}), null)
})

test('formatEventDate: nothing at all -> null', () => {
  assert.equal(formatEventDate({}), null)
  assert.equal(formatEventDate(), null)
})
