/**
 * Run `fn` over `items` with at most `limit` calls in flight, and return the
 * results in input order.
 *
 * A pool, not rounds: a new call starts as soon as any call finishes, so one
 * slow request never holds back the ones queued behind it. sfg.taxonworks.org
 * speaks HTTP/2, so the browser puts no cap of its own on parallel requests;
 * `limit` is the only thing bounding how hard one reader's page leans on the
 * shared server.
 *
 * Once `isCurrent()` turns false (the reader moved to another taxon or view)
 * no further call starts and the result is null, like every other loader in
 * this panel. A rejected call rejects the whole map.
 */
export async function mapWithConcurrency(items, limit, fn, isCurrent = () => true) {
  const results = new Array(items.length)
  let next = 0
  let stopped = false
  async function worker() {
    while (next < items.length) {
      if (!isCurrent()) {
        stopped = true
        return
      }
      const index = next++
      results[index] = await fn(items[index], index)
    }
  }
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker)
  await Promise.all(workers)
  return stopped || !isCurrent() ? null : results
}
