import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_VIEW_MODE, RAW_GROUP_BY, RAW_GROUP_BY_LABELS, RAW_PAGE_SIZES, VIEW_MODES, VIEW_MODE_LABELS, readRawGroupBy,
  readRawPerPage, readViewMode, writeRawGroupBy, writeRawPerPage, writeViewMode } from './viewModePreference.js'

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

const VIEW_KEY = 'taxonpages:biological-associations:view'

test('the three views keep their order and their labels', () => {
  assert.deepEqual([...VIEW_MODES], ['expert', 'advanced', 'standard'])
  assert.deepEqual(VIEW_MODES.map(mode => VIEW_MODE_LABELS[mode]), ['Raw data', 'Advanced', 'Field Assistant'])
  assert.equal(DEFAULT_VIEW_MODE, 'expert')
})

test('a chosen view is read back by the next page and the next tab', () => {
  // One browser = one cookie jar and one localStorage, which every page and
  // tab of the site share.
  const browser = fakeBrowser()
  assert.equal(readViewMode(browser), 'expert')
  writeViewMode('standard', browser)
  assert.equal(readViewMode(browser), 'standard')
  writeViewMode('advanced', browser)
  assert.equal(readViewMode(browser), 'advanced')
})

test('the saved view ends with the browser session', () => {
  const browser = fakeBrowser()
  writeViewMode('advanced', browser)
  browser.document.cookie = '' // the session cookie is gone after a restart
  assert.equal(readViewMode(browser), 'expert')
})

test('a stored view the panel no longer has falls back to Raw data, and an unknown one is never written', () => {
  const browser = fakeBrowser()
  writeViewMode('advanced', browser)
  const session = JSON.parse(browser.localStorage.getItem(VIEW_KEY)).session
  browser.localStorage.setItem(VIEW_KEY, JSON.stringify({ session, preferences: 'grid' }))
  assert.equal(readViewMode(browser), 'expert')

  const fresh = fakeBrowser()
  writeViewMode('grid', fresh)
  assert.equal(fresh.localStorage.getItem(VIEW_KEY), null)
})

test('blocked storage leaves the default in place instead of throwing', () => {
  const blocked = fakeBrowser()
  blocked.localStorage = {
    getItem: () => { throw new Error('SecurityError') },
    setItem: () => { throw new Error('SecurityError') }
  }
  assert.doesNotThrow(() => writeViewMode('advanced', blocked))
  assert.equal(readViewMode(blocked), 'expert')
  assert.doesNotThrow(() => writeRawPerPage(100, blocked))
  assert.equal(readRawPerPage(50, blocked), 50)
})

test('Raw data Group by: Family, Genus, None, in that order', () => {
  assert.deepEqual(RAW_GROUP_BY.map(value => RAW_GROUP_BY_LABELS[value]), ['Family', 'Genus', 'None'])
})

test('Raw data Group by: Family until the reader picks another, then that one', () => {
  const browser = fakeBrowser()
  assert.equal(readRawGroupBy(browser), 'family')
  writeRawGroupBy('none', browser)
  assert.equal(readRawGroupBy(browser), 'none')
  writeRawGroupBy('genus', browser)
  assert.equal(readRawGroupBy(browser), 'genus')
})

test('Raw data Group by: kept apart from the view and the page size, gone with the session', () => {
  const browser = fakeBrowser()
  writeViewMode('advanced', browser)
  writeRawPerPage(100, browser)
  writeRawGroupBy('none', browser)
  assert.equal(readViewMode(browser), 'advanced')
  assert.equal(readRawPerPage(50, browser), 100)
  assert.equal(readRawGroupBy(browser), 'none')
  writeRawGroupBy('order', browser) // not offered: ignored
  assert.equal(readRawGroupBy(browser), 'none')
  browser.document.cookie = ''
  assert.equal(readRawGroupBy(browser), 'family')
})
