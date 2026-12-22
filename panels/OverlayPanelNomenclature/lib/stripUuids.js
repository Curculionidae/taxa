/**
 * Removes the UUIDs TaxonWorks prints in a type-material line of the
 * nomenclature catalog, e.g.
 *   "Holotype; male, adult; 7969d101-32b7-49f0-87e4-d6ac4d85ac0d; deposited at: …"
 * becomes "Holotype; male, adult; deposited at: …".
 *
 * Only a free-standing UUID goes: catalog numbers ("ZIN 123") never match, and
 * a UUID that is part of something longer ("urn:uuid:…", a URL, a longer
 * token) is kept. Only visible text is edited, never markup, so link targets
 * stay intact.
 */

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const FREE = `(?<![0-9a-z\\-:/.#=?&_])${UUID}(?![0-9a-z\\-/_])`

// "; <uuid>" anywhere, then "<uuid>; " at the start, then a lone "<uuid>".
const AFTER_SEPARATOR = new RegExp(`\\s*;\\s*${FREE}`, 'gi')
const LEADING = new RegExp(`^\\s*${FREE}\\s*;?\\s*`, 'i')
const BARE = new RegExp(`\\s*${FREE}`, 'gi')
const ANY = new RegExp(FREE, 'i')

/** Plain text in, plain text out. */
export function stripUuids(text) {
  if (!text) return text

  return text.replace(AFTER_SEPARATOR, '').replace(LEADING, '').replace(BARE, '')
}

export function hasUuid(text) {
  return ANY.test(text || '')
}

/**
 * Strips the UUIDs from every text node under `element`. A UUID alone in its
 * own tag leaves "a; " before it and "; b" after it: the second ";" goes, so
 * the line does not read "a; ; b".
 */
export function stripUuidsInElement(element) {
  if (!hasUuid(element.textContent)) return

  const walker = element.ownerDocument.createTreeWalker(element, 4 /* NodeFilter.SHOW_TEXT */)
  const nodes = []
  while (walker.nextNode()) nodes.push(walker.currentNode)

  let previous = ''
  let emptied = false // a UUID-only text node was cleared since `previous`
  for (const node of nodes) {
    const had = hasUuid(node.nodeValue)
    let value = had ? stripUuids(node.nodeValue) : node.nodeValue
    if (emptied && /;\s*$/.test(previous)) value = value.replace(/^\s*;\s*/, '')
    if (value !== node.nodeValue) node.nodeValue = value
    if (value.trim()) {
      previous = value
      emptied = false
    } else if (had) {
      emptied = true
    }
  }
}
