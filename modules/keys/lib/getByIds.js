// GET the rows of a TaxonWorks index for a list of ids, split over several requests.
//
// The server refuses a URL over about 8 KB with "414 Request-URI Too Large", which
// `taxon_name_id[]=…` reaches at roughly 300 ids (key 35817: 413 names in Myllocerus).
// `get` is passed in (makeAPIRequest.get), so this stays Node-testable.
// Rejects when any request fails.

const CHUNK = 100

export async function getByIds(get, path, param, ids, extra = {}) {
  const unique = [...new Set(ids)].filter((id) => id != null)
  const requests = []
  for (let i = 0; i < unique.length; i += CHUNK) {
    const q = new URLSearchParams({ per: '1000', ...extra })
    unique.slice(i, i + CHUNK).forEach((id) => q.append(param, id))
    requests.push(get(`${path}?${q}`))
  }
  const pages = await Promise.all(requests)
  return pages.flatMap(({ data }) => (Array.isArray(data) ? data : []))
}
