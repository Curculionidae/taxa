// Area filter of a key: which of its taxa are in the selected country checklists.
//
// The answer comes from the checklist cache (public/checklists/, built by
// modules/checklists): index.json for the list of areas, one countries/<key>.json per
// selected area. Nothing is fetched until the picker is opened or an area is selected.
// Matching itself is in lib/checklistMatch.js.
//
// Instantiated once in KeyView, provided as `keyGeo`.

import { ref, shallowRef, computed, watch } from 'vue'
import { makeAPIRequest } from '@/utils/request'
import { expandChecklist } from '../../checklists/data/compact.js'
import { checklistKeys, checklistsOf } from '../lib/checklistMatch.js'
import { effectiveTaxonNameId } from '../lib/validTaxonName.js'
import { getByIds } from '../lib/getByIds.js'

const BASE = (typeof __APP_ENV__ !== 'undefined' && __APP_ENV__.base_url) || '/'

// path -> promise, kept for the visit (the filter carries over from key to key).
// A failed request is dropped, so the next selection tries again.
const requests = new Map()
function fetchOnce(path, read) {
  if (!requests.has(path)) {
    const request = fetch(`${BASE}checklists/${path}`)
      .then((r) => {
        if (!r.ok) throw new Error(`${r.status} ${path}`)
        return r.json()
      })
      .then(read)
    request.catch(() => requests.delete(path))
    requests.set(path, request)
  }
  return requests.get(path)
}

// terminalListRef: the key's terminal OTUs [{ id }]; selectedRef: Set of checklist keys.
export function useKeyGeography(terminalListRef, selectedRef) {
  const checklists = shallowRef([]) // [{ key, label, iso2 }]
  const updated = ref('') // date of the checklist build
  const lists = shallowRef(new Map()) // checklist key -> Set (checklistKeys)
  const terminals = shallowRef(null) // [{ otuId, rank, name }] of the current key
  const loading = ref(false)
  const indexFailed = ref(false)
  const failedLists = ref([]) // keys of selected checklists that didn't load
  const terminalsFailed = ref(false)
  const error = computed(() => {
    if (indexFailed.value) return 'The checklists could not be loaded.'
    if (failedLists.value.length) {
      const names = failedLists.value.map(
        (key) => checklists.value.find((c) => c.key === key)?.label || key
      )
      return `Could not load the checklist of ${names.join(', ')}.`
    }
    return terminalsFailed.value ? "The key's taxa could not be looked up." : ''
  })
  const attempt = ref(0) // raised to load the selected checklists again after a failure
  let seq = 0

  // The list of areas. A failure ends up in `error`.
  async function loadIndex() {
    indexFailed.value = false
    try {
      const index = await fetchOnce('index.json', (d) => d)
      updated.value = index.updated || ''
      checklists.value = index.countries.map((c) => ({ key: c.key, label: c.name, iso2: c.iso2 }))
    } catch {
      indexFailed.value = true
    }
  }

  // The picker was opened: loads the areas, and tries again whatever failed before.
  function open() {
    if (failedLists.value.length || terminalsFailed.value) attempt.value++
    return loadIndex()
  }

  // The key's terminal OTUs with rank and valid name (a terminal may be a synonym).
  async function resolveTerminals(otuIds) {
    const get = makeAPIRequest.get
    const otus = await getByIds(get, '/otus', 'otu_id[]', otuIds)
    const names = new Map()
    const addNames = async (ids) => {
      const rows = await getByIds(get, '/taxon_names', 'taxon_name_id[]', ids)
      for (const t of rows) names.set(t.id, t)
    }
    await addNames(otus.map((o) => o.taxon_name_id))
    await addNames([...names.values()].map(effectiveTaxonNameId).filter((id) => !names.has(id)))
    return otus.map((o) => {
      const own = names.get(o.taxon_name_id)
      const valid = names.get(effectiveTaxonNameId(own)) || own
      return { otuId: o.id, rank: valid?.rank, name: valid?.cached }
    })
  }

  watch(
    terminalListRef,
    () => { terminals.value = null },
    { flush: 'sync' }
  )

  watch(
    [selectedRef, terminalListRef, attempt],
    async () => {
      const mySeq = ++seq
      const selected = [...selectedRef.value]
      const otuIds = (terminalListRef.value || []).map((t) => t.id)
      failedLists.value = []
      terminalsFailed.value = false
      loading.value = false
      if (!selected.length || !otuIds.length) return
      loading.value = true
      // settled one by one: what loaded is used, whatever else failed
      const [resolved, ...loaded] = await Promise.allSettled([
        terminals.value || resolveTerminals(otuIds),
        ...selected.map((key) =>
          fetchOnce(`countries/${key}.json`, (file) => checklistKeys(expandChecklist(file)))
        )
      ])
      if (mySeq !== seq) return
      const ok = (_, i) => loaded[i].status === 'fulfilled'
      lists.value = new Map(selected.map((key, i) => [key, loaded[i].value]).filter(ok))
      failedLists.value = selected.filter((key, i) => !ok(key, i))
      terminalsFailed.value = resolved.status === 'rejected'
      if (!terminalsFailed.value) terminals.value = resolved.value
      loading.value = false
    },
    { immediate: true }
  )

  // Every selected checklist is loaded: only then can taxa be counted for the area.
  const ready = computed(() =>
    selectedRef.value.size > 0 && [...selectedRef.value].every((key) => lists.value.has(key))
  )

  // [{ id, otuId, rank, name }] -> Map<id, Set<checklist key>>; a taxon whose status
  // can't be told is left out.
  function match(taxa) {
    const out = new Map()
    for (const t of taxa) {
      const set = checklistsOf(t, lists.value, selectedRef.value)
      if (set) out.set(t.id, set)
    }
    return out
  }

  const territoriesByOtu = computed(() =>
    match((terminals.value || []).map((t) => ({ ...t, id: t.otuId })))
  )

  return { checklists, updated, loading, error, ready, territoriesByOtu, open, loadIndex, match }
}
