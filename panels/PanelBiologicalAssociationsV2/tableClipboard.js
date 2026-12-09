// Tabs/newlines separate Excel cells/rows; embedded whitespace stays in its cell.
const cellText = value => String(value).replace(/[\t\r\n]+/g, ' ').trim()
const escapeHtml = value => cellText(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char])

export function tableClipboardData(cells) {
  return {
    text: cells.map(row => row.map(cellText).join('\t')).join('\n'),
    html: '<table>' + cells.map(row => '<tr>' + row.map(cell =>
      `<td>${escapeHtml(cell)}</td>`).join('') + '</tr>').join('') + '</table>'
  }
}

/** Copy whole selected cells when icons are involved. Other text selections
 * retain the browser's normal behavior. Only the current table is handled.
 *
 * A cell holding a `data-copy-extra` attribute (on itself or on an element in
 * it) becomes two cells in the copy: its own text, then the attribute's value,
 * which may be empty. The Species/Label cells use it for the record type
 * (CollectionObject/FieldOccurrence), so that column is always there and the
 * name stays clean (ts, 2026-12-08). The extra column belongs to copies of
 * table rows: a selection within one cell gets none, and one that touches no
 * `data-copy-text`/`data-copy-ignore` element there -- a few words of a Raw
 * data label, say -- is left to the browser.
 */
/** The table cell (td/th) a selection boundary lies in, or null. */
function cellOf(node) {
  const element = node?.nodeType === 1 ? node : node?.parentElement
  return element?.closest?.('td, th') || null
}

export function copyTableSelection(event, root) {
  if (event.defaultPrevented || !root) return
  const selection = root.ownerDocument.getSelection()
  if (!event.clipboardData || selection?.rangeCount !== 1 || selection.isCollapsed) return
  const table = root.querySelector('table')
  const range = selection.getRangeAt(0)
  if (!table?.contains(range.startContainer) || !table.contains(range.endContainer)) return
  const startCell = cellOf(range.startContainer)
  const oneCell = !!startCell && startCell === cellOf(range.endContainer)
  const markers = oneCell ? '[data-copy-text], [data-copy-ignore]' : '[data-copy-text], [data-copy-ignore], [data-copy-extra]'
  if (![...table.querySelectorAll(markers)].some(node => range.intersectsNode(node))) return

  const cells = [...table.rows].map(row => [...row.cells]
    .filter(cell => range.intersectsNode(cell))
    .flatMap(cell => {
      const extra = cell.hasAttribute('data-copy-extra') ? cell : cell.querySelector('[data-copy-extra]')
      const copy = cell.cloneNode(true)
      copy.querySelectorAll('[data-copy-text]').forEach(node => {
        node.replaceWith(node.getAttribute('data-copy-text'))
      })
      copy.querySelectorAll('[data-copy-ignore]').forEach(node => node.remove())
      const text = cellText(copy.textContent)
      return extra && !oneCell ? [text, cellText(extra.getAttribute('data-copy-extra'))] : [text]
    })).filter(row => row.length)
  const { text, html } = tableClipboardData(cells)
  event.clipboardData.setData('text/plain', text)
  event.clipboardData.setData('text/html', html)
  event.preventDefault()
}
