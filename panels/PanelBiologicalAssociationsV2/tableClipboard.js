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
 * name stays clean (ts, 2026-12-08).
 */
export function copyTableSelection(event, root) {
  if (event.defaultPrevented || !root) return
  const selection = root.ownerDocument.getSelection()
  if (!event.clipboardData || selection?.rangeCount !== 1 || selection.isCollapsed) return
  const table = root.querySelector('table')
  const range = selection.getRangeAt(0)
  if (!table?.contains(range.startContainer) || !table.contains(range.endContainer)) return
  if (![...table.querySelectorAll('[data-copy-text], [data-copy-ignore], [data-copy-extra]')].some(node => range.intersectsNode(node))) return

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
      return extra ? [text, cellText(extra.getAttribute('data-copy-extra'))] : [text]
    })).filter(row => row.length)
  const { text, html } = tableClipboardData(cells)
  event.clipboardData.setData('text/plain', text)
  event.clipboardData.setData('text/html', html)
  event.preventDefault()
}
