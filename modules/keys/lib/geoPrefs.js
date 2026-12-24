// The areas picked in the key's area filter: checklist keys ('sri-lanka'). Persisted
// per browser in localStorage under one global key, so a chosen area carries across
// keys (mirrors lib/format.js).

const STORAGE_KEY = 'taxonpages:key-geography'

const strings = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [])

// A stored string -> string[]. Before the filter used the checklists, it stored ISO
// codes as `territories` (and region presets, which are gone); selectionKeys maps them.
export function parseStored(raw) {
  try {
    const o = JSON.parse(raw)
    return strings(o?.areas ?? o?.territories)
  } catch {
    return []
  }
}

// Stored entries -> keys of existing checklists: the key itself, or an old ISO code.
export function selectionKeys(stored, checklists) {
  const byId = new Map()
  for (const c of checklists) {
    byId.set(c.key, c.key)
    if (c.iso2) byId.set(c.iso2, c.key)
  }
  return [...new Set(stored.map((s) => byId.get(s)).filter(Boolean))]
}

export function readGeoPrefs() {
  try {
    return parseStored(localStorage.getItem(STORAGE_KEY))
  } catch {
    return [] // private mode / SSR
  }
}

export function writeGeoPrefs(areas) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ areas }))
  } catch {
    /* ignore */
  }
}
