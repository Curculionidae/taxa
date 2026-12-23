<template>
  <div class="tp-keys mx-auto w-full max-w-5xl py-4">
    <VSpinner v-if="loading" />
    <div v-else-if="error" class="text-danger">Could not load key {{ route.params.id }}.</div>
    <div v-else class="rounded-lg border border-base-muted bg-base-foreground p-4 sm:p-6">
      <div class="flex items-start justify-between gap-4">
        <KeyHeader
          class="flex-1"
          :meta="meta"
          :root-lead-id="route.params.id"
          :completeness="completeness"
          :completeness-loading="completenessLoading"
          :references="references"
          :primary-citation="primaryCitation"
          :geo-groupings="geoCategories"
          :geo-territories="geoTerritories"
          :geo-loading="geoLoading"
          v-model:geo-selection="geoSelection"
          @geo-open="geo.ensureLoaded()"
        />
        <FormatToggle v-model="format" class="mt-1 shrink-0 key-print-hide" />
      </div>

      <!-- figures of the key itself (attached to its root lead); in Guided view only at
           the start, so they don't push every later couplet down the page -->
      <div v-if="showKeyFigures" class="mb-6 sm:max-w-[480px]">
        <LeadFigures :key="route.params.id" :figures="keyFigures" />
      </div>

      <GuidedView
        v-if="format === 'guided'"
        :key-id="route.params.id"
        :couplet="route.params.couplet ?? null"
        :nodes="nodes"
        :citations="citations"
        @open-citation="activeCitation = $event"
      />
      <FullKeyView
        v-else
        :key-id="route.params.id"
        :couplet="route.params.couplet ?? null"
        :couplets="couplets"
        :nodes="nodes"
        :citations="citations"
        @open-citation="activeCitation = $event"
      />

      <CoupletCitation
        v-if="activeCitation"
        :citation="activeCitation"
        @close="activeCitation = null"
      />
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, provide } from 'vue'
import { useRoute } from 'vue-router'
import { makeAPIRequest } from '@/utils/request'
import TaxonWorks from '@/modules/otus/services/TaxonWorks'
import { buildNodes, rootId, coupletByNumber, orderedCouplets, terminalOtus, lowestCommonAncestor, descendantOtus } from './lib/tree.js'
import { useKeyImages } from './composables/useKeyImages.js'
import { useKeyTaxonNames } from './composables/useKeyTaxonNames.js'
import { useKeyGeography } from './composables/useKeyGeography.js'
import KeyHeader from './components/KeyHeader.vue'
import FullKeyView from './components/FullKeyView.vue'
import GuidedView from './components/GuidedView.vue'
import LeadFigures from './components/LeadFigures.vue'
import FormatToggle from './components/FormatToggle.vue'
import CoupletCitation from './components/CoupletCitation.vue'
import { readFormat, writeFormat } from './lib/format.js'
import { buildCompletenessReport, finestRank } from './lib/completeness.js'
import { getByIds } from './lib/getByIds.js'
import { effectiveTaxonNameId } from './lib/validTaxonName.js'
import { citationFullText, primarySource, looksLikeSimpleKey } from './lib/simpleKey.js'
import { territoryLabel } from './lib/geoNormalize.js'
import { effectiveKeys, readGeoPrefs, writeGeoPrefs } from './lib/geoPrefs.js'
import { GEOGRAPHY_PRESETS as geoCategories } from './lib/geoData.js'
import { stripHtml, shortCitation } from '../../panels/_shared/citationText.js'

const route = useRoute()

// { [terminalOtuId]: { validName } } for key terminals that key out a junior synonym.
// Built in loadCompleteness, consumed by TaxonLink via inject (Task 13 / A6).
const synonymyByOtuId = ref({})
provide('keySynonymy', computed(() => synonymyByOtuId.value))

const format = ref('guided')
// ?format= comes from the router query (in hash mode the URL search string is empty, so it
// must not be read off the location object); the localStorage default applies post-mount (F2).
onMounted(() => { format.value = readFormat(route.query.format) })
watch(format, (v) => writeFormat(v))

// Monotonic request generation. Every shared-ref write in load / loadCitations /
// loadCompleteness is guarded by `myGen === loadGen`, so a slow load(A) can't clobber
// refs after the user navigated to key B (F6).
let loadGen = 0

const loading = ref(true)
const error = ref(false)
const rawMeta = ref({})
const listMeta = ref({})
const nodes = ref({})
// Shape check from /leads/key/:id, used when the /leads row (is_virtual) is missing.
const shapeIsSimple = ref(false)

const couplets = computed(() => orderedCouplets(nodes.value))
const terminalOtuList = computed(() => terminalOtus(nodes.value))

// Figures attached to the key as a whole: TaxonWorks delivers them on the root lead.
const keyFigures = computed(() => nodes.value[rootId(nodes.value)]?.figures || [])
const showKeyFigures = computed(() => {
  if (!keyFigures.value.length) return false
  if (format.value !== 'guided') return true
  // same fallback as GuidedView: no or unknown couplet number -> the root couplet
  const current = coupletByNumber(route.params.couplet, nodes.value)
  return !current || current.id === rootId(nodes.value)
})

// Per-lead taxon-image loader (OTU inventory → iNaturalist fallback), consumed by
// LeadFigures via inject. KeyView is reused across /key/:id navigations, so its
// caches are cleared explicitly in load() (keyImages.reset()).
const keyImages = useKeyImages(terminalOtuList)
provide('keyImages', keyImages)

// Scientific-name rendering for lead-target pills: name italic, author + year roman
// (matches the vanilla OTU page's cached_html / cached_author_year split).
const keyTaxonNames = useKeyTaxonNames(terminalOtuList)
provide('keyTaxonNames', keyTaxonNames)

// Geography filter (design spec 2026-09-07, lazy per country). The picker
// shows the full static country list (geoTerritories, now [{ key, label }]);
// nothing is fetched until a selection is restored or the picker is opened.
const geo = useKeyGeography(terminalOtuList)
const geoTerritories = geo.allTerritories
const geoSelection = ref({ groupings: [], territories: [] })
onMounted(() => {
  geoSelection.value = readGeoPrefs()
  // M14: drop persisted territory entries that are not an ISO alpha-2 code
  // (stale slugs from the pre-lazy model, e.g. `west-siberia`, `russia-european`,
  // which are no longer selectable). Groupings are left untouched.
  geoSelection.value.territories = (geoSelection.value.territories || []).filter(
    (k) => /^[A-Z]{2}$/.test(k)
  )
  // A restored non-empty selection needs the distribution data straight away;
  // a fresh visit fetches nothing until the picker is opened.
  if (geoEffective.value.size) {
    geo.ensureLoaded()
    geo.syncSelection(geoEffective.value)
  }
})
watch(geoSelection, (v) => writeGeoPrefs(v), { deep: true })
const geoEffective = computed(() => effectiveKeys(geoSelection.value, geoCategories))
const geoSelectionLabel = computed(() => {
  const s = geoSelection.value
  if (s.groupings.length === 1 && !s.territories.length) {
    return geoCategories.find((g) => g.id === s.groupings[0])?.label || 'the selected area'
  }
  const labels = [
    ...s.groupings.map((id) => geoCategories.find((g) => g.id === id)?.label).filter(Boolean),
    ...s.territories.map(
      (k) => geoTerritories.value.find((t) => t.key === k)?.label || territoryLabel(k)
    )
  ]
  return labels.length ? labels.join(', ') : 'the selected area'
})
// Terminal OTU ids reachable from each lead node, for the path roll-up dimming.
// Only built while a filter is active (it is O(nodes x subtree) per key load).
const reachableTerminalsByNode = computed(() => {
  const map = new Map()
  if (!geoEffective.value.size) return map
  const n = nodes.value || {}
  for (const id of Object.keys(n)) {
    map.set(
      Number(id),
      new Set(descendantOtus(Number(id), n).map((o) => o.id))
    )
  }
  return map
})
provide('keyGeo', {
  territoriesByOtu: geo.territoriesByOtu,
  hasDataByOtu: geo.hasDataByOtu,
  effective: geoEffective,
  selectionLabel: geoSelectionLabel,
  reachableTerminalsByNode
})

// Fire the terminal presence-probe batch whenever the effective country
// selection changes (the picker opening only resolves ranks via @geo-open).
watch(geoEffective, (eff) => { if (eff.size) geo.syncSelection(eff) }, { deep: true })
// C1: a fresh key tree populating changes the terminal set but not geoEffective,
// so the watch above will not fire. Re-run the presence batch for the active
// selection when the terminals change.
watch(terminalOtuList, () => {
  if (geoEffective.value.size) geo.syncSelection(geoEffective.value)
})

const citations = ref({})
const activeCitation = ref(null)
// Base inputs for buildCompletenessReport, assembled once per load.
const completenessInput = ref(null)
// True while the (slow) completeness pipeline runs, so the header chip can say
// "loading" rather than nothing.
const completenessLoading = ref(false)
// True from a filter becoming active until the per-country probe batch for the
// completeness pill's expected taxa has resolved.
const geoCompletenessLoading = ref(false)
const geoLoading = computed(() => geo.loading.value || geoCompletenessLoading.value)

// The report without the geographic pass — the source of the target-rank taxa
// the geographic pass needs distributions for.
const baseReport = computed(() =>
  completenessInput.value
    ? buildCompletenessReport(completenessInput.value)
    : null
)
const targetTaxa = computed(() => {
  const r = baseReport.value
  if (!r) return []
  return [...r.groups.flatMap((g) => g.members), ...r.ungrouped].map((m) => ({
    id: m.taxon.id,
    otuId: m.taxon.otuId,
    rank: m.taxon.rank,
    name: m.taxon.name
  }))
})

// { tnId -> Set<countryKey> } and the has-data Set, for the geographic
// completeness pass. Rebuilt whenever the selection or the base report changes.
const geoExpected = ref({ territoriesByTaxonId: new Map(), hasDataByTaxonId: new Set() })
let geoExpectedGen = -1

watch(
  // geo.loading is a dep so the pill re-probes once the composable settles after
  // a terminal re-resolve bumped its gen mid-await (F5): probeTaxa then returned
  // a partial result flagged { stale: true }, which the guard below discards.
  () => [
    geoEffective.value,
    targetTaxa.value,
    completenessLoading.value,
    geo.loading.value
  ],
  async () => {
    const eff = geoEffective.value
    if (!eff.size || !targetTaxa.value.length) {
      geoCompletenessLoading.value = false
      geoExpected.value = { territoriesByTaxonId: new Map(), hasDataByTaxonId: new Set() }
      return
    }
    // The report is published before its OTU ids are known; the probes need them.
    if (completenessLoading.value) {
      geoCompletenessLoading.value = true
      return
    }
    // geoExpectedGen: a newer watch run supersedes this one. loadGen (captured
    // separately): a key navigation happened during the await. res.stale: the
    // composable's own gen bumped mid-probe (terminal re-resolve), so the
    // result is partial. Any of the three -> discard without committing.
    const myGen = ++geoExpectedGen
    const myLoadGen = loadGen
    geoCompletenessLoading.value = true
    const taxa = targetTaxa.value.map((t) => ({
      tnId: t.id,
      otuId: t.otuId,
      rank: t.rank,
      name: t.name
    }))
    const res = await geo.probeTaxa(taxa, eff)
    if (myGen !== geoExpectedGen || myLoadGen !== loadGen || res.stale) return
    geoExpected.value = res
    geoCompletenessLoading.value = false
  },
  { immediate: true, deep: true }
)

const completeness = computed(() => {
  const input = completenessInput.value
  if (!input) return null
  const eff = geoEffective.value
  const geoScope = eff.size
    ? {
        effectiveKeys: eff,
        territoriesByTaxonId: geoExpected.value.territoriesByTaxonId,
        hasDataByTaxonId: geoExpected.value.hasDataByTaxonId,
        label: geoSelectionLabel.value
      }
    : null
  return buildCompletenessReport({ ...input, geoScope })
})
// Scope taxon for the header — resolved by loadScope() independently of the (slower)
// completeness pipeline. `scopeTaxonName.html` is the taxon's `full_name_tag` (the same
// field TaxonPages renders its page title from: name parts italic, author roman);
// until it arrives the header shows the plain `metadata.taxonomic_scope` string.
const resolvedScopeOtuId = ref(null)
const scopeTaxonName = ref(null)

// Simple key (TaxonWorks is_virtual): a root lead with a flat list of OTUs and no
// couplets, standing for a published key that is not in TaxonWorks itself. The
// /leads row carries the flag; if that request failed, the key's shape decides.
const isSimpleKey = computed(() =>
  typeof listMeta.value.is_virtual === 'boolean'
    ? listMeta.value.is_virtual
    : shapeIsSimple.value
)

const meta = computed(() => ({
  isSimpleKey: isSimpleKey.value,
  title: rawMeta.value.title || listMeta.value.text || '',
  taxonomicScope: rawMeta.value.taxonomic_scope || null,
  taxonomicScopeHtml: scopeTaxonName.value?.html || null,
  originCitation: rawMeta.value.origin_citation || null,
  attribution: rawMeta.value.attribution || null,
  description: listMeta.value.description || null,
  otuId: listMeta.value.otu_id || resolvedScopeOtuId.value || null,
  // key_updated_at / *_in_words is only in the public GET /leads row, never in
  // GET /leads/key/:id — so this chip renders for public keys only (A13 Step 3).
  updatedInWords: listMeta.value.key_updated_at_in_words || null,
  // couplets + taxa always come from the loaded key tree; the /leads row is only
  // a fallback for the brief moment before nodes populate (A13 Step 1). /leads
  // otus_count also counts the root's scope OTU (otu_id) when the key has one, so
  // drop that to match terminalOtuList (which is already scope-free).
  // a simple key has no couplets (its one root "couplet" is just the taxon list)
  coupletsCount: isSimpleKey.value
    ? null
    : couplets.value.length || listMeta.value.couplets_count || null,
  otusCount:
    terminalOtuList.value.length ||
    (listMeta.value.otus_count
      ? listMeta.value.otus_count - (listMeta.value.otu_id && !isSimpleKey.value ? 1 : 0)
      : null)
}))

// Primary source = the citation the curator flagged `is_original` in TaxonWorks
// (exposed as metadata.origin_citation). No fallback: a key that only cites
// sources for individual couplets but is otherwise original TaxonWorks-team work
// legitimately has NO primary source — those per-couplet citations still show
// under "References cited".
// Exception: a simple key (is_virtual: a root plus a flat OTU list) only stands for
// a published key, and TaxonWorks keeps that source as a plain citation on the root
// lead (key 35019), so its root citation is the primary source.
const primaryCitation = computed(() =>
  primarySource({
    originCitation: meta.value.originCitation,
    isSimpleKey: isSimpleKey.value,
    rootCitations: (citations.value?.[String(route.params.id)] || []).map((c) => c.full)
  })
)

const references = computed(() => {
  const byFull = new Map()
  for (const list of Object.values(citations.value || {})) {
    for (const c of list) {
      if (c.full && !byFull.has(c.full)) byFull.set(c.full, { full: c.full, short: c.short, isPrimary: false })
    }
  }
  const primary = primaryCitation.value
  if (primary) {
    const existing = byFull.get(primary)
    if (existing) existing.isPrimary = true
    else byFull.set(primary, { full: primary, short: 'primary source', isPrimary: true })
  }
  return [...byFull.values()].sort((a, b) => String(a.short).localeCompare(String(b.short)))
})

async function load(id) {
  const myGen = ++loadGen
  loading.value = true
  error.value = false
  listMeta.value = {}
  rawMeta.value = {}
  shapeIsSimple.value = false
  resolvedScopeOtuId.value = null
  scopeTaxonName.value = null
  keyImages.reset()
  keyTaxonNames.reset()
  geo.reset()
  completenessInput.value = null
  completenessLoading.value = true
  geoExpected.value = { territoriesByTaxonId: new Map(), hasDataByTaxonId: new Set() }
  geoCompletenessLoading.value = false
  geoExpectedGen = -1
  try {
    const keyReq = makeAPIRequest.get(`/leads/key/${id}`)
    // is_virtual=all: /leads leaves simple keys out by default
    const listReq = makeAPIRequest
      .get('/leads', { params: { is_virtual: 'all' } })
      .catch(() => ({ data: [] }))
    const { data } = await keyReq
    if (myGen !== loadGen) return
    rawMeta.value = data.metadata || {}
    nodes.value = buildNodes(data.data.entries || {}, data.data.leads || {})
    shapeIsSimple.value = looksLikeSimpleKey(data.data.leads)
    loadCitations(Object.keys(nodes.value), myGen)
    const { data: list } = await listReq
    if (myGen !== loadGen) return
    listMeta.value = (Array.isArray(list) ? list : []).find((r) => r.id === Number(id)) || {}
    loadScope(listMeta.value.otu_id, nodes.value, myGen)
    loadCompleteness(listMeta.value.otu_id, nodes.value, myGen)
  } catch {
    if (myGen === loadGen) error.value = true
  } finally {
    if (myGen === loadGen) loading.value = false
  }
}

async function loadCitations(leadIds, myGen) {
  if (!leadIds.length) return
  try {
    const data = await getByIds(makeAPIRequest.get, '/citations', 'citation_object_id[]', leadIds, {
      citation_object_type: 'Lead',
      'extend[]': 'source'
    })
    if (myGen !== loadGen) return
    const map = {}
    for (const c of data) {
      const key = String(c.citation_object_id)
      ;(map[key] ||= []).push({
        id: c.id,
        short: shortCitation(stripHtml(c.citation_source_body || '')) || c.source?.author_year || 'reference',
        full: citationFullText(c)
      })
    }
    citations.value = map
  } catch {
    if (myGen === loadGen) citations.value = {}
  }
}

// Terminal-OTU → taxon-name resolution + the key's scope taxon, shared by loadScope()
// (header, fast) and loadCompleteness() (slow pipeline). Both previously ran the
// terminal `/otus` batch and the up-to-15-request ancestor walk independently (F1).
// Memoised per load generation; a fresh load() (++loadGen) invalidates it.
// Returns { scopeTnId, validScopeTnId, scopeOtuId, otuIdToTnId }.
let scopeResolve = { gen: -1, promise: null }
function resolveScope(scopeOtuId, nodeMap, myGen) {
  if (scopeResolve.gen === myGen && scopeResolve.promise) return scopeResolve.promise
  const promise = (async () => {
    const otuIdToTnId = new Map()
    const terminals = terminalOtus(nodeMap)
    if (terminals.length) {
      const otuRows = await getByIds(makeAPIRequest.get, '/otus', 'otu_id[]', terminals.map((t) => t.id))
      for (const o of otuRows) {
        if (o.taxon_name_id != null) otuIdToTnId.set(o.id, o.taxon_name_id)
      }
    }
    const rawTnIds = [...new Set([...otuIdToTnId.values()])]

    let scopeTnId = null
    let resolvedOtuId = scopeOtuId || null
    if (scopeOtuId) {
      // public key: scope OTU is known, one lookup for its taxon-name id
      const { data: o } = await makeAPIRequest.get(`/otus/${scopeOtuId}`)
      scopeTnId = o?.taxon_name_id || null
    } else if (rawTnIds.length) {
      // otherwise: lowest common ancestor of the key's terminals (A13 Step 2)
      scopeTnId = await resolveScopeFromTerminals(rawTnIds)
      if (scopeTnId) {
        const { data: sOtu } = await makeAPIRequest.get(`/otus?taxon_name_id[]=${scopeTnId}&per=1`)
        resolvedOtuId = Array.isArray(sOtu) ? sOtu[0]?.id ?? null : null
      }
    }
    // The scope taxon may since have been sunk as a synonym (key 35046: Rhinonus, now
    // Stenancylus). A synonym has no descendants of its own, so completeness (taxonomic
    // and geographic) must run on the valid name. The header keeps the key's own name.
    let validScopeTnId = scopeTnId
    if (scopeTnId) {
      try {
        const { data: tn } = await makeAPIRequest.get(`/taxon_names/${scopeTnId}`)
        validScopeTnId = effectiveTaxonNameId(tn) ?? scopeTnId
      } catch {
        // keep the raw scope id
      }
    }
    return { scopeTnId, validScopeTnId, scopeOtuId: resolvedOtuId, otuIdToTnId }
  })()
  scopeResolve = { gen: myGen, promise }
  return promise
}

// Scope taxon for the header — its OTU id (route target) and `full_name_tag` (display).
// Standalone so it isn't blocked behind the completeness pipeline.
async function loadScope(scopeOtuId, nodeMap, myGen) {
  try {
    const { scopeTnId, scopeOtuId: otuId } = await resolveScope(scopeOtuId, nodeMap, myGen)
    if (!scopeTnId || myGen !== loadGen) return

    const { data: sum } = await TaxonWorks.summary(scopeTnId)
    if (myGen !== loadGen) return
    if (otuId != null) resolvedScopeOtuId.value = otuId
    if (sum?.full_name_tag) scopeTaxonName.value = { html: sum.full_name_tag }
  } catch {
    // leave nulls — the header keeps showing the plain metadata.taxonomic_scope string
  }
}

// Batch-walk parent_id upward from the terminal taxon-names, one level per request,
// and return the lowest common ancestor taxon-name id — the scope taxon of a key
// that has no public /leads row (so no scope otu_id). null if it can't be resolved.
async function resolveScopeFromTerminals(tnIds) {
  const parentOf = new Map()
  let frontier = [...new Set(tnIds)]
  for (let level = 0; level < 15 && frontier.length; level++) {
    const rows = await getByIds(makeAPIRequest.get, '/taxon_names', 'taxon_name_id[]', frontier)
    const next = []
    for (const r of rows) {
      if (parentOf.has(r.id)) continue
      parentOf.set(r.id, r.parent_id ?? null)
      if (r.parent_id != null && !parentOf.has(r.parent_id)) next.push(r.parent_id)
    }
    frontier = [...new Set(next)]
  }
  // one root -> leaf ancestor chain per terminal
  const chains = []
  for (const start of new Set(tnIds)) {
    const chain = []
    const seen = new Set()
    let cur = start
    while (cur != null && !seen.has(cur)) {
      seen.add(cur)
      chain.push(cur)
      cur = parentOf.has(cur) ? parentOf.get(cur) : null
    }
    chains.push(chain.reverse())
  }
  return lowestCommonAncestor(chains)
}

async function loadCompleteness(scopeOtuId, nodeMap, myGen) {
  try {
    if (myGen !== loadGen) return
    completenessInput.value = null
    synonymyByOtuId.value = {}

    // key terminals that point at an OTU, deduped by OTU id (first target_label wins)
    const terminals = terminalOtus(nodeMap).map((t) => ({ otuId: t.id, label: t.label }))
    if (!terminals.length) return

    // terminal OTU→taxon-name map + scope taxon-name id — resolved once per load
    // generation and shared with loadScope() (F1: the /otus batch and the ancestor
    // walk previously ran in both pipelines).
    // validScopeTnId: the scope redirected to its valid name if it is a synonym
    const { validScopeTnId: scopeTnId, otuIdToTnId } = await resolveScope(scopeOtuId, nodeMap, myGen)
    if (myGen !== loadGen) return
    const rawTnIds = [...new Set([...otuIdToTnId.values()])]
    if (!scopeTnId || !rawTnIds.length) return

    // resolve the terminal taxon-names (validity + valid target) BEFORE the descendants
    // fetch — their ranks drive a rank-scoped descendants query so a large tribe/family
    // scope (Lixini: 557 descendants) isn't silently truncated by a per-page cap (A16).
    const tnRows = await getByIds(makeAPIRequest.get, '/taxon_names', 'taxon_name_id[]', rawTnIds)
    const tnRowById = new Map(tnRows.map((t) => [t.id, t]))

    // Distinct terminal ranks as bare words (finestRank([raw]) normalises a single
    // rank). Every one gets its own rank-scoped descendants fetch below; the actual
    // target rank is chosen inside buildCompletenessReport (modalRank — the rank the
    // key mostly operates at). This is only a "any usable rank at all?" guard.
    const terminalRankWords = [...new Set(
      [...tnRowById.values()].map((t) => finestRank([t.rank])).filter(Boolean)
    )]
    if (!terminalRankWords.length) return

    // descendants of the scope taxon, one rank-scoped fetch per distinct terminal
    // rank, synonyms included (no validity filter — synonym folding still needs them)
    const mapRow = (d) => ({
      id: d.id,
      parentId: d.parent_id,
      rank: d.rank,
      name: d.cached || d.name,
      authorYear: d.cached_author_year,
      valid: d.cached_is_valid !== false,
      validId: d.cached_valid_taxon_name_id
    })
    // GET /taxon_names `rank` is a scalar, last-one-wins param — appending several ranks
    // keeps only the last one. Issue one rank-filtered request per distinct terminal rank
    // and merge, deduping by id (F1).
    const descRaw = (
      await Promise.all(
        terminalRankWords.map((r) => {
          const q = new URLSearchParams()
          q.append('taxon_name_id[]', scopeTnId)
          q.set('descendants', 'true')
          q.set('rank', r)
          q.set('per', '1000')
          return makeAPIRequest.get(`/taxon_names?${q.toString()}`).then((x) => x.data).catch(() => [])
        })
      )
    ).flat()
    const descendants = []
    const descById = new Map()
    for (const raw of Array.isArray(descRaw) ? descRaw : []) {
      if (raw == null || descById.has(raw.id)) continue
      const row = mapRow(raw)
      descendants.push(row)
      descById.set(row.id, row)
    }
    const descIds = new Set(descendants.map((d) => d.id))
    const authored = (d) => (d ? [d.name, d.authorYear].filter(Boolean).join(' ') : '')

    // the rank-scoped result omits the grouping-rank parents buildCompletenessReport
    // needs for its `groups`; fetch the distinct parents and merge them in (dedupe by id)
    const parentIds = [...new Set(descendants.map((d) => d.parentId).filter(Boolean))]
    if (parentIds.length) {
      const parentRows = await getByIds(makeAPIRequest.get, '/taxon_names', 'taxon_name_id[]', parentIds)
      for (const d of parentRows) {
        if (descById.has(d.id)) continue
        const row = mapRow(d)
        descendants.push(row)
        descById.set(row.id, row)
        descIds.add(row.id)
      }
    }

    // scope taxon-name rank
    let scopeRank = descById.get(scopeTnId)?.rank || null
    if (!scopeRank) {
      const { data: scopeTn } = await makeAPIRequest.get(`/taxon_names/${scopeTnId}`)
      scopeRank = scopeTn?.rank || null
    }

    const terminalTnIds = []
    const outOfScopeTerminals = []
    const synMap = {}
    for (const t of terminals) {
      const rawTnId = otuIdToTnId.get(t.otuId)
      if (rawTnId == null) continue
      const row = tnRowById.get(rawTnId)
      const validId = effectiveTaxonNameId(row) ?? rawTnId
      terminalTnIds.push(validId)
      if (!descIds.has(validId)) outOfScopeTerminals.push({ label: t.label, otuId: t.otuId })
      if (row && row.cached_is_valid === false) {
        synMap[t.otuId] = { validName: authored(descById.get(validId)) }
      }
    }
    if (myGen !== loadGen) return
    synonymyByOtuId.value = synMap

    const input = {
      scopeRank,
      descendants,
      terminalTnIds: [...new Set(terminalTnIds)],
      tnIdToOtuId: {},
      outOfScopeTerminals
    }
    // Show the result now: the OTU ids below only add links (and serve the geography pass).
    completenessInput.value = input

    // an OTU id per descendant taxon-name, for the report's new-tab links
    try {
      const descOtus = await getByIds(
        makeAPIRequest.get, '/otus', 'taxon_name_id[]', descendants.map((d) => d.id)
      )
      if (myGen !== loadGen) return
      const tnIdToOtuId = {}
      for (const o of descOtus) {
        if (o.taxon_name_id != null && !(o.taxon_name_id in tnIdToOtuId)) {
          tnIdToOtuId[o.taxon_name_id] = o.id
        }
      }
      completenessInput.value = { ...input, tnIdToOtuId }
    } catch {
      // the report stays, without links
    }
  } catch {
    if (myGen === loadGen) completenessInput.value = null
  } finally {
    if (myGen === loadGen) completenessLoading.value = false
  }
}

watch(() => route.params.id, (id) => id && load(id), { immediate: true })
</script>

<style>
/* Unscoped so `.key-print-hide` inside child components still matches; the two broad
   rules are namespaced under `.tp-keys` so they don't leak app-wide once a key opens (F5). */
@media print {
  .key-print-hide { display: none !important; }
  .tp-keys { max-width: none !important; }
  .tp-keys a { text-decoration: none !important; color: inherit !important; }
}
</style>
