import test from 'node:test'
import assert from 'node:assert/strict'
import { RAW_PAGE_SIZES, readRawPerPage, writeRawPerPage, readViewMode, writeViewMode } from './viewModePreference.js'

// A stand-in for the browser: one cookie jar and one localStorage, as
// browserSessionStorage.js reads and writes them.
function fakeBrowser() {
  const store = new Map()
  return {
    document: { cookie: '' },
    localStorage: {
      getItem: key => store.has(key) ? store.get(key) : null,
      setItem: (key, value) => store.set(key, String(value))
    },
    crypto: { randomUUID: () => 'session-1' },
    location: { protocol: 'http:' }
  }
}

test('Raw data offers 50 and 100 records per page, like Advanced', () => {
  assert.deepEqual([...RAW_PAGE_SIZES], [50, 100])
})

test('Raw data page size: the panel default until the reader picks one', () => {
  const browser = fakeBrowser()
  assert.equal(readRawPerPage(50, browser), 50)
  writeRawPerPage(100, browser)
  assert.equal(readRawPerPage(50, browser), 100)
})

test('Raw data page size: sizes the dropdown does not offer are ignored', () => {
  const browser = fakeBrowser()
  writeRawPerPage(25, browser)
  assert.equal(readRawPerPage(50, browser), 50)
  // A `per` prop outside the offered sizes falls back to the first size.
  assert.equal(readRawPerPage(30, browser), 50)
})

test('Raw data page size is kept apart from the saved view', () => {
  const browser = fakeBrowser()
  writeViewMode('advanced', browser)
  writeRawPerPage(100, browser)
  assert.equal(readViewMode(browser), 'advanced')
  assert.equal(readRawPerPage(50, browser), 100)
})
