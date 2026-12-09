import { readBrowserSession, writeBrowserSession } from './browserSessionStorage.js'

const VIEW_MODE_KEY = 'taxonpages:biological-associations:view'

/** The three views, in the order their buttons appear: Raw data, Advanced,
 *  Field Assistant. `standard` is the Field Assistant and `expert` is Raw data;
 *  the code names stayed after the labels were changed. */
export const VIEW_MODES = Object.freeze(['expert', 'advanced', 'standard'])

export const VIEW_MODE_LABELS = Object.freeze({
  standard: 'Field Assistant',
  advanced: 'Advanced',
  expert: 'Raw data'
})

export const DEFAULT_VIEW_MODE = 'expert'

/**
 * The view the reader last chose, for the next taxon page and the next tab.
 * Someone comparing two taxa in Advanced should not have to reselect it on
 * every page, and the same session cookie that validates the Advanced column
 * settings validates this: it is shared between tabs, and it expires with the
 * browser session rather than following the reader indefinitely.
 *
 * Anything but a mode this panel still has falls back to the default view
 * (Raw data), so a renamed or dropped view cannot leave the panel with no
 * table at all.
 */
export function readViewMode(browser = globalThis) {
  const mode = readBrowserSession(VIEW_MODE_KEY, browser)
  return VIEW_MODES.includes(mode) ? mode : DEFAULT_VIEW_MODE
}

export function writeViewMode(mode, browser = globalThis) {
  if (VIEW_MODES.includes(mode)) writeBrowserSession(VIEW_MODE_KEY, mode, browser)
}

const RAW_PER_PAGE_KEY = 'taxonpages:biological-associations:raw-per'

/** Records per page offered in Raw data, the same choice Advanced offers. */
export const RAW_PAGE_SIZES = Object.freeze([50, 100])

/**
 * Raw data's page size the reader last chose, kept like the view itself: for
 * the next taxon page and tab, until the browser session ends. Anything else
 * falls back to `fallback` (the panel's `per` prop) when that is one of the
 * offered sizes, otherwise to the first size.
 */
export function readRawPerPage(fallback = RAW_PAGE_SIZES[0], browser = globalThis) {
  const per = Number(readBrowserSession(RAW_PER_PAGE_KEY, browser))
  if (RAW_PAGE_SIZES.includes(per)) return per
  return RAW_PAGE_SIZES.includes(fallback) ? fallback : RAW_PAGE_SIZES[0]
}

export function writeRawPerPage(per, browser = globalThis) {
  if (RAW_PAGE_SIZES.includes(per)) writeBrowserSession(RAW_PER_PAGE_KEY, per, browser)
}

const RAW_GROUP_BY_KEY = 'taxonpages:biological-associations:raw-group-by'

/** Raw data's "Group by" on summary pages (family group and above), in button
 * order: the summary by family or by genus, or none -- every record in the
 * paged table (ts, 2026-12-08). */
export const RAW_GROUP_BY = Object.freeze(['family', 'genus', 'none'])

export const RAW_GROUP_BY_LABELS = Object.freeze({
  family: 'Family',
  genus: 'Genus',
  none: 'None'
})

/** The grouping the reader last chose, kept like the view and the page size:
 * for the next taxon page and tab, until the browser session ends. Anything
 * else falls back to Family, the panel's grouping before the choice. */
export function readRawGroupBy(browser = globalThis) {
  const value = readBrowserSession(RAW_GROUP_BY_KEY, browser)
  return RAW_GROUP_BY.includes(value) ? value : RAW_GROUP_BY[0]
}

export function writeRawGroupBy(value, browser = globalThis) {
  if (RAW_GROUP_BY.includes(value)) writeBrowserSession(RAW_GROUP_BY_KEY, value, browser)
}
