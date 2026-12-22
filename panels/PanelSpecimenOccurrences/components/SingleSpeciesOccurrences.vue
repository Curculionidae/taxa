<template>
  <div class="flex flex-col gap-3">
    <ListRecords
      :list="listItems"
      :is-loading="isLoading"
      :max="MAX"
      :total-specimen-count="totalSpecimenCount"
      :countries="availableCountries"
      :collectors="availableCollectors"
      :month-counts="monthCounts"
      :year-counts="yearCounts"
      :identified-year-counts="identifiedYearCounts"
      :not-shown-collected-count="notShownCollectedCount"
      :not-shown-identified-count="notShownIdentifiedCount"
      :previous-identification-count="previousIdentificationOnlyIds.size"
      v-model:show-previous-identifications="showPreviousIdentifications"
      v-model:filter-countries="filterCountries"
      v-model:filter-collectors="filterCollectors"
      v-model:filter-type-only="filterTypeOnly"
      v-model:filter-media-only="filterMediaOnly"
      v-model:filter-month="filterMonth"
      v-model:filter-year="filterYear"
      v-model:filter-identified-year="filterIdentifiedYear"
      @select="setCurrentImages"
      @show-detail="showDetail"
    />

    <DwcTable ref="dwcTableRef" />

    <ImageLightbox
      v-if="isViewerVisible"
      :images="currentImages"
      :index="currentIndex"
      :next="currentImages.length - 1 > currentIndex"
      :previous="currentIndex > 0"
      @select-index="(index) => (currentIndex = index)"
      @next="() => currentIndex++"
      @previous="() => currentIndex--"
      @close="() => (isViewerVisible = false)"
    />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { makeAPIRequest } from '@/utils'
import ListRecords from './ListRecords.vue'
import DwcTable from '../../_shared/DwcTable.vue'
import ImageLightbox from '../../_shared/ImageLightbox.vue'
import { isSpecimenType, resolveSpecimenRef } from '../../_shared/specimenRef.js'
import { otuLinkFallback, resolveOtuLinks } from '../../_shared/otuLink.js'
import { escHtml } from '../../_shared/scientificName.js'
import { ADVENTIVE_CHIP_HTML, fetchAdventiveSpecimenKeys } from '../../_shared/adventive.js'
import { resolveInstitutionName, getCachedInstitutionName } from '../../_shared/grscicoll.js'
import { eventDatePhrase } from '../../_shared/eventDate.js'
import { shownIndividualCount } from '../../_shared/typeStatus.js'
import { fetchTypeSpecimens, fetchTypeSpecimenRecord } from '../../_shared/typeMaterialSpecimen.js'
import { mapPool } from '../../_shared/concurrencyPool.js'
import { groupRecords, groupCountLabel, PER_RECORD_EVENT_FIELDS } from '../lib/groupRecords'
import { findPreviousIdentificationOnly } from '../lib/previousIdentifications.js'

// A type specimen normally has no taxon determination (its type status is the
// identification), so /otus/:id/inventory/dwc.json, which goes through
// determinations, does not list it. Look up the type specimens of the name and
// of every synonym (see _shared/typeMaterialSpecimen.js) and fetch the DwC
// record of each one the inventory lacks. The row is shaped like an inventory
// row: the per-specimen DwC route omits the dwc_occurrence_object_* fields.
async function fetchMissingTypeSpecimens(typeSpecimens, existingRecords) {
  const known = new Set(
    existingRecords
      .filter((r) => r.dwc_occurrence_object_type === 'CollectionObject')
      .map((r) => r.dwc_occurrence_object_id)
  )
  const missing = (await typeSpecimens).filter(
    (s) => !known.has(s.collectionObjectId)
  )
  const found = []

  await mapPool(missing, 4, async ({ collectionObjectId }) => {
    try {
      // shared with the map, which draws the same specimens
      const data = await fetchTypeSpecimenRecord(collectionObjectId)
      if (!data?.typeStatus) return
      found.push({
        ...data,
        id: `CollectionObject:${collectionObjectId}`,
        dwc_occurrence_object_id: collectionObjectId,
        dwc_occurrence_object_type: 'CollectionObject'
      })
    } catch {}
  })

  return found.sort((x, y) => x.dwc_occurrence_object_id - y.dwc_occurrence_object_id)
}

const MAX = 10

const props = defineProps({
  otuId: {
    type: Number,
    required: true
  },

  // Restricts to records whose CURRENT determination (otu_id) is this
  // OTU itself — used only for a higher taxon's own "not identified to
  // species" row in SpeciesBars.vue. /otus/:id/inventory/dwc.json always
  // calls TaxonWorks' scoped_by_otu, which (despite its own "# include
  // self" comment) passes descendants: false to Queries::TaxonName::Filter
  // — and that library's own docs say false means "self AND descendants",
  // not "self only". So fetching a genus/subgenus OTU here returns the
  // WHOLE subtree, identical to every species's own fetch; filtering to
  // otu_id === props.otuId is the only way to recover just the records
  // actually determined to this rank from that same response.
  directOnly: {
    type: Boolean,
    default: false
  },

  // When set, skips the dwc.json fetch and uses this raw row array instead
  // — SpeciesBars.vue already fetches the same genus-wide data to build the
  // "…: all" and "…(not identified to species)" rows, so expanding either
  // of those shouldn't repeat the fetch the user just watched happen.
  // The type-specimen lookup and biological_associations are still fetched
  // fresh (they aren't already sitting in hand). The type lookup is several
  // requests per synonym and per type, see _shared/typeMaterialSpecimen.js.
  preloadedData: {
    type: Array,
    default: null
  },

  // The OTU's taxon name, when the parent already has it; spares the
  // previous-identification check one request (see loadDwc).
  taxonNameId: {
    type: Number,
    default: null
  }
})

const currentIndex = ref(0)
const currentImages = ref([])
const isViewerVisible = ref(false)
const isLoading = ref(false)
const dwcTableRef = ref(null)

const dwcRecords = ref([])
// Records listed only through an earlier determination of this taxon (see
// lib/previousIdentifications.js), hidden unless the switch is on. Never
// contains type material.
const previousIdentificationOnlyIds = ref(new Set())
const showPreviousIdentifications = ref(false)
const visibleRecords = computed(() =>
  showPreviousIdentifications.value || !previousIdentificationOnlyIds.value.size
    ? dwcRecords.value
    : dwcRecords.value.filter((r) => !previousIdentificationOnlyIds.value.has(r.id))
)
// Every biological association for this OTU, indexed by the specimen it
// touches — see buildBioAssociationsIndex() below. Fetched once per OTU
// load, not once per row, since a list row like this one needs to check
// dozens of records rather than the one DwcTable shows at a time.
const bioAssociationsIndex = ref(new Map())
// "<type>:<id>" of the records tagged "Adventive" (_shared/adventive.js)
const adventiveKeys = ref(new Set())
const BIO_CHIP_STYLE =
  'background: var(--pp-bio-chip); color: var(--pp-bio-chip-ink); box-shadow: inset 0 0 0 1px var(--pp-bio-chip-ring)'
const router = useRouter()

// Basic client-side filters — all data for this OTU is already fetched, so
// filtering/re-grouping is instant with no extra API calls.
const filterCountries = ref([])
const filterCollectors = ref([])
const filterTypeOnly = ref(false)
const filterMediaOnly = ref(false)
// Set by clicking a phenology/timeline bar — kept separate from the other
// filters below so each chart can keep showing its own counts (filtered by
// everything except itself) rather than collapsing to just the selected
// bar once one is picked. Month and year cross-filter each other: picking
// a year narrows the month chart and vice versa.
const filterMonth = ref(null)
const filterYear = ref(null)
// Set by clicking a Timeline "Identified" bar — an independent axis from
// filterMonth/filterYear (those are collecting-date concepts, this is an
// identification-date one), so it only narrows the final list, not the
// collecting-date charts.
const filterIdentifiedYear = ref(null)

const availableCountries = computed(() =>
  [...new Set(visibleRecords.value.map((r) => r.country).filter(Boolean))].sort()
)

const availableCollectors = computed(() =>
  [...new Set(visibleRecords.value.map((r) => r.recordedBy).filter(Boolean))].sort()
)

// Switching previous identifications off can remove the only records with a
// selected country or collector; drop such a selection rather than keep a
// filter that is no longer listed in its dropdown and empties the list.
watch(availableCountries, (available) => {
  const kept = filterCountries.value.filter((c) => available.includes(c))
  if (kept.length !== filterCountries.value.length) filterCountries.value = kept
})
watch(availableCollectors, (available) => {
  const kept = filterCollectors.value.filter((c) => available.includes(c))
  if (kept.length !== filterCollectors.value.length) filterCollectors.value = kept
})

function matchesBaseFilters(r) {
  if (filterCountries.value.length && !filterCountries.value.includes(r.country)) return false
  if (filterCollectors.value.length && !filterCollectors.value.includes(r.recordedBy)) return false
  if (filterTypeOnly.value && !r.typeStatus) return false
  if (filterMediaOnly.value && !(r.associatedMedia && r.associatedMedia.length)) return false
  return true
}

const baseFilteredRecords = computed(() => visibleRecords.value.filter(matchesBaseFilters))

const recordsBeforeMonthFilter = computed(() =>
  baseFilteredRecords.value.filter(
    (r) => filterYear.value == null || Number(r.year) === filterYear.value
  )
)

const recordsBeforeYearFilter = computed(() =>
  baseFilteredRecords.value.filter(
    (r) => filterMonth.value == null || Number(r.month) === filterMonth.value
  )
)

const filteredRecords = computed(() =>
  recordsBeforeMonthFilter.value
    .filter((r) => filterMonth.value == null || Number(r.month) === filterMonth.value)
    .filter((r) => filterIdentifiedYear.value == null || getIdentifiedYear(r) === filterIdentifiedYear.value)
)

// Collecting-date histogram (1 count per month, 1-12), filtered by
// everything except the month click itself — dwc.json already returns
// `month` per record, no separate fetch needed.
const monthCounts = computed(() => {
  const counts = Array(12).fill(0)
  recordsBeforeMonthFilter.value.forEach((r) => {
    const month = Number(r.month)
    if (month >= 1 && month <= 12) counts[month - 1]++
  })
  return counts
})

// Specimens-collected-per-year — sparse data, only years that actually have
// a record, sorted ascending. ListRecords.vue's timeline chart fills in the
// zero-count years between min and max itself (so bar position reflects
// real elapsed time); this computed only needs to report what's there.
const yearCounts = computed(() => {
  const counts = new Map()
  recordsBeforeYearFilter.value.forEach((r) => {
    const year = Number(r.year)
    if (year) counts.set(year, (counts.get(year) || 0) + 1)
  })
  return [...counts.entries()]
    .sort(([a], [b]) => a - b)
    .map(([year, count]) => ({ year, count }))
})

// dateIdentified is DWC-flexible (yyyy, yyyy-mm, or yyyy-mm-dd) — only the
// leading year is needed here.
function getIdentifiedYear({ dateIdentified }) {
  return dateIdentified ? Number(String(dateIdentified).match(/^\d{4}/)?.[0]) : null
}

// Specimens-identified-per-year, same shape/sparsity as yearCounts. Kept
// off baseFilteredRecords (not cross-filtered against filterMonth/filterYear
// like the collected-date series) since those two filters are collecting-
// date concepts — narrowing the identification-date series by a collecting
// month/year selection would answer a different question than the chart is
// asking.
const identifiedYearCounts = computed(() => {
  const counts = new Map()
  baseFilteredRecords.value.forEach((r) => {
    const year = getIdentifiedYear(r)
    if (year) counts.set(year, (counts.get(year) || 0) + 1)
  })
  return [...counts.entries()]
    .sort(([a], [b]) => a - b)
    .map(([year, count]) => ({ year, count }))
})

// Counts for the timeline chart's "Not shown: N without a ... date" footer
// note — same source populations as yearCounts/identifiedYearCounts above,
// just counting the records that don't carry a usable year rather than
// tallying by year.
const notShownCollectedCount = computed(
  () => recordsBeforeYearFilter.value.filter((r) => !Number(r.year)).length
)

const notShownIdentifiedCount = computed(
  () => baseFilteredRecords.value.filter((r) => !getIdentifiedYear(r)).length
)

// A SpeciesBars drill-down can switch otuId while a slower earlier load is
// still running; only the latest load may write its results.
let latestLoad = 0

function loadDwc() {
  const load = ++latestLoad
  isLoading.value = true
  // started now so it overlaps the inventory fetch (never rejects)
  const typeSpecimens = fetchTypeSpecimens(props.otuId)
  Promise.all([
    props.preloadedData
      ? Promise.resolve({ data: props.preloadedData })
      : makeAPIRequest.get(`/otus/${props.otuId}/inventory/dwc.json`),
    // Associations, then name and link of each partner OTU from its record
    // (one batched request, see otuLink.js): "Carex sp." is shown under
    // that name and links to the page of Carex L. Chained here so it overlaps
    // the inventory fetch instead of holding up the list after it.
    fetchBioAssociationsForOtu(props.otuId).then(async (bioAssociations) => ({
      bioAssociations,
      otuLinks: await resolveOtuLinks(
        bioAssociations.flatMap((ba) => [ba.subject, ba.object])
          .filter((e) => e?.base_class === 'Otu')
      )
    }))
  ])
    .then(async ([{ data: rawData }, { bioAssociations, otuLinks }]) => {
      if (load !== latestLoad) return
      bioAssociationsIndex.value = buildBioAssociationsIndex(bioAssociations, otuLinks)

      // dwc_occurrence is polymorphic — the endpoint also returns
      // AssertedDistribution (citation-based distribution, not a physical
      // specimen) and potentially other object types. Allow-list rather
      // than deny-list a single type.
      //
      // Shallow-copy each record (not just .filter(), which keeps the same
      // object references) — the media-resolution step below mutates
      // item.associatedMedia in place, and when rawData came from
      // preloadedData that would otherwise corrupt SpeciesBars.vue's cached
      // copy: the second time "…: all"/"…(not identified to species)" gets
      // expanded, associatedMedia would already be the resolved image array
      // from last time instead of the original pipe-separated URL string,
      // getMediaImages()'s .split('|') would throw, and the whole record
      // list would silently come up empty.
      const data = rawData
        .filter(
          (d) =>
            d.dwc_occurrence_object_type === 'CollectionObject' ||
            d.dwc_occurrence_object_type === 'FieldOccurrence'
        )
        .map((d) => ({ ...d }))

      const missingTypeSpecimens = await fetchMissingTypeSpecimens(typeSpecimens, data)
      data.push(...missingTypeSpecimens)

      // See the directOnly prop doc — dwc.json for a genus/subgenus OTU
      // returns its entire descendant subtree, not just genus-rank-only
      // determinations, so that case needs this extra client-side filter.
      const scoped = props.directOnly ? data.filter((d) => d.otu_id === props.otuId) : data

      // Media and institution-name resolution touch disjoint fields with no
      // data dependency — start both before awaiting either so their network
      // round trips overlap.
      const mediaPromise = Promise.all(
        scoped.map(async (item) => {
          if (item.associatedMedia) {
            item.associatedMedia = await getMediaImages(item)
          }
        })
      )

      // Resolve institution names for unique codes (deduplicated by code)
      const seenCodes = new Set()
      const institutionPromise = Promise.all(
        scoped
          .filter((d) => d.institutionCode && !seenCodes.has(d.institutionCode) && seenCodes.add(d.institutionCode))
          .map((d) => resolveInstitutionName(d.institutionCode, d.institutionID))
      )

      // Makes requests only when some record has been redetermined away
      // from this OTU, and then overlaps the media/institution lookups.
      // Tags are not in the DwC rows: one /tags lookup per record type.
      const [previousIdOnly, adventive] = await Promise.all([
        findPreviousIdentificationOnly(props.otuId, scoped, props.taxonNameId),
        fetchAdventiveSpecimenKeys(
          scoped.map((d) => ({ type: d.dwc_occurrence_object_type, id: d.dwc_occurrence_object_id }))
        ),
        mediaPromise,
        institutionPromise
      ])
      if (load !== latestLoad) return
      previousIdentificationOnlyIds.value = previousIdOnly
      adventiveKeys.value = adventive

      dwcRecords.value = scoped.map((d) => ({
        ...d,
        headline: getHeadline(d),
        localityDetail: getLocalityDetail(d),
        coordinates: getCoordinates(d),
        summary: makeSummary(d)
      }))
    })
    .finally(() => {
      if (load === latestLoad) isLoading.value = false
    })
}

// One ordered list of every populated locality field (country/state first,
// down to the most specific verbatim text), computed once so the headline
// and detail line can split it without either duplicating or dropping a
// field. Earlier versions checked country/stateProvince for the headline
// and a *different*, non-overlapping field set for the detail line — a
// record with only e.g. `county` populated (no country) fell through both
// checks and showed a wrong "No locality data" headline despite having a
// real locality one field over.
function localityParts(data) {
  const parts = []
  const primary = [data.country, data.stateProvince].filter(Boolean).join(', ')
  if (primary) parts.push(primary)
  if (data.waterBody) parts.push(data.waterBody)
  const islands = [data.islandGroup, data.island].filter(Boolean).join(', ')
  if (islands) parts.push(islands)
  if (data.county) parts.push(data.county)
  if (data.municipality) parts.push(data.municipality)
  if (data.locality) parts.push(data.locality)
  // verbatimLocality duplicates the geocoded `locality` field often enough
  // to skip it when they match — same dedup DwcTable.vue's Location section
  // already does.
  if (data.verbatimLocality && data.verbatimLocality !== data.locality) {
    parts.push(data.verbatimLocality)
  }
  return parts
}

// The headline (bold, scanned first) is whichever locality piece is most
// general/available — country/state when present, otherwise whatever the
// first non-empty field in localityParts() turns out to be. Only genuinely
// empty records (nothing in any locality field) show "No locality data".
function getHeadline(data) {
  return localityParts(data)[0] || 'No locality data'
}

// Everything localityParts() found beyond whatever became the headline,
// shown right after it on the same line ("Brazil, Pará: Itaituba").
function getLocalityDetail(data) {
  return localityParts(data).slice(1).join(', ')
}

// The line under the locality: who collected it and when, "leg. N. Yunakov,
// 2024-05-02", or "collected 1973-10" ("observed 1973-10" for a field
// occurrence) when no collector is recorded; a month without year reads
// "collected in May" / "leg. N. Yunakov, in May" (eventDatePhrase). Records
// in a collapsed group are equal in every field read here and in the
// locality line (groupRecords.js keys on all DwC collecting-event fields), so
// computing both once per record and reusing the first record's for a group
// row (see toListItem) cannot misattribute a place or date. Any field added
// here must be listed in EVENT_FIELDS there, never PER_RECORD_EVENT_FIELDS.
function makeSummary(item) {
  const collector = getCollector(item)
  const date = eventDatePhrase(item)
  let event = ''
  if (collector) event = [collector, date].filter(Boolean).join(', ')
  else if (date) event = `${item.dwc_occurrence_object_type === 'FieldOccurrence' ? 'observed' : 'collected'} ${date}`
  return event
}

// ±250 m / ±2.5 km / ±10 km: meters below 1000, km to one decimal at or above.
function formatUncertainty(meters) {
  const m = Number(meters)
  if (!m) return ''
  return m < 1000 ? ` ±${Math.round(m)} m` : ` ±${Number((m / 1000).toFixed(1))} km`
}

// The georeferenced point (decimal degrees, not the verbatim label text) with
// its stated uncertainty, "14.8358°S, 56.4278°W ±10 m", shown in brackets
// after the locality. Decimals follow the
// uncertainty so a point good to 10 km is not printed to the meter: one
// decimal is about 11 km, each further one a tenth of that. Four decimals
// (about 11 m) when no uncertainty is recorded.
function getCoordinates({ decimalLatitude, decimalLongitude, coordinateUncertaintyInMeters }) {
  if (decimalLatitude == null || decimalLatitude === '' || decimalLongitude == null || decimalLongitude === '') return ''
  const lat = Number(decimalLatitude)
  const lon = Number(decimalLongitude)
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return ''
  const m = Number(coordinateUncertaintyInMeters)
  const decimals = m > 0 ? Math.min(5, Math.max(1, Math.ceil(Math.log10(111000 / m)))) : 4
  const part = (value, pos, neg) => `${Math.abs(value).toFixed(decimals)}°${value < 0 ? neg : pos}`
  return `${part(lat, 'N', 'S')}, ${part(lon, 'E', 'W')}${formatUncertainty(coordinateUncertaintyInMeters)}`
}

function getCatalogNumberHtml({ catalogNumber }) {
  return catalogNumber ? `<span class="font-mono text-secondary">${escHtml(catalogNumber)}</span>` : ''
}

// Only http(s) institutionIDs become links (a GRBio/GRSciColl URL in practice);
// anything else (a bare identifier, or a javascript: URL) renders as plain text.
function isHttpUrl(value) {
  return /^https?:\/\//i.test(String(value || '').trim())
}

// escHtml doesn't escape quotes, so an href attribute needs its own pass.
function escAttr(s) {
  return escHtml(s).replace(/"/g, '&quot;')
}

function getDepositoryData(data) {
  const { institutionCode, institutionID } = data
  if (!institutionCode) return
  const fullName = getCachedInstitutionName(institutionCode)
  const display = escHtml(fullName ? `${fullName} (${institutionCode})` : institutionCode)
  return isHttpUrl(institutionID)
    ? `<a href="${escAttr(institutionID.trim())}" target="_blank" rel="noopener">${display}</a>`
    : `<span>${display}</span>`
}

// "?" for a lot of syntypes, paratypes or paralectotypes entered as 1 (shownIndividualCount)
function getCountAndSex(record) {
  const { sex, dwc_occurrence_object_type } = record
  const count = shownIndividualCount(record)
  if (sex) return `${count} ${sex.toLowerCase()}`
  const noun = dwc_occurrence_object_type === 'FieldOccurrence' ? 'occurrence' : 'specimen'
  return `${count} ${noun}${count === '?' || count > 1 ? 's' : ''}`
}

// "leg." (Latin legit, "collected by") rather than "Col." — the actual
// international standard on specimen labels, unambiguous, and pairs with
// "det." (identity line above) the same way collecting/identifying already
// pair everywhere else in this data. "Col." risks reading as "Collection of".
function getCollector({ recordedBy }) {
  return recordedBy ? `leg. ${recordedBy}` : ''
}

function getDetHtml({ identifiedBy, dateIdentified }) {
  if (!identifiedBy) return ''
  const year = String(dateIdentified || '').match(/^\d{4}/)?.[0]
  return `<span class="opacity-60">det.</span> ${escHtml(identifiedBy)}${year ? ' ' + year : ''}`
}

// A small "?" badge for an uncertain determination (cf./aff./sp. — TaxonWorks'
// identificationQualifier, the same field DwcTable already surfaces). Mirrors
// CollectionDatabase's identification-doubt badge; unlike its other trailing
// icons (a closed padlock, a consent marker) this one has no TaxonWorks-side
// privacy/consent equivalent to port, so it's the only one that transfers.
function identificationQualifierHtml({ identificationQualifier }) {
  if (!identificationQualifier) return ''
  return `<span class="text-warning font-bold cursor-help" title="Identification qualifier: ${escHtml(identificationQualifier)}">?</span>`
}

function badgeHtml(text) {
  return text ? `<span class="inline-block text-[10px] font-medium bg-base-muted rounded px-1.5 py-0.5">${escHtml(text)}</span>` : ''
}

// Mirrors DwcTable.vue's fetchBioAssociations matching logic exactly (kept
// as a local duplicate rather than a _shared/ export — see specimenRef.js's
// header comment), but INDEXES every association for the OTU once instead
// of re-fetching+re-filtering per specimen — this list can have dozens of
// rows, not the one DwcTable shows at a time.
function bioPartyLabel(entity) {
  if (!entity) return { italic: '', plain: '' }
  if (entity.base_class === 'Otu') {
    return otuLinkFallback(entity).label
  }
  return { italic: '', plain: (entity.object_label || '').split('\n')[0] }
}

function anatomicalPartPrefix(entity) {
  if (!entity || entity.base_class !== 'AnatomicalPart') return null
  const label = entity.object_label || ''
  const idx = label.indexOf(': ')
  return idx > 0 ? label.slice(0, idx) : null
}

async function fetchBioAssociationsForOtu(otuIdVal) {
  try {
    const { data } = await makeAPIRequest.get('/biological_associations', {
      params: {
        'otu_query[otu_id][]': otuIdVal,
        extend: ['subject', 'object', 'biological_relationship'],
        per: 100
      }
    })
    return data
  } catch {
    return []
  }
}

// Builds a `${type}:${id}` → matches[] index from the raw associations list
// — every subject/object side that resolves to a physical specimen (direct,
// or via a wrapping AnatomicalPart) becomes a key, whether or not it turns
// out to belong to one of this OTU's own records; unused keys are harmless.
function buildBioAssociationsIndex(rawBaList, otuLinks = new Map()) {
  const index = new Map()
  const add = (ref, relationshipLabel, other) => {
    if (!ref) return
    const key = `${ref.type}:${ref.id}`
    if (!index.has(key)) index.set(key, [])
    const link = other?.base_class === 'Otu' ? otuLinks.get(String(other.id)) : null
    index.get(key).push({
      relationshipLabel,
      otherName: link?.label ?? bioPartyLabel(other),
      otherOtuId: other?.base_class === 'Otu' ? link?.otuId ?? other.id : null
    })
  }
  rawBaList.forEach((ba) => {
    const rel = ba.biological_relationship || {}
    const subjRef = resolveSpecimenRef(ba.subject)
    if (subjRef) {
      const prefix = anatomicalPartPrefix(ba.subject)
      const verb = rel.name || ''
      add(subjRef, prefix ? `${prefix} ${verb}` : verb, ba.object)
    }
    const objRef = resolveSpecimenRef(ba.object)
    if (objRef) {
      const prefix = anatomicalPartPrefix(ba.object)
      const verb = rel.inverted_name || rel.name || ''
      add(objRef, prefix ? `${prefix} ${verb}` : verb, ba.subject)
    }
  })
  return index
}

// The primary association a record participates in, inline on the identity
// line as a chip ("collected from Corylus avellana") — a second+ association collapses
// to a "+N" count rather than listing every one, same convention as
// DwcTable's hosts_html.
function bioAssociationHtml(record) {
  const key = `${record.dwc_occurrence_object_type}:${record.dwc_occurrence_object_id}`
  const matches = bioAssociationsIndex.value.get(key)
  if (!matches?.length) return ''
  const { relationshipLabel, otherName, otherOtuId } = matches[0]
  const plainNameHtml = otherName.italic
    ? `<em>${escHtml(otherName.italic)}</em>${otherName.plain ? ' ' + escHtml(otherName.plain) : ''}`
    : escHtml(otherName.plain)
  // A partner that is an OTU links to its page. ListRecords' row click
  // ignores clicks on a link, so this does not also open the detail modal.
  const nameHtml = otherOtuId
    ? `<a href="${escAttr(router.resolve({ name: 'otus-id', params: { id: otherOtuId } }).href)}" class="hover:underline" style="color: inherit">${plainNameHtml}</a>`
    : plainNameHtml
  const more = matches.length > 1 ? ` <span class="opacity-60">+${matches.length - 1}</span>` : ''
  // A chip in the green that biological associations carry elsewhere (the
  // package VBadge's "green"). Inline style on --pp- tokens because this row
  // is assembled as an HTML string; tokens in _shared/panel-tokens.css,
  // imported by ListRecords.vue, which renders this.
  return `<span class="inline-block rounded-full px-2 py-0.5" style="${BIO_CHIP_STYLE}">${escHtml(relationshipLabel)} ${nameHtml}${more}</span>`
}

// The purple "Adventive" chip when the record is tagged so in TaxonWorks.
function adventiveHtml(record) {
  const key = `${record.dwc_occurrence_object_type}:${record.dwc_occurrence_object_id}`
  return adventiveKeys.value.has(key) ? ADVENTIVE_CHIP_HTML : ''
}

// The identity line: WHICH physical object this is and how it was
// determined — catalog number, depository, count/sex, a minority
// scientificName, the determiner, and the primary biological association it
// participates in. A group row only gets the aggregate count badge; the
// rest are per-specimen facts a collapsed row shouldn't imply apply to every
// record in it (the "Individual records" disclosure is where that lives).
function makeIdentityHtml(group) {
  const first = group.records[0]
  const parts = []

  const note = nameNoteFor(first)
  if (note) parts.push(`<em class="text-secondary">${escHtml(note)}</em>`)

  if (!group.isGroup) {
    const cat = getCatalogNumberHtml(first)
    if (cat) parts.push(cat)
  }

  if (first.dwc_occurrence_object_type === 'CollectionObject') {
    const dep = getDepositoryData(first)
    if (dep) parts.push(dep)
  }

  const badgeText = group.isGroup ? groupCountLabel(group) : getCountAndSex(first)
  const badge = badgeHtml(badgeText)
  if (badge) parts.push(badge)

  // A group row gets the chip only when every record in it is tagged;
  // otherwise the tagged ones say so in "Individual records".
  if (group.records.every((r) => adventiveHtml(r))) parts.push(ADVENTIVE_CHIP_HTML)

  if (!group.isGroup) {
    const det = getDetHtml(first)
    if (det) parts.push(det)
    const bio = bioAssociationHtml(first)
    if (bio) parts.push(bio)
  } else {
    // An association every record in the group shares is a group fact;
    // differing ones are listed per record instead (recordDifferencesHtml).
    const bios = new Set(group.records.map(bioAssociationHtml))
    const [bio] = bios
    if (bios.size === 1 && bio) parts.push(bio)
  }

  return parts.join(' <span class="opacity-30">·</span> ')
}

const PER_RECORD_FIELD_LABELS = { habitat: 'habitat', samplingProtocol: 'sampling protocol' }
const DOT_HTML = ' <span class="opacity-30">·</span> '

// What sets one record of a collapsed group apart: the fields groupRecords.js
// allows to differ inside a group (habitat, samplingProtocol) and its
// biological associations, each shown only when it actually differs across
// the group. A value missing on some records reads "not recorded".
function recordDifferencesHtml(record, records) {
  const parts = []
  PER_RECORD_EVENT_FIELDS.forEach((field) => {
    if (new Set(records.map((r) => String(r[field] ?? ''))).size < 2) return
    const value = record[field] ? escHtml(record[field]) : '<span class="opacity-60">not recorded</span>'
    parts.push(`<span class="opacity-60">${PER_RECORD_FIELD_LABELS[field]}</span> ${value}`)
  })
  if (new Set(records.map(adventiveHtml)).size > 1 && adventiveHtml(record)) {
    parts.push(ADVENTIVE_CHIP_HTML)
  }
  if (new Set(records.map(bioAssociationHtml)).size > 1) {
    parts.push(bioAssociationHtml(record) || '<span class="opacity-60">no association</span>')
  }
  return parts.length ? DOT_HTML + parts.join(DOT_HTML) : ''
}

// The only place raw dwc_occurrence_object_id/dwc_occurrence_object_type are
// read and validated. Returns null for anything not safe to hand to
// DwcTable.show() — a missing id, or a type other than the two it accepts.
function toDetailRef(record) {
  const { dwc_occurrence_object_id: id, dwc_occurrence_object_type: type } = record
  return id && isSpecimenType(type) ? { id, type } : null
}

// Catalog numbers aren't a primary identifier for this database, so a plain
// ordinal fallback is fine when one isn't recorded.
function toRecordEntry(record, index, records) {
  return {
    key: record.id ?? index,
    label: record.catalogNumber || `Record ${index + 1}`,
    differencesHtml: recordDifferencesHtml(record, records),
    detail: toDetailRef(record)
  }
}

// Specimens on an OTU page are usually all determined to the same name, so
// showing that name on every row is redundant — but a subspecies or a
// synonym can slip in with a different scientificName. Flag whichever name
// is the minority on this page rather than assuming the OTU's own canonical
// name matches DWC's scientificName formatting (author/year placement
// differs enough between the two that a naive string compare would false-
// positive on nearly every row).
const majorityScientificName = computed(() => {
  const counts = new Map()
  visibleRecords.value.forEach((r) => {
    if (!r.scientificName) return
    counts.set(r.scientificName, (counts.get(r.scientificName) || 0) + 1)
  })
  let best = null
  let bestCount = 0
  counts.forEach((count, name) => {
    if (count > bestCount) {
      best = name
      bestCount = count
    }
  })
  return best
})

function nameNoteFor(record) {
  return record.scientificName && record.scientificName !== majorityScientificName.value
    ? record.scientificName
    : null
}

function toListItem(group) {
  const first = group.records[0]
  const key = group.records.map((r) => r.id).join('-')
  const media = group.records.flatMap((r) => r.associatedMedia || [])

  if (!group.isGroup) {
    return {
      key,
      typeStatus: first.typeStatus,
      identity: makeIdentityHtml(group),
      identificationQualifierHtml: identificationQualifierHtml(first),
      headline: first.headline,
      localityDetail: first.localityDetail,
      coordinates: first.coordinates,
      summary: first.summary,
      associatedMedia: media,
      recordEntries: null,
      detail: toDetailRef(first)
    }
  }

  // A group row represents N records — there is no single "the record" to
  // show, so it never gets a top-level detail trigger or an identification
  // qualifier badge (a per-specimen fact). Individual records are only
  // reachable through recordEntries below.
  return {
    key,
    typeStatus: first.typeStatus,
    identity: makeIdentityHtml(group),
    identificationQualifierHtml: '',
    headline: first.headline,
    localityDetail: first.localityDetail,
    coordinates: first.coordinates,
    summary: first.summary,
    associatedMedia: media,
    recordEntries: group.records.map((record, index) => toRecordEntry(record, index, group.records)),
    detail: null
  }
}

const listItems = computed(() => groupRecords(filteredRecords.value).map(toListItem))

// The true specimen count (individualCount summed) — distinct from
// listItems.length, which counts grouped rows, and from filteredRecords
// .length, which counts raw dwc rows (a single row can itself represent a
// lot of >1 individualCount). Follows the same active filters as the list
// itself, so it updates live rather than only ever reporting the total.
const totalSpecimenCount = computed(() =>
  filteredRecords.value.reduce((sum, r) => {
    // individualCount: 0 is a legitimate value (RangedLot-category specimens)
    // and must be counted as 0, not defaulted to 1 like a missing value —
    // Number(null) is 0 too, so check for absence before coercing.
    if (r.individualCount === null || r.individualCount === undefined || r.individualCount === '') {
      return sum + 1
    }
    const n = Number(r.individualCount)
    return sum + (Number.isFinite(n) ? n : 1)
  }, 0)
)

onMounted(loadDwc)

// A SpeciesBars.vue drill-down reuses this same component for whichever
// species is expanded — otuId changes without a remount, so the fetch has
// to re-run reactively rather than once in onMounted alone.
watch(
  () => props.otuId,
  () => {
    showPreviousIdentifications.value = false
    loadDwc()
  }
)

async function getMediaImages(item) {
  const links = item.associatedMedia.split('|')
  const promises = []

  links.forEach((link) => {
    promises.push(
      makeAPIRequest.get(link.trim(), {
        params: {
          extend: ['attribution', 'depictions', 'source']
        }
      })
    )
  })

  return await Promise.all(promises).then((responses) => {
    return responses.map((item) => item.data)
  })
}

function setCurrentImages({ images, index }) {
  currentImages.value = images
  currentIndex.value = index
  isViewerVisible.value = true
}

function showDetail(detail) {
  // toDetailRef() already guarantees this; redundant guard directly at the
  // one call site that invokes .show(), so a future refactor can't bypass it.
  if (detail?.id && isSpecimenType(detail.type)) {
    dwcTableRef.value?.show(detail)
  }
}
</script>
