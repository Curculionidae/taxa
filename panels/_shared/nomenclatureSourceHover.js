import { computed, onBeforeUnmount, onMounted, shallowRef, watch } from 'vue'
import { useOtuStore } from '@/modules/otus/store/store'
import { stripHTML } from '@/modules/otus/utils'

/**
 * Hover link between the package's nomenclature panel and its nomenclature
 * references panel, used by OverlayPanelNomenclature and
 * OverlayPanelNomenclatureReferences (both render the package panel unchanged).
 *
 * In the panel under the mouse only the hovered row is highlighted; in the
 * other panel every row with the same source is (a reference cited by several
 * catalog entries lights all of them up).
 *
 * Both package panels read the same catalog from the OTU store: each timeline
 * item carries `source_id`, each source `id` + `cached`. Their rows are
 * `<li><span title="stripHTML(label or cached)">`, so a row is matched to its
 * source by that title. Shown to everyone, not only in curator mode.
 */

// { ids: Set of source ids, kind: panel under the mouse, li: the hovered row }
const hovered = shallowRef(null)
const HIGHLIGHT = ['bg-base-muted']
const ROW_SPAN = ':scope > span[title]'

function rowSpan(li) {
  return li?.querySelector(ROW_SPAN) ?? null
}

/** @param kind 'citations' (nomenclature panel) or 'sources' (references panel) */
export function useNomenclatureSourceHover(rootRef, kind) {
  const store = useOtuStore()

  // row title -> Set of source ids. A Set, not one id: two sources can share
  // their citation text (a duplicate record), and so can two catalog entries
  // ("Smith, 1900: 12" from two different 1900 papers).
  const index = computed(() => {
    const map = new Map()
    const add = (title, id) => {
      if (id == null) return
      if (!map.has(title)) map.set(title, new Set())
      map.get(title).add(id)
    }

    if (kind === 'citations') {
      for (const item of store.catalog?.timeline || []) add(stripHTML(item.label), item.source_id)
    } else {
      for (const source of store.catalog?.sources || []) add(stripHTML(source.cached), source.id)
    }

    return map
  })

  function sourceIdsOf(li) {
    const span = rowSpan(li)
    return (span && index.value.get(span.title)) || null
  }

  function shares(a, b) {
    for (const id of a) if (b.has(id)) return true
    return false
  }

  function onOver(event) {
    const li = event.target.closest?.('li')
    if (!li || !rootRef.value?.contains(li) || hovered.value?.li === li) return
    const ids = sourceIdsOf(li)
    hovered.value = ids ? { ids, kind, li } : null
  }

  function onOut(event) {
    const li = event.target.closest?.('li')
    if (li && !li.contains(event.relatedTarget)) hovered.value = null
  }

  function paint(state) {
    const root = rootRef.value
    if (!root) return

    const own = state?.kind === kind

    root.querySelectorAll('li').forEach((li) => {
      if (!rowSpan(li)) return
      const ids = !own && state ? sourceIdsOf(li) : null
      const on = own ? li === state.li : Boolean(ids && shares(ids, state.ids))
      HIGHLIGHT.forEach((cls) => li.classList.toggle(cls, on))
    })
  }

  onMounted(() => {
    rootRef.value?.addEventListener('mouseover', onOver)
    rootRef.value?.addEventListener('mouseout', onOut)
  })

  onBeforeUnmount(() => {
    rootRef.value?.removeEventListener('mouseover', onOver)
    rootRef.value?.removeEventListener('mouseout', onOut)
    hovered.value = null
  })

  watch(hovered, paint)
}
