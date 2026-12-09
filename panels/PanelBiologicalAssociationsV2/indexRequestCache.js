/**
 * indexRequestCache.js
 *
 * One read of each `/biological_associations/basic` index per taxon, shared by
 * every view (ts, 2026-12-08). Raw data's summary, the Field Assistant and
 * Advanced each read the same index of the whole taxon: Raw data the combined
 * `otu_query` index and the two directional ones ("taxon as subject", "taxon
 * as object"), the Field Assistant the two directional ones again, Advanced the
 * combined one again. With this cache the second view takes the response the
 * first one already has, and a view switch costs no index request.
 *
 * In R terms: memoise::memoise() around the request function, with the
 * request's URL and parameters as the key and the cache cleared when the page
 * moves to another taxon.
 *
 * `extend[]` is left out of the key: TaxonWorks' basic.json.jbuilder (checked
 * in 0.68.0) builds every row from BiologicalAssociationIndex and never reads
 * `extend`, so Advanced's request (which sends it) and the summary's (which
 * does not) return the same rows.
 */

const IGNORED_PARAMS = new Set(['extend'])
const CACHED_PATHS = new Set(['/biological_associations/basic'])

/** The request as one string: path plus every parameter, from the query
 * string and from axios `params` alike, sorted, `extend` left out. Arrays are
 * written the way axios sends them (`key[]=a&key[]=b`). */
export function canonicalRequestKey(url, params = {}) {
  const [path, query = ''] = url.split('?')
  const pairs = [...new URLSearchParams(query)]
  for (const [key, value] of Object.entries(params || {})) {
    if (value === undefined || value === null) continue
    if (Array.isArray(value)) value.forEach(item => pairs.push([key.endsWith('[]') ? key : `${key}[]`, String(item)]))
    else pairs.push([key, String(value)])
  }
  const kept = pairs.filter(([key]) => !IGNORED_PARAMS.has(key.replace(/\[\]$/, '')))
  kept.sort(([a, av], [b, bv]) => (a < b ? -1 : a > b ? 1 : av < bv ? -1 : av > bv ? 1 : 0))
  return path + '?' + kept.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&')
}

/**
 * An `api` with the same `get` as makeAPIRequest, for the loaders that take
 * one. Index requests are answered from `cache` (Map key -> promise of the
 * axios response) when the same request was made before; everything else
 * goes straight through. A failed request is forgotten, so a retry asks again.
 * Concurrent identical requests share one promise.
 */
export function cachingIndexApi(api, cache = new Map()) {
  return {
    get(url, config = {}) {
      if (!CACHED_PATHS.has(url.split('?')[0])) return api.get(url, config)
      const key = canonicalRequestKey(url, config.params)
      if (!cache.has(key)) {
        const request = api.get(url, config)
        cache.set(key, request)
        request.catch(() => { if (cache.get(key) === request) cache.delete(key) })
      }
      return cache.get(key)
    }
  }
}
