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
 * this panel. A rejected call rejects the whole map, and no further call
 * starts: the calls still in flight finish, but the rest of the queue is
 * dropped rather than sent to a server that just failed.
 */
export async function mapWithConcurrency(items, limit, fn, isCurrent = () => true) {
  const results = new Array(items.length)
  let next = 0
  let stopped = false
  let failed = false
  async function worker() {
    while (next < items.length && !failed) {
      if (!isCurrent()) {
        stopped = true
        return
      }
      const index = next++
      try {
        results[index] = await fn(items[index], index)
      } catch (error) {
        failed = true
        throw error
      }
    }
  }
  // A missing or invalid limit means one at a time, never no worker at all
  // (Math.min(NaN, n) is NaN, which would start none and return blanks).
  const size = Number.isFinite(limit) && limit >= 1 ? Math.floor(limit) : 1
  const workers = Array.from({ length: Math.max(1, Math.min(size, items.length)) }, worker)
  await Promise.all(workers)
  return stopped || !isCurrent() ? null : results
}
