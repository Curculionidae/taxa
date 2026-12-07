<template>
  <VCard>
    <ClientOnly>
      <VSpinner v-if="isLoading" />
    </ClientOnly>
    <VCardHeader>
      Biological associations ({{ headerCount }})
    </VCardHeader>
    <VCardContent
      class="min-h-[6rem] overflow-x-auto"
      :aria-busy="isLoading || advancedLoadState === 'loading'"
      :data-load-state="viewMode === 'standard' ? standardLoadState : viewMode === 'advanced' ? advancedLoadState : rawLoadState"
    >

      <div class="mb-4 items-center gap-3"
        :class="viewMode === 'advanced' || viewMode === 'expert' ? 'grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr]' : 'flex flex-wrap'">
        <div
          role="group"
          aria-label="Association view"
          class="inline-flex items-center gap-1"
        >
          <VButton
            v-for="mode in VIEW_MODES"
            :key="mode"
            size="sm"
            variant="secondary"
            :ghost="viewMode !== mode"
            :aria-pressed="viewMode === mode"
            @click="setViewMode(mode)"
          >{{ VIEW_MODE_LABELS[mode] }}</VButton>
        </div>
        <div v-show="viewMode === 'advanced'" ref="advancedRowsToolbar" class="flex justify-center" />
        <!-- Raw data's records per page, in the slot where Advanced shows its own. -->
        <div v-if="viewMode === 'expert'" class="flex justify-center">
          <SelectInput
            v-if="!showSummary"
            :model-value="pagination.per"
            aria-label="Rows per page"
            @update:model-value="setRawPerPage(Number($event))"
          >
            <option v-for="size in RAW_PAGE_SIZES" :key="size" :value="size">{{ size }}</option>
          </SelectInput>
        </div>
        <div
          ref="advancedToolbar"
          class="flex w-full flex-wrap items-center justify-start gap-3 sm:ml-auto sm:w-auto sm:justify-end"
        >
          <!-- The record table filters relationships in its own column header;
               only the grouped summary still needs this dropdown. -->
          <RelationshipFilter
            v-if="viewMode === 'expert' && showSummary && relationshipOptions.length"
            :model-value="selectedRelationships"
            :options="relationshipOptions"
            @update:model-value="setSelectedRelationships"
          />
        </div>
      </div>

      <div v-if="loadError" data-testid="biological-associations-error" role="alert" class="mb-4 text-sm">
        {{ loadError }}
        <button type="button" class="text-secondary hover:underline cursor-pointer" @click="loadCurrentView">
          Retry
        </button>
      </div>

      <AdvancedAssociationsTable
        v-if="advancedReady"
        v-show="viewMode === 'advanced'"
        :active="viewMode === 'advanced'"
        :rows="advancedRows"
        :taxa="advancedTaxa"
        :classification="advancedClassification"
        :scope="advancedScope(taxon, taxonId)"
        :toolbar="advancedToolbar"
        :rows-toolbar="advancedRowsToolbar"
        :load-images="loadAdvancedImages"
        :source-cache="advancedSourceCache"
        @count="advancedCount = $event"
        @show-specimen="dwcTableRef.show($event)"
        @show-images="viewer.images = $event; viewer.index = 0"
        @show-citations="showAdvancedCitations"
      />
      <div
        v-if="viewMode === 'advanced' && advancedLoadState === 'loading'"
        data-testid="biological-associations-advanced-loading"
        role="status"
        class="mb-4 text-sm"
      >Loading the association records…</div>
      <div
        v-if="viewMode === 'advanced' && advancedMetadataError"
        data-testid="biological-associations-advanced-metadata-warning"
        role="alert"
        class="mb-4 text-sm text-warning"
      >
        {{ advancedMetadataError }}
        <button type="button" class="ml-2 text-secondary hover:underline cursor-pointer" @click="retryAdvancedMetadata">
          Retry
        </button>
      </div>

      <template v-if="viewMode === 'standard'">
        <div
          v-if="standardLoadState === 'loading'"
          data-testid="biological-associations-standard-loading"
          role="status"
          class="mb-4 text-sm"
        >Loading the complete association summary…</div>
        <StandardAssociationsTable
          v-if="standardReady && (standardAsSubject.length || standardAsObject.length)"
          class="mb-6"
          :sections="[
            { heading: standardAsObject.length ? 'As subject — associated objects' : '', rows: standardAsSubject },
            { heading: standardAsSubject.length ? 'As object — associated subjects' : '', rows: standardAsObject }
          ]"
          @show-records="showStandardRecords"
        />
        <div
          v-if="standardReady && standardIndexError"
          data-testid="biological-associations-standard-warning"
          role="status"
          class="mb-4 text-sm text-warning"
        >
          {{ standardIndexError }}
          <button type="button" class="ml-2 text-secondary hover:underline cursor-pointer" @click="retryStandardView">
            Retry
          </button>
        </div>
        <div
          v-if="standardLoadState === 'ready' && !loadError && !standardAsSubject.length && !standardAsObject.length"
          class="text-xl text-center my-8 w-full"
        >No records found.</div>
      </template>

      <!-- Summary: higher-rank pages (genus and above), before drilling into a group.
           Two directions, since this taxon can appear as subject or object of an
           association (or both) — grouping always by "object" would be degenerate
           on a page whose taxon is itself the object side (e.g. a host plant page). -->
      <template v-else-if="viewMode === 'advanced'" />
      <template v-else-if="showSummary">
        <div class="mb-4 flex items-center gap-2 text-sm">
          <span class="opacity-60">Group by:</span>
          <button
            class="px-2 py-1 rounded cursor-pointer"
            :class="groupBy === 'family' ? 'bg-secondary text-secondary-content' : 'hover:underline'"
            @click="groupBy = 'family'"
          >Family</button>
          <button
            class="px-2 py-1 rounded cursor-pointer"
            :class="groupBy === 'genus' ? 'bg-secondary text-secondary-content' : 'hover:underline'"
            @click="groupBy = 'genus'"
          >Genus</button>
        </div>

        <template v-if="summaryAsSubjectGroups.length">
          <h3 class="text-sm font-semibold opacity-70 mb-2">As subject — objects by {{ groupBy }}</h3>
          <VTable class="mb-6">
            <VTableHeader class="normal-case">
              <VTableHeaderRow>
                <VTableHeaderCell>{{ groupBy === 'family' ? 'Family' : 'Genus' }}</VTableHeaderCell>
                <VTableHeaderCell>Associations</VTableHeaderCell>
              </VTableHeaderRow>
            </VTableHeader>
            <VTableBody>
              <VTableBodyRow
                v-for="group in summaryAsSubjectGroups"
                :key="group.key"
                class="cursor-pointer hover:bg-base-foreground"
                @click="selectGroup(group)"
              >
                <VTableBodyCell>{{ group.key }}</VTableBodyCell>
                <VTableBodyCell>{{ group.count }}</VTableBodyCell>
              </VTableBodyRow>
            </VTableBody>
          </VTable>
        </template>

        <template v-if="summaryAsObjectGroups.length">
          <h3 class="text-sm font-semibold opacity-70 mb-2">As object — subjects by {{ groupBy }}</h3>
          <VTable>
            <VTableHeader class="normal-case">
              <VTableHeaderRow>
                <VTableHeaderCell>{{ groupBy === 'family' ? 'Family' : 'Genus' }}</VTableHeaderCell>
                <VTableHeaderCell>Associations</VTableHeaderCell>
              </VTableHeaderRow>
            </VTableHeader>
            <VTableBody>
              <VTableBodyRow
                v-for="group in summaryAsObjectGroups"
                :key="group.key"
                class="cursor-pointer hover:bg-base-foreground"
                @click="selectGroup(group)"
              >
                <VTableBodyCell>{{ group.key }}</VTableBodyCell>
                <VTableBodyCell>{{ group.count }}</VTableBodyCell>
              </VTableBodyRow>
            </VTableBody>
          </VTable>
        </template>

        <div
          v-if="rawLoadState === 'ready' && !isLoading && !loadError && !summaryAsSubjectGroups.length && !summaryAsObjectGroups.length"
          class="text-xl text-center my-8 w-full"
        >
          No records found.
        </div>
      </template>

      <template v-else>
      <div
        v-if="viewMode === 'expert' && rawLoadState === 'loading'"
        data-testid="biological-associations-raw-loading"
        role="status"
        class="mb-4 text-sm"
      >Loading association records…</div>
      <button
        v-if="selectedGroup"
        class="mb-4 text-sm text-secondary hover:underline cursor-pointer"
        @click="clearGroupSelection"
      >&larr; {{ selectedGroup.fromStandard ? 'Back to Field Assistant' : 'Back to summary' }} ({{ selectedGroup.key }})</button>

      <!-- Notes on the column filters, only while there is something to say. -->
      <p
        v-if="rawFilterState === 'loading' || rawFilterState === 'names' || rawFilterState === 'error' || rawFilterNoteGaps || selectedGroup?.fromStandard"
        class="mb-2 flex flex-wrap items-center gap-3 text-sm"
      >
        <span v-if="rawFilterState === 'loading'" role="status" class="opacity-70">Preparing the column filters…</span>
        <span v-else-if="rawFilterState === 'names'" role="status" class="opacity-70">Loading areas and citations for their filters…</span>
        <span v-else-if="rawFilterState === 'error'" role="alert">
          Some column filters could not be prepared.
          <VButton size="xs" variant="secondary" outline @click="retryRawFilterModel">Retry</VButton>
        </span>
        <span v-else-if="rawFilterNoteGaps" role="alert">
          Some specimen localities could not be loaded, so the Area and Citations filters may miss records.
          <VButton size="xs" variant="secondary" outline @click="retryRawFilterModel">Retry</VButton>
        </span>
        <span v-if="selectedGroup?.fromStandard" class="opacity-70">Column filters are paused for this Field Assistant selection.</span>
      </p>

      <!-- Pages on the left; record count and reset on the same line, aligned
           right, as in Advanced (ts, 2026-12-05). Filters and sorting act on
           every record of the taxon, not only on the page shown. -->
      <div
        v-if="viewMode === 'expert' && (biologicalAssociations.length || allAssociationRows.length)"
        class="mb-4 flex flex-wrap items-center gap-3"
      >
        <VPagination
          v-if="biologicalAssociations.length"
          v-model="pagination.page"
          :total="pagination.total"
          :per="pagination.per"
          @select="(value) => { loadBiologicalAssociations(value) }"
        />
        <div
          v-if="allAssociationRows.length"
          class="ml-auto flex flex-wrap items-center justify-end gap-3 text-sm"
        >
          <span data-testid="raw-record-count">{{ rawCountLabel }}</span>
          <VButton size="xs" variant="secondary" outline @click="resetRawFilters">Reset filters and sorting</VButton>
        </div>
      </div>
      <!-- A scroll box of its own with a header that stays on top, as in
           AdvancedAssociationsTable: filters and sort stay in reach on a long page. -->
      <div v-if="biologicalAssociations.length || rawShowEmptyTable" class="max-h-[70vh] overflow-auto">
      <VTable ref="rawTableRoot">
        <VTableHeader class="raw-header normal-case">
          <!-- Group row laid out like Advanced's: names centred, and each row as
               tall as Advanced's, whose "Show original names" button (1.625rem)
               sets its height. Without the min-height Raw data's row is 10 px lower.
               No vertical rules in the header (ts, 2026-12-05); the body keeps them. -->
          <VTableHeaderRow>
            <VTableHeaderCell
              v-for="group in RAW_HEADER_GROUPS"
              :key="group.label"
              :colspan="group.span"
            >
              <div class="flex min-h-[1.625rem] items-center justify-center">{{ group.label }}</div>
            </VTableHeaderCell>
            <VTableHeaderCell v-if="isCuratorMode" />
          </VTableHeaderRow>
          <!-- Advanced's column header: a sort button (ascending, descending,
               off) and a checklist filter per column. The Label column has two,
               Genus and Species of the name in current use. -->
          <VTableHeaderRow>
            <VTableHeaderCell
              v-for="column in RAW_COLUMNS"
              :key="column.key"
              :aria-sort="rawSettings.sort?.key === column.key ? (rawSettings.sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'"
            >
              <div class="flex flex-col items-start gap-1">
                <VButton
                  size="xs"
                  variant="secondary"
                  ghost
                  class="raw-sort whitespace-nowrap text-left"
                  :data-active="rawSettings.sort?.key === column.key"
                  :disabled="!rawColumnReady(column)"
                  :aria-label="`Sort ${column.side} ${column.label}`"
                  @click="sortRawBy(column.key)"
                >{{ column.label }}<span data-copy-ignore> {{ rawSettings.sort?.key === column.key ? (rawSettings.sort.direction === 'asc' ? '↑' : '↓') : '↕' }}</span></VButton>
                <span data-copy-ignore class="flex flex-wrap gap-1">
                  <AssociationSelectionMenu
                    v-for="filter in column.filters"
                    :key="filter.key"
                    compact
                    :text="column.filters.length > 1 ? `Filter ${filter.label}` : ''"
                    :label="`Filter ${filter.side} ${filter.label}${filter.current ? ' (current name)' : ''}`"
                    :options="rawOptionsByKey.get(filter.key)"
                    :model-value="rawSelectedValues(filter.key)"
                    :active="rawFilterActive(filter.key)"
                    :disabled="!rawFilterAvailable(filter)"
                    @update:model-value="setRawFilter(filter.key, $event)"
                    @reset="resetRawFilter(filter.key)"
                  />
                </span>
              </div>
            </VTableHeaderCell>
            <VTableHeaderCell v-if="isCuratorMode" />
          </VTableHeaderRow>
        </VTableHeader>
        <VTableBody>
          <VTableBodyRow
            v-for="ba in biologicalAssociations"
            :key="ba.id"
          >
            <!-- Subject anatomical part, read into the label: "Larvae of" -->
            <VTableBodyCell>{{ rawPartLabel(ba.subjectAnatomicalPart) }}</VTableBodyCell>

            <!-- Subject label -->
            <VTableBodyCell>
              <div class="flex flex-col gap-0.5" :data-copy-text="rawParticipantCopyText(ba, 'subject')">
                <div
                  v-if="ba.subjectSpecimenType"
                  class="flex items-center gap-1"
                >
                  <span class="text-xs opacity-50">{{ ba.subjectSpecimenType === 'CollectionObject' ? 'Collection Object' : 'Field Occurrence' }}</span>
                  <button
                    class="shrink-0 opacity-40 hover:opacity-100 cursor-pointer leading-none text-xs"
                    title="Show details"
                    @click="dwcTableRef.show({ id: ba.subjectSpecimenId, type: ba.subjectSpecimenType })"
                  >ⓘ</button>
                </div>
                <span>
                  <RouterLink
                    v-if="ba.subjectOtuId && ba.subjectHasTaxonName && ba.subjectFamily"
                    :to="{ name: 'otus-id', params: { id: ba.subjectOtuId } }"
                    class="hover:underline"
                    v-html="ba.subjectSpeciesHtml"
                  />
                  <span v-else v-html="ba.subjectSpeciesHtml" />
                  <!-- The name in current use, when the record was entered under
                       an older one. `px-1` and not a space: Vue's whitespace
                       condensing drops text nodes between elements. -->
                  <template v-if="ba.subjectAcceptedNameHtml">
                    <em class="px-1">now</em>
                    <RouterLink
                      v-if="ba.subjectAcceptedOtuId && ba.subjectFamily"
                      :to="{ name: 'otus-id', params: { id: ba.subjectAcceptedOtuId } }"
                      class="hover:underline"
                      v-html="ba.subjectAcceptedNameHtml"
                    />
                    <span v-else v-html="ba.subjectAcceptedNameHtml" />
                  </template>
                </span>
              </div>
            </VTableBodyCell>

            <VTableBodyCell class="border-l-2 border-r-2">{{ ba.biologicalRelationship }}</VTableBodyCell>

            <!-- Object anatomical part, mid-sentence so lower case: "leaf of" -->
            <VTableBodyCell>{{ rawPartLabel(ba.objectAnatomicalPart, false) }}</VTableBodyCell>

            <!-- Object label -->
            <VTableBodyCell>
              <div class="flex flex-col gap-0.5" :data-copy-text="rawParticipantCopyText(ba, 'object')">
                <div
                  v-if="ba.objectSpecimenType"
                  class="flex items-center gap-1"
                >
                  <span class="text-xs opacity-50">{{ ba.objectSpecimenType === 'CollectionObject' ? 'Collection Object' : 'Field Occurrence' }}</span>
                  <button
                    class="shrink-0 opacity-40 hover:opacity-100 cursor-pointer leading-none text-xs"
                    title="Show details"
                    @click="dwcTableRef.show({ id: ba.objectSpecimenId, type: ba.objectSpecimenType })"
                  >ⓘ</button>
                </div>
                <span>
                  <RouterLink
                    v-if="ba.objectOtuId && ba.objectHasTaxonName && ba.objectFamily"
                    :to="{ name: 'otus-id', params: { id: ba.objectOtuId } }"
                    class="hover:underline"
                    v-html="ba.objectSpeciesHtml"
                  />
                  <span v-else v-html="ba.objectSpeciesHtml" />
                  <!-- The name in current use, when the record was entered under
                       an older one. `px-1` and not a space: Vue's whitespace
                       condensing drops text nodes between elements. -->
                  <template v-if="ba.objectAcceptedNameHtml">
                    <em class="px-1">now</em>
                    <RouterLink
                      v-if="ba.objectAcceptedOtuId && ba.objectFamily"
                      :to="{ name: 'otus-id', params: { id: ba.objectAcceptedOtuId } }"
                      class="hover:underline"
                      v-html="ba.objectAcceptedNameHtml"
                    />
                    <span v-else v-html="ba.objectAcceptedNameHtml" />
                  </template>
                </span>
              </div>
            </VTableBodyCell>

            <!-- Area: asserted distributions, or locality from subject CO/FO -->
            <VTableBodyCell class="border-l-2">
              <template v-if="ba.distributions.length">
                <div
                  v-for="dist in ba.distributions"
                  :key="dist.id"
                  class="text-sm leading-snug"
                  :class="{ 'line-through opacity-60': dist.isAbsent }"
                >{{ dist.area }}</div>
              </template>
              <span
                v-else-if="ba.subjectLocality?.text || ba.objectLocality?.text"
                class="text-sm"
              >{{ ba.subjectLocality?.text || ba.objectLocality?.text }}</span>
            </VTableBodyCell>

            <!-- Citations -->
            <VTableBodyCell>
              <div
                v-for="citation in ba.citationList"
                :key="citation.id"
                class="text-sm leading-snug"
              >
                <button
                  class="text-left hover:underline cursor-pointer text-secondary"
                  @click="activeCitation = citation"
                >{{ citation.short }}</button>
              </div>
              <span
                v-if="!ba.citationList.length && ba.citations"
                v-html="ba.citations"
                class="text-sm"
              />
              <span
                v-if="!ba.citationList.length && !ba.citations && (ba.subjectCollector || ba.objectCollector)"
                class="text-sm opacity-70"
              >{{ ba.subjectCollector || ba.objectCollector }}</span>
            </VTableBodyCell>
            <!-- Curator mode only: edit this association in TaxonWorks -->
            <VTableBodyCell
              v-if="isCuratorMode"
              class="whitespace-nowrap text-right align-middle"
            >
              <TwEditLink
                :href="twEditUrl.biologicalAssociation(ba.id)"
                title="Edit biological association in TaxonWorks"
                icon-class="size-4"
              />
            </VTableBodyCell>
          </VTableBodyRow>
        </VTableBody>
      </VTable>
      </div>

      <VPagination
        v-if="biologicalAssociations.length"
        class="mt-4"
        v-model="pagination.page"
        :total="pagination.total"
        :per="pagination.per"
        @select="(value) => { loadBiologicalAssociations(value) }"
      />
      <div
        v-if="rawLoadState === 'ready' && !isLoading && !loadError && !biologicalAssociations.length"
        class="text-xl text-center my-8 w-full"
      >
        {{ rawShowEmptyTable ? 'No records match the current filters.' : 'No records found.' }}
      </div>
      </template>

      <!-- Shared details for Advanced and Raw data. -->
      <Teleport to="body">
        <ReferenceModal
          :citation="activeCitation && { citation_source_body: activeCitation.full }"
          @close="activeCitation = null"
        />
      </Teleport>

      <DwcTable ref="dwcTableRef" />



      <!-- Shared lightbox -->
      <ImageLightbox
        v-if="viewer.images.length"
        :index="viewer.index"
        :images="viewer.images"
        :next="viewer.index < viewer.images.length - 1"
        :previous="viewer.index > 0"
        @select-index="viewer.index = $event"
        @next="viewer.index++"
        @previous="viewer.index--"
        @close="viewer.images = []"
      />

    </VCardContent>
  </VCard>
</template>

<script setup>
/**
 * Standard view aggregates the complete directional /basic indices by the
 * opposite TaxonName (or OTU when no nomenclatural identity exists).
 * Plant anatomical parts are combined per associated taxon. OTUs and specimen
 * inventories provide names and missing classification.
 *
 * Expert view retains the original rank/threshold summaries and paginated
 * details, including distributions, citations and specimen modals.
 * Full association requests intentionally never extend taxonomy: the basic
 * index supplies classification without recomputing ancestry per record.
 */

import { computed, defineAsyncComponent, onMounted, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue'
import { makeAPIRequest } from '@/utils'
import { useOtuPageRequest } from '@/modules/otus/helpers/useOtuPageRequest.js'
import {
  HIGHER_CLASSIFICATION_GROUP,
  FAMILY_GROUP,
  GENUS_GROUP,
  SPECIES_GROUP,
  SPECIES_AND_INFRASPECIES_GROUP
} from '@/modules/otus/constants'
import StandardAssociationsTable from './StandardAssociationsTable.vue'
import { advancedScope, readBrowserSession, writeBrowserSession } from './browserSessionStorage.js'
import { VIEW_MODES, VIEW_MODE_LABELS, DEFAULT_VIEW_MODE, RAW_PAGE_SIZES, readViewMode, writeViewMode, readRawPerPage, writeRawPerPage } from './viewModePreference.js'
import { copyTableSelection } from './tableClipboard.js'
import RelationshipFilter from './RelationshipFilter.vue'
import AssociationSelectionMenu from './AssociationSelectionMenu.vue'
import { nextAdvancedSort } from './advancedAssociations.js'
import {
  RAW_COLUMNS,
  RAW_FILTERS,
  defaultRawSettings,
  effectiveRawSettings,
  filterAndSortRawRows,
  makeRawFilterRows,
  normalizeRawSettings,
  rawColumnOptions,
  rawOptionLabel,
  rawOptionRows,
  rawPartLabel
} from './rawFilters.js'
import {
  alphabetical,
  filterRowsByRelationships,
  groupStandardAssociations,
  relationshipValue
} from './groupStandardAssociations.js'
import {
  associationHasTaxonNames,
  enrichAssociationFamilies,
  fetchAllAssociationPages,
  fillAssociationFamilies,
  loadDirectionalStandardSummary,
  loadOtuScopeMembership,
  loadOtusByIds,
  loadSpecimenDwc,
  loadStandardTaxa,
  loadSummaryIndexes,
  participantOtuId,
  resolveAcceptedNames,
  splitAssociationsByDirection,
  unresolvedDirectionRows,
  validateAssociationPage,
  STANDARD_SUMMARY_PAGE_SIZE
} from './loadStandardAssociations.js'
import { loadAdvancedClassification, loadAdvancedMetadata, METADATA_CONCURRENCY } from './loadAdvancedAssociations.js'
import { isSynonymPage } from '../_shared/synonymPage.js'
import { createTaxonScope, keepRowsWithinTaxon } from './currentNameScope.js'
import {
  indexRelationshipIds,
  readSessionRelationshipPreferences,
  writeSessionRelationshipPreferences,
  relationshipIdsForSelection,
  selectedRelationshipsForOptions,
  updateRelationshipPreferences
} from './relationshipPreferences.js'
import DwcTable from '../_shared/DwcTable.vue'
import ImageLightbox from '../_shared/ImageLightbox.vue'
import ReferenceModal from '../_shared/ReferenceModal.vue'
import TwEditLink from '../_shared/curatorMode/TwEditLink.vue'
import { useCuratorMode, twEditUrl } from '../_shared/curatorMode/curatorMode.js'
import { areaLabel } from './areaLabel.js'
import { resolveOtuLinks } from '../_shared/otuLink.js'
import { stripHtml, shortCitation } from '../_shared/citationText.js'
import {
  makeBiologicalAssociation,
  plainText,
  resolveSpecimenRef,
  specimenKey
} from './makeBiologicalAssociation.js'

const isCuratorMode = useCuratorMode()

const fullExtend = ['object', 'subject', 'biological_relationship']
// Advanced reads the whole taxon from the cheap, precomputed index in one go.
// Filtering and sorting are client-side over every record, which only works if
// every record is in hand -- and the index is the only endpoint light enough
// for that. The live collection remains the deliberate contract of Raw data.
const ADVANCED_MAX_ROWS = 10000
const legacyBasicExtend = [
  'object',
  'subject',
  'biological_relationship',
  'taxonomy',
  'biological_relationship_types'
]
const AdvancedAssociationsTable = defineAsyncComponent(() => import('./AdvancedAssociationsTable.vue'))

const props = defineProps({
  otuId: {
    type: Number,
    required: true
  },
  otu: {
    type: Object,
    default: () => ({})
  },
  taxonId: {
    type: [Number, String],
    required: true
  },
  taxon: {
    type: Object,
    default: () => ({})
  },
  per: {
    type: Number,
    default: 50
  },
  // Rank groups ordered broadest-to-narrowest. `collapseAboveRank` is a cutoff,
  // inclusive of the named rank: this rank and anything narrower is
  // flat-eligible (see collapseThreshold below); anything broader always
  // shows the grouped summary. Default 'SpeciesGroup' reproduces the panel's
  // original species-only-flat behavior. Configured via `bind:` in
  // taxa_page.yml, e.g. collapseAboveRank: 'GenusGroup'.
  collapseAboveRank: {
    type: String,
    default: SPECIES_GROUP
  },
  // A flat-rank page (per collapseAboveRank) still escalates to the grouped
  // summary if its record count exceeds this. Infinity by default — i.e. off
  // unless set via taxa_page.yml — so behavior is unchanged until configured.
  collapseThreshold: {
    type: Number,
    default: Infinity
  }
})

const RANK_ORDER = [
  HIGHER_CLASSIFICATION_GROUP,
  FAMILY_GROUP,
  GENUS_GROUP,
  SPECIES_GROUP,
  SPECIES_AND_INFRASPECIES_GROUP
]

// PageLayout.vue (package) only forwards taxon-rank into its own internal
// v-if for whether to render a panel at all — it does NOT pass it down as a
// prop. The full taxon object *is* passed down, and carries rank_string, so
// read rank off that instead. An unmatched/misconfigured rank falls back to
// "collapse" (false) rather than "flat" — the safer default.
// Inclusive of collapseAboveRank itself: 'GenusGroup' means genus and
// everything narrower (species, infraspecies) is flat-eligible; only
// FamilyGroup/HigherClassificationGroup collapse unconditionally.
// On a synonym's page only the name's own associations: TaxonWorks'
// coordinatify would add the valid name's and every other synonym's OTU
// (../_shared/synonymPage.js). The valid page stays merged.
const coordinatify = computed(() => !isSynonymPage(props.taxon))

const isFlatRank = computed(() => {
  const cutoffIndex = RANK_ORDER.indexOf(props.collapseAboveRank)
  // The broadest cutoff means "never collapse": every page lists its records,
  // also one whose rank matches no group (the project root).
  if (cutoffIndex === 0) return true
  const rankIndex = RANK_ORDER.findIndex((group) => props.taxon?.rank_string?.includes(group))
  if (cutoffIndex === -1 || rankIndex === -1) return false
  return rankIndex >= cutoffIndex
})

// Advanced's own scope rule, independent of Raw data's collapse setting: a
// species page reads the page OTU's own associations, every broader page the
// TaxonName's descendants. It used isFlatRank until 2026-12-05; once Raw data
// lists records on every rank (collapseAboveRank 'HigherClassificationGroup'),
// that sent a subfamily page to its own OTU, which holds no records, and left
// Advanced empty.
const isSpeciesRankPage = computed(() => {
  const rankIndex = RANK_ORDER.findIndex((group) => props.taxon?.rank_string?.includes(group))
  return rankIndex >= RANK_ORDER.indexOf(SPECIES_GROUP)
})

// Set once a flat-rank page's fetched total exceeds collapseThreshold — see
// loadCurrentView, which fetches the flat table first in Expert view and promotes to the summary
// view after the fact rather than probing the count up front, since flat-rank
// (usually species) pages are the overwhelming majority of traffic and are
// almost never over threshold.
const forcedSummary = ref(false)

// Higher-rank (above collapseAboveRank) summary state. TaxonWorks expands the
// current taxon to descendants and nomenclatural coordinates in one /basic
// request; the matching OTU scope then restores the two directions. Raw rows
// are kept so groupBy can be switched client-side with no re-fetch.
const summaryAsSubjectRows = ref([]) // this taxon (or descendants) is the subject
const summaryAsObjectRows  = ref([]) // this taxon (or descendants) is the object
const summaryLoaded = ref(false)
const hasExcludedAssociations = ref(false)
const viewMode = ref(DEFAULT_VIEW_MODE)
const standardReady = ref(false)
const standardLoadState = ref('idle')
const standardIndexComplete = ref(false)
const standardIndexError = ref('')
const advancedReady = ref(false)
const advancedLoadState = ref('idle')
const advancedMetadataError = ref('')
const advancedRows = ref([])
const advancedTaxa = ref({ otuById: new Map(), dwcBySpecimen: new Map() })
// Family, subfamily, tribe and the genus OTU for every name Advanced shows.
// The panel owns this because it decides when the view is complete enough to
// appear, and the user asked to see a finished table rather than one that
// fills in its Family column afterwards.
const advancedClassification = ref(new Map())
const advancedToolbar = ref(null)
const advancedRowsToolbar = ref(null)
const advancedCount = ref(0)
const standardTaxa = ref({ otuById: new Map(), dwcBySpecimen: new Map() })
const loadError = ref('')
const selectedRelationships = ref([])
const relationshipPreferences = ref({})
const relationshipIdsByName = ref(new Map())
const relationshipIdsLoaded = ref(false)
const allAssociationRows = computed(() => [...new Map([
  ...summaryAsSubjectRows.value, ...summaryAsObjectRows.value
].map(row => [row.id, row])).values()])

const relationshipOptions = computed(() => [...new Set([
  ...summaryAsSubjectRows.value,
  ...summaryAsObjectRows.value
].map(relationshipValue))].sort(alphabetical))
const filteredStandardSubjectRows = computed(() =>
  filterRowsByRelationships(summaryAsSubjectRows.value, selectedRelationships.value)
)
const filteredStandardObjectRows = computed(() =>
  filterRowsByRelationships(summaryAsObjectRows.value, selectedRelationships.value)
)

// The Field Assistant follows neither the relationship dropdown -- that belongs
// to Raw data -- nor a filter of its own. It lists every associated taxon the
// index holds and grades each one instead: the evidence rule decides the colour
// of the row's dot, not whether the row is there at all.
const standardAsSubject = computed(() => standardReady.value
  ? groupStandardAssociations(summaryAsSubjectRows.value, 'subject', standardTaxa.value.otuById, standardTaxa.value.dwcBySpecimen)
  : [])
const standardAsObject = computed(() => standardReady.value
  ? groupStandardAssociations(summaryAsObjectRows.value, 'object', standardTaxa.value.otuById, standardTaxa.value.dwcBySpecimen)
  : [])
const groupBy = ref('family') // 'family' | 'genus'
const selectedGroup = ref(null) // { key, count, ids } while drilled into one group

const showSummary = computed(() => (!isFlatRank.value || forcedSummary.value) && !selectedGroup.value)

function groupRows(rows, side) {
  const groups = new Map()
  for (const row of rows) {
    const key = row[side]?.[groupBy.value] || 'Unclassified'
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row.id)
  }
  return [...groups.entries()]
    .map(([key, ids]) => ({ key, count: ids.length, ids }))
    .sort((a, b) => alphabetical(a.key, b.key))
}

// This taxon is the subject → the interesting summary is the object side, and vice versa.
const summaryAsSubjectGroups = computed(() => groupRows(filteredStandardSubjectRows.value, 'object'))
const summaryAsObjectGroups  = computed(() => groupRows(filteredStandardObjectRows.value, 'subject'))

const headerCount = computed(() => {
  if (viewMode.value === 'advanced') return advancedCount.value
  if (viewMode.value === 'expert' && !showSummary.value) return pagination.value.total
  // The Field Assistant counts the whole index; the Raw data summary counts
  // what the relationship dropdown leaves.
  if (viewMode.value === 'standard') return allAssociationRows.value.length
  const rows = [...filteredStandardSubjectRows.value, ...filteredStandardObjectRows.value]
  return new Set(rows.map((r) => r.id)).size
})

const biologicalAssociations = ref([])
const isLoading = ref(false)
// Raw data's records per page: the `per` prop until the reader picks 50 or
// 100 (restored on mount, like the view). Every pagination reset uses it.
const rawPer = ref(props.per)
const pagination = ref({
  page: 1,
  per: props.per,
  total: 0
})

const viewer = reactive({ images: [], index: 0 })
const activeCitation = ref(null)
const failedAdvancedCitation = ref(null)
const failedAdvancedMetadata = ref(null)
const dwcTableRef = ref(null)
const rawTableRoot = ref(null)
const rawLoadState = ref('idle')

// ---- Raw data column filters and sorting (see rawFilters.js) ----
// Like dplyr on the whole data frame: filter() and arrange() run over every
// record of the taxon, then slice() takes the one page that is loaded in full.
// For that every record needs a value in every column. The names come first
// (OTUs, accepted names, families -- mostly already in hand from the index),
// then the areas, citations and specimen localities. Both are loaded in the
// background once the first page is on screen, so they never delay it.
// shallowRef: these hold Maps over thousands of records; Vue only needs to
// notice when the whole value is replaced, not track every entry.
const rawSettings = ref(defaultRawSettings())
// The group row above the column headers.
const RAW_HEADER_GROUPS = [
  { label: 'Subject', span: 2 },
  { label: 'Relationship', span: 1 },
  { label: 'Object', span: 2 },
  { label: 'Metadata', span: 2 }
]
const rawFilterModel = shallowRef(null) // { rows, taxa, classification }
const rawFilterMetadata = shallowRef({}) // { distributions, citations }
// 'idle' -> 'loading' (names) -> 'names' (areas, citations) -> 'ready' | 'error'
const rawFilterState = ref('idle')
// Specimen batches that failed in the last filter load: the filters are usable
// but Area and Citations may miss those specimens' records, which the reader
// is told, with a retry (rawFilterNoteGaps).
const rawFilterSpecimenGaps = ref(0)
const rawFilterNoteGaps = computed(() => rawFilterState.value === 'ready' && rawFilterSpecimenGaps.value > 0)
// What a retry need not ask for again: each metadata kind once it has loaded,
// per taxon (cleared with the filter model).
let rawFilterLoaded = {}
let rawFilterToken = 0
let rawFilterBusy = false
let lastRawAppliedKey = ''

const rawFilterRows = computed(() => rawFilterModel.value
  ? makeRawFilterRows(rawFilterModel.value.rows, rawFilterModel.value.taxa,
    rawFilterMetadata.value, rawFilterModel.value.classification)
  : null)
const rawFilterRowById = computed(() => rawFilterRows.value
  && new Map(rawFilterRows.value.map(row => [String(row.id), row])))
const rawEffectiveSettings = computed(() =>
  effectiveRawSettings(rawSettings.value, rawFilterState.value === 'ready'))
// The records the table can show before any column filter: those the
// Relationship column lets through, or the records of a Field Assistant
// drilldown (which ignores the relationship selection). One definition for
// the page cut (loadBiologicalAssociations) and for the filter menus, so a
// menu never offers a term the table then cannot show.
const rawCandidateRows = computed(() => {
  const group = selectedGroup.value
  // A drilldown out of Standard already names its records by id, chosen by
  // the evidence rule rather than the dropdown. Applying the relationship
  // filter on top would show fewer records than the count that was clicked.
  const rows = group?.fromStandard
    ? allAssociationRows.value
    : filterRowsByRelationships(allAssociationRows.value, selectedRelationships.value)
  if (!group) return rows
  const ids = new Set(group.ids)
  return rows.filter(row => ids.has(row.id))
})
const rawOptionSource = computed(() => rawOptionRows(rawFilterRows.value, rawCandidateRows.value))
// One option list per column, built once per change rather than per render.
const rawOptionsByKey = computed(() => new Map(RAW_FILTERS.map(({ key }) => {
  const values = key === 'relationship'
    ? relationshipOptions.value
    : rawColumnOptions(rawOptionSource.value, key, alphabetical, rawSettings.value.filters[key])
  return [key, values.map(value => ({ value, label: rawOptionLabel(key, value) }))]
})))
const rawFiltersActive = computed(() => Object.keys(rawSettings.value.filters).length > 0
  || selectedRelationships.value.length < relationshipOptions.value.length)
// Keep the header -- and with it the way back -- when the filters leave nothing.
const rawShowEmptyTable = computed(() => viewMode.value === 'expert' && rawLoadState.value === 'ready'
  && !showSummary.value && rawFiltersActive.value && allAssociationRows.value.length > 0)
const rawCountLabel = computed(() => {
  const all = selectedGroup.value ? selectedGroup.value.count : allAssociationRows.value.length
  const { total, page, per } = pagination.value
  return `${total} of ${all} records`
    + (total ? ` · page ${page} of ${Math.max(1, Math.ceil(total / per))}` : '')
})

function rawSettingsKey() {
  return `taxonpages:raw:${advancedScope(props.taxon, props.taxonId)}`
}
function rawColumnReady(column) {
  return !!rawFilterRowById.value && (!column.metadata || rawFilterState.value === 'ready')
}
// The relationship filter needs no extra data: it is the panel's relationship
// selection, which the summary dropdown also uses. A Field Assistant
// drilldown shows the records that were clicked, so it is not filtered.
function rawFilterAvailable(filter) {
  if (selectedGroup.value?.fromStandard) return false
  return filter.key === 'relationship' ? relationshipOptions.value.length > 0 : rawColumnReady(filter)
}
function rawFilterActive(key) {
  return key === 'relationship'
    ? selectedRelationships.value.length < relationshipOptions.value.length
    : key in rawSettings.value.filters
}
function rawSelectedValues(key) {
  if (key === 'relationship') return selectedRelationships.value
  return rawSettings.value.filters[key] ?? (rawOptionsByKey.value.get(key) || []).map(option => option.value)
}

function updateRawSettings(change) {
  rawSettings.value = normalizeRawSettings({ ...rawSettings.value, ...change })
  writeBrowserSession(rawSettingsKey(), rawSettings.value)
  // A different result set starts at its own beginning, as in Advanced.
  pagination.value = { ...pagination.value, page: 1 }
  return loadBiologicalAssociations(1)
}
function setRawFilter(key, values) {
  if (key === 'relationship') return setSelectedRelationships(values)
  // Everything ticked is no filter at all, so a record with a new term on
  // another page of the same scope is not hidden by an old selection.
  const available = rawColumnOptions(rawOptionSource.value, key, alphabetical)
  const selected = new Set(values)
  const filters = { ...rawSettings.value.filters }
  if (available.length && available.every(value => selected.has(value))) delete filters[key]
  else filters[key] = [...values]
  return updateRawSettings({ filters })
}
function resetRawFilter(key) {
  if (key === 'relationship') {
    return setSelectedRelationships(selectedRelationshipsForOptions(relationshipOptions.value))
  }
  const filters = { ...rawSettings.value.filters }
  delete filters[key]
  return updateRawSettings({ filters })
}
function sortRawBy(key) {
  return updateRawSettings({ sort: nextAdvancedSort(rawSettings.value.sort, key) })
}
function resetRawFilters() {
  rawSettings.value = defaultRawSettings()
  writeBrowserSession(rawSettingsKey(), rawSettings.value)
  // The relationship column returns to its default too; this reloads page 1.
  return setSelectedRelationships(selectedRelationshipsForOptions(relationshipOptions.value))
}

/** What the current page was cut with, so a stage that makes more of the
 * settings usable knows whether the page has to be cut again. */
function rawAppliedKey() {
  const effective = rawEffectiveSettings.value
  if (!rawFilterRowById.value || (!Object.keys(effective.filters).length && !effective.sort)) return ''
  return JSON.stringify(effective)
}
function reapplyRawSettings() {
  if (viewMode.value !== 'expert' || showSummary.value) return
  if (rawAppliedKey() === lastRawAppliedKey) return
  pagination.value = { ...pagination.value, page: 1 }
  return loadBiologicalAssociations(1)
}

/**
 * Build the filter values for every record of the taxon, in two stages. Runs
 * in the background; a change of taxon or view stops it, and the next Raw
 * data load continues where it stopped.
 *
 * Every record, not the visible page: a filter or sort has to see all values,
 * or "Area = Germany" would only search the current page. This never delays
 * the first page (on screen first, ~16 s on Curculionoidea); it only decides
 * when the column filters become usable: names at ~18 s, then Area and
 * Citations at ~21 s (~48 s before 2026-12, when specimen localities came
 * from 297 per-OTU dwc.json inventories). Timeline and concurrency
 * measurements: readme.md, "Raw data".
 */
async function ensureRawFilterModel() {
  if (viewMode.value !== 'expert' || rawFilterBusy || rawFilterState.value === 'ready') return
  const rows = allAssociationRows.value
  if (!rows.length) return
  const token = rawFilterToken
  const isCurrent = () => token === rawFilterToken && viewMode.value === 'expert'
  rawFilterBusy = true
  try {
    if (!rawFilterModel.value) {
      rawFilterState.value = 'loading'
      const model = await loadRawFilterNames(rows, isCurrent)
      if (!model || !isCurrent()) return
      rawFilterModel.value = model
      rawFilterState.value = 'names'
      reapplyRawSettings()
    }
    rawFilterState.value = 'names'
    const ids = rows.map(row => row.id)
    const otuById = rawFilterModel.value.taxa.otuById
    // A kind that loaded before (this is a retry) is not asked for again.
    const metadata = kind => rawFilterLoaded[kind]
      ? Promise.resolve(rawFilterLoaded[kind])
      : loadAdvancedMetadata(ids, kind, makeAPIRequest, isCurrent, advancedSourceCache, METADATA_CONCURRENCY)
        .then(result => { if (result && isCurrent()) rawFilterLoaded[kind] = result; return result })
    let specimenGaps = 0
    const [distributions, citations, specimens] = await Promise.all([
      metadata('distributions'),
      metadata('citations'),
      // Both sides: the Area cell falls back to the locality of either
      // participant's specimen, the Citations cell to its collector. Exactly
      // those specimens, from /dwc_occurrences in batches of 50 ids, rather
      // than every OTU's whole dwc.json inventory (297 requests on
      // Curculionoidea, 2026-12). The names are already in otuById.
      // Specimens of inventories the visible pages already loaded, and on a
      // retry those the last load got, are not asked for again. A failed
      // batch only leaves its specimens blank, counted for the note.
      loadSpecimenDwc(rows, makeAPIRequest, isCurrent, {
        known: new Map([...inventoryDwcBySpecimen, ...rawFilterModel.value.taxa.dwcBySpecimen]),
        onError: error => {
          specimenGaps++
          reportLoadError(error, {
            view: 'raw', phase: 'column filters: specimen localities', route: '/dwc_occurrences'
          })
        }
      })
    ])
    if (!distributions || !citations || !specimens || !isCurrent()) return
    rawFilterModel.value = { ...rawFilterModel.value, taxa: { otuById, dwcBySpecimen: specimens } }
    rawFilterMetadata.value = { distributions, citations }
    rawFilterSpecimenGaps.value = specimenGaps
    rawFilterState.value = 'ready'
    reapplyRawSettings()
  } catch (error) {
    if (isCurrent()) {
      rawFilterState.value = 'error'
      reportLoadError(error, { view: 'raw', phase: 'column filters', route: '/asserted_distributions, /citations' })
      // (A failed /dwc_occurrences batch never lands here: see rawFilterSpecimenGaps.)
    }
  } finally {
    if (token === rawFilterToken) {
      rawFilterBusy = false
      // Interrupted by a switch of view: start again on the next visit.
      if (rawFilterState.value === 'loading') rawFilterState.value = 'idle'
    }
  }
}

function retryRawFilterModel() {
  rawFilterState.value = rawFilterModel.value ? 'names' : 'idle'
  rawFilterSpecimenGaps.value = 0
  return ensureRawFilterModel()
}

/**
 * Names of every participant, the way Advanced resolves them. No
 * classification walk: Raw data has no Family column (removed 2026-12-05), so
 * the index's own family is enough for the few names that need one to read.
 */
async function loadRawFilterNames(rows, isCurrent) {
  const ids = [...new Set(rows.flatMap(row => ['subject', 'object'].map(side => participantOtuId(row, side)))
    .filter(Boolean).map(String))]
  // Every OTU another view or page has already loaded is reused.
  const otuById = new Map([...standardTaxa.value.otuById, ...expertOtuById, ...advancedTaxa.value.otuById])
  const otus = await loadOtusByIds(ids.filter(id => !otuById.has(id)), makeAPIRequest, isCurrent, 3)
  if (!otus || !isCurrent()) return null
  otus.forEach(otu => otuById.set(String(otu.id), otu))
  if (!await resolveAcceptedNames(otuById, ids, makeAPIRequest, isCurrent) || !isCurrent()) return null
  return {
    rows: fillAssociationFamilies(rows, otuById, new Map(), rows),
    taxa: { otuById, dwcBySpecimen: new Map() },
    classification: new Map()
  }
}

function rawParticipantCopyText(row, side) {
  if (!row[side + 'SpecimenType']) return undefined
  return plainText(row[side + 'SpeciesHtml'])
    + ` (${row[side + 'SpecimenType']})`
}
function copyRawSelection(event) { copyTableSelection(event, rawTableRoot.value?.$el) }

const dwcPromiseCache = {} // keyed by otuId — used for OTU search locality
// Every specimen record of the inventories loaded so far, by specimenKey: the
// Raw data filters take these instead of asking /dwc_occurrences again
// (loadSpecimenDwc's `known`). Same DwcOccurrence rows either way.
const inventoryDwcBySpecimen = new Map()
// One membership answer per taxon and OTU, for the panel's lifetime: the same
// participants come back whenever a view reloads, and nomenclature does not
// change while a page is open.
const otuScopeMembership = new Map()
const expertOtuById = new Map()
const taxonomicFamilyCache = new Map()
const advancedClassificationCache = new Map()
const advancedSourceCache = new Map()
let advancedTaxaRequestId = 0
let groupSelectionToken = 0

function fetchDwcForOtu(otuId, errorSet = null) {
  if (!dwcPromiseCache[otuId]) {
    dwcPromiseCache[otuId] = makeAPIRequest
    .get(`/otus/${otuId}/inventory/dwc.json`)
    .then((r) => {
      if (!Array.isArray(r.data)) throw new Error('Expected a DwC record list')
      for (const record of r.data) {
        // dwc.json also carries AssertedDistribution rows; only specimens.
        const type = record.dwc_occurrence_object_type
        if (type !== 'CollectionObject' && type !== 'FieldOccurrence') continue
        inventoryDwcBySpecimen.set(specimenKey({ type, id: record.dwc_occurrence_object_id }), record)
      }
      return r.data
    })
  }
  return dwcPromiseCache[otuId].catch((error) => {
      delete dwcPromiseCache[otuId]
      if (errorSet) {
        errorSet.add(String(otuId))
        reportLoadError(error, {
          view: 'standard', phase: 'optional DwC inventory', route: '/otus/:id/inventory/dwc.json'
        })
      }
      return []
    })
}

// Only today's taxa (ts, 2026-12-05): a record whose name in current use lies
// outside this page's taxon -- entered under an old combination or a synonym
// TaxonWorks keeps below it (Phytonomus fasciculatus, now Brachypera
// (Antidonus) dauci, on Hypera), or brought in as a coordinate OTU -- belongs
// to the page of its current taxon, which reads it as well. A synonym's own
// page (no coordinatify) keeps what is recorded under its name. See
// currentNameScope.js. The scope is rebuilt per page; the TaxonName records it
// climbs through are shared with Advanced's classification walk.
let pageTaxonScope = null
function currentPageTaxonScope() {
  if (!coordinatify.value || props.taxon?.id == null) return null
  if (pageTaxonScope?.pageId !== String(props.taxon.id)) {
    pageTaxonScope = createTaxonScope(props.taxon, makeAPIRequest, advancedClassificationCache)
  }
  return pageTaxonScope
}

/** keepRowsWithinTaxon() for this page. A failed lookup keeps every row. */
async function keepWithinPageTaxon(rows, sides, otuById, isCurrent, view) {
  try {
    return await keepRowsWithinTaxon(rows, sides, otuById, currentPageTaxonScope(), isCurrent)
  } catch (error) {
    reportLoadError(error, { view, phase: 'current-name scope', route: '/taxon_names' })
    return rows
  }
}

function reportLoadError(error, context) {
  if (typeof __APP_ENV__ !== 'undefined' && __APP_ENV__.debug && typeof console !== 'undefined') {
    console.warn('[biological-associations]', {
      view: context.view,
      phase: context.phase,
      route: context.route,
      status: error?.response?.status || error?.status || null,
      message: error?.message || String(error)
    })
  }
}

async function fetchOtuScopeMembership(otuIds, taxonNameId, isCurrent) {
  const key = id => `${taxonNameId}:${id}`
  const unknown = otuIds.filter(id => !otuScopeMembership.has(key(id)))
  if (unknown.length) {
    // This page's own OTU rides along as the anchor the coordinate expansion
    // needs; it is the same for every batch, so the cache key stays the taxon.
    const inScope = await loadOtuScopeMembership(unknown, taxonNameId, makeAPIRequest, isCurrent,
      props.otuId ? [props.otuId] : [], { coordinatify: coordinatify.value })
    if (!inScope) return null
    unknown.forEach(id => otuScopeMembership.set(key(id), inScope.has(id)))
  }
  return new Set(otuIds.filter(id => otuScopeMembership.get(key(id))))
}

onMounted(() => {
  document.addEventListener('copy', copyRawSelection)
  restoreViewMode()
  watch(() => [props.taxonId, props.otuId], () => {
    ++loadRequestId
    summaryLoaded.value = false
    hasExcludedAssociations.value = false
    standardReady.value = false
    standardLoadState.value = 'idle'
    standardIndexComplete.value = false
    standardIndexError.value = ''
    advancedReady.value = false
    advancedLoadState.value = 'idle'
    advancedMetadataError.value = ''
    failedAdvancedCitation.value = null
    failedAdvancedMetadata.value = null
    advancedTaxaRequestId++
    advancedRows.value = []
    advancedTaxa.value = { otuById: new Map(), dwcBySpecimen: new Map() }
    advancedClassification.value = new Map()
    advancedCount.value = 0
    rawLoadState.value = 'idle'
    summaryAsSubjectRows.value = []
    summaryAsObjectRows.value = []
    selectedRelationships.value = []
    relationshipPreferences.value = readSessionRelationshipPreferences()
    standardTaxa.value = { otuById: new Map(), dwcBySpecimen: new Map() }
    selectedGroup.value = null
    forcedSummary.value = false
    biologicalAssociations.value = []
    pagination.value = { page: 1, per: rawPer.value, total: 0 }
    // Filter values belong to the taxon; the settings to the scope, restored
    // here rather than at setup because the server render has no storage.
    rawFilterToken++
    rawFilterBusy = false
    rawFilterModel.value = null
    rawFilterMetadata.value = {}
    rawFilterLoaded = {}
    rawFilterSpecimenGaps.value = 0
    rawFilterState.value = 'idle'
    lastRawAppliedKey = ''
    rawSettings.value = normalizeRawSettings(readBrowserSession(rawSettingsKey()))
    loadCurrentView()
  }, { immediate: true })
})
onBeforeUnmount(() => {
  document.removeEventListener('copy', copyRawSelection)
  ++loadRequestId
})

function setSelectedRelationships(selected) {
  selectedRelationships.value = selected
  relationshipPreferences.value = updateRelationshipPreferences(
    relationshipOptions.value,
    selected,
    { ...relationshipPreferences.value, ...readSessionRelationshipPreferences() }
  )
  writeSessionRelationshipPreferences(relationshipPreferences.value)
  selectedGroup.value = null
  forcedSummary.value = false
  return refreshExpertRelationships()
}

function refreshExpertRelationships() {
  if (viewMode.value !== 'expert') return
  // A drilled-down group's ids were calculated for the previous selection.
  // Return to the complete taxon scope before applying the new server filter.
  selectedGroup.value = null
  forcedSummary.value = false
  biologicalAssociations.value = []
  pagination.value = { page: 1, per: rawPer.value, total: 0 }
  return loadCurrentView()
}

/**
 * Restoring the saved view belongs on mount, not in the ref's initial value:
 * the server renders this panel too, and it has no browser storage to read.
 * Starting both renders in the default view (Raw data, DEFAULT_VIEW_MODE)
 * keeps hydration in step, and the mount below switches the view before the
 * first request goes out, so a restored Advanced or Field Assistant does not
 * load the default view's data first.
 */
function restoreViewMode() {
  viewMode.value = readViewMode()
  rawPer.value = readRawPerPage(props.per)
  pagination.value = { ...pagination.value, per: rawPer.value }
}

/**
 * Change Raw data's page size and keep the first visible record in view, as
 * Advanced does: record 51 at 50 per page is on page 1 at 100 per page.
 */
function setRawPerPage(per) {
  if (!RAW_PAGE_SIZES.includes(per) || per === pagination.value.per) return
  const firstRecord = (pagination.value.page - 1) * pagination.value.per
  rawPer.value = per
  writeRawPerPage(per)
  pagination.value = { ...pagination.value, per, page: Math.floor(firstRecord / per) + 1 }
  return loadBiologicalAssociations(pagination.value.page)
}

function setViewMode(mode) {
  if (viewMode.value === mode) return
  viewMode.value = mode
  writeViewMode(mode)
  selectedGroup.value = null
  forcedSummary.value = false
  pagination.value = { page: 1, per: rawPer.value, total: 0 }
  activeCitation.value = null
  advancedMetadataError.value = ''
  failedAdvancedCitation.value = null
  failedAdvancedMetadata.value = null
  viewer.images = []
  rawLoadState.value = 'idle'
  return loadCurrentView()
}

async function loadCurrentView() {
  ++loadRequestId
  isLoading.value = false
  loadError.value = ''
  if (viewMode.value === 'standard') {
    await loadStandardView()
    return
  }
  if (viewMode.value === 'advanced') {
    await loadAdvancedView()
    return
  }

  // The basic indices supply the complete relationship option list. Loading
  // them before Expert details also keeps its server-side pagination exact.
  if (!summaryLoaded.value) {
    const summaryRequestId = loadRequestId + 1
    await loadSummary()
    if (summaryRequestId !== loadRequestId || !summaryLoaded.value || viewMode.value !== 'expert') return
  }

  if (!showSummary.value) {
    const requestId = loadRequestId + 1
    await loadBiologicalAssociations(pagination.value.page)
    if (requestId !== loadRequestId) return
    // The user may have changed mode or opened a group while details loaded.
    if (viewMode.value === 'expert' && !selectedGroup.value && pagination.value.total > props.collapseThreshold) {
      forcedSummary.value = true
      await loadSummary()
    }
    // The page is on screen; prepare the column filters behind it.
    if (viewMode.value === 'expert' && !showSummary.value) void ensureRawFilterModel()
  }
}

/**
 * TaxonWorks' OTU query includes determinations, descendants and all
 * nomenclatural coordinates. Read all index pages before aggregating, so a
 * species or synonym cannot disappear at a page boundary. Standard and Expert
 * summaries share the same index data, and the two directional reads beside it
 * say which side of each association this taxon is on.
 */
async function ensureSummary(requestId) {
  if (summaryLoaded.value) {
    return {
      asSubject: summaryAsSubjectRows.value,
      asObject: summaryAsObjectRows.value,
      otuById: standardTaxa.value.otuById,
      hasExcluded: hasExcludedAssociations.value
    }
  }
  const taxonId = props.taxonId
  const isCurrent = () => requestId === loadRequestId
  const indexes = await loadSummaryIndexes(
    taxonId,
    makeAPIRequest,
    isCurrent,
    // The index is the summary's own data, so read it in as few requests as the
    // server allows: every extra page is a round trip before anything appears.
    STANDARD_SUMMARY_PAGE_SIZE,
    // Surface a degraded index instead of dropping the whole summary: the rows
    // that were read are still shown, with the warning line and its Retry.
    issue => { if (isCurrent()) standardIndexError.value = issue },
    { coordinatify: coordinatify.value }
  )
  if (!indexes || !isCurrent()) return null
  const { rows, subjectIds, objectIds } = indexes
  const otuById = new Map(standardTaxa.value.otuById)
  const participantIds = list => [...new Set(list
    .flatMap(row => ['subject', 'object'].map(side => participantOtuId(row, side)))
    .filter(Boolean).map(String))]
  const ids = participantIds(rows)
  // Two questions about the same index, neither needing the other's answer:
  // which side the handful of rows the directional reads left over belong to,
  // and which participants carry a name. The leftovers follow from the index
  // alone, so they can be asked about before the names are in.
  const unresolved = unresolvedDirectionRows(rows, subjectIds, objectIds)
  const [otuScope, otus] = await Promise.all([
    fetchOtuScopeMembership(participantIds(unresolved), taxonId, isCurrent),
    loadOtusByIds(ids.filter(id => !otuById.has(id)), makeAPIRequest, isCurrent, 3)
  ])
  if (!otuScope || !otus || !isCurrent()) return null
  otus.forEach(otu => otuById.set(String(otu.id), otu))
  const namedRows = rows.filter(row => associationHasTaxonNames(row, otuById))
  const split = splitAssociationsByDirection(namedRows, subjectIds, objectIds, otuScope)
  // Only today's taxa: each side is judged by the participant that is this
  // taxon on it (the subject of asSubject, the object of asObject).
  const asSubject = await keepWithinPageTaxon(split.asSubject, ['subject'], otuById, isCurrent, 'raw')
  if (!asSubject || !isCurrent()) return null
  const asObject = await keepWithinPageTaxon(split.asObject, ['object'], otuById, isCurrent, 'raw')
  if (!asObject || !isCurrent()) return null
  const outside = split.asSubject.length - asSubject.length + split.asObject.length - asObject.length
  return { asSubject, asObject, otuById, hasExcluded: namedRows.length !== rows.length || outside > 0 }
}

async function loadSummary() {
  const requestId = ++loadRequestId
  isLoading.value = true
  rawLoadState.value = 'loading'
  try {
    const result = await ensureSummary(requestId)
    if (!result || requestId !== loadRequestId) return
    summaryAsSubjectRows.value = result.asSubject
    summaryAsObjectRows.value = result.asObject
    standardTaxa.value = { ...standardTaxa.value, otuById: result.otuById }
    hasExcludedAssociations.value = result.hasExcluded
    selectedRelationships.value = selectedRelationshipsForOptions(
      relationshipOptions.value,
      relationshipPreferences.value
    )
    summaryLoaded.value = true
    rawLoadState.value = 'ready'
  } catch (error) {
    if (requestId !== loadRequestId) return
    summaryAsSubjectRows.value = []
    summaryAsObjectRows.value = []
    summaryLoaded.value = false
    rawLoadState.value = 'error'
    loadError.value = 'The association summary could not be loaded.'
    reportLoadError(error, { view: 'raw', phase: 'summary index', route: '/biological_associations/basic' })
  } finally {
    if (requestId === loadRequestId) isLoading.value = false
  }
}

async function loadStandardView() {
  const requestId = ++loadRequestId
  const isCurrent = () => requestId === loadRequestId && viewMode.value === 'standard'
  if (standardReady.value && standardLoadState.value === 'ready') return
  isLoading.value = true
  standardLoadState.value = 'loading'
  standardIndexComplete.value = false
  standardIndexError.value = ''
  standardReady.value = false
  // The two row refs are not cleared here. On a flat rank they are
  // ensureSummary's own cache, so emptying them first made it hand back two
  // empty lists: after a visit to Raw data, which is what fills them, the
  // Field Assistant then said "No records found." for a taxon the index does
  // hold. standardReady above already hides the table while this runs, and a
  // change of taxon clears both refs in its own watcher.
  try {
    let result = isFlatRank.value
      ? await ensureSummary(requestId)
      : await loadDirectionalStandardSummary(props.taxonId, makeAPIRequest, isCurrent, undefined,
        issue => { if (isCurrent()) standardIndexError.value = issue })
    if (!result || !isCurrent()) return

    const standardDwcErrors = new Set()
    const data = await loadStandardTaxa(
      result.asSubject,
      result.asObject,
      makeAPIRequest,
      otuId => fetchDwcForOtu(otuId, standardDwcErrors),
      isCurrent,
      result.otuById || standardTaxa.value.otuById
    )
    if (!data || !isCurrent()) return
    if (standardDwcErrors.size) {
      standardIndexError.value = 'Some specimen details could not be loaded.'
    }
    // Only today's taxa. ensureSummary (flat ranks) has done this already; the
    // directional summary of a collapsed rank has not.
    if (!isFlatRank.value) {
      const asSubject = await keepWithinPageTaxon(result.asSubject, ['subject'], data.otuById, isCurrent, 'standard')
      if (!asSubject || !isCurrent()) return
      const asObject = await keepWithinPageTaxon(result.asObject, ['object'], data.otuById, isCurrent, 'standard')
      if (!asObject || !isCurrent()) return
      result = { ...result, asSubject, asObject }
    }

    const allRows = [...new Map([
      ...result.asSubject,
      ...result.asObject
    ].map(row => [String(row.id), row])).values()]
    let preparedRows = allRows
    try {
      // Family completion is useful but not required for a valid Basic index.
      // Keep the complete index visible if an optional ancestry lookup fails.
      const filled = await enrichAssociationFamilies(
        allRows,
        makeAPIRequest,
        data.otuById,
        taxonomicFamilyCache,
        allRows,
        isCurrent
      )
      if (filled) preparedRows = filled
      else if (isCurrent()) standardIndexError.value = 'Some family details could not be loaded.'
    } catch (error) {
      if (isCurrent()) {
        standardIndexError.value = 'Some family details could not be loaded.'
        reportLoadError(error, { view: 'standard', phase: 'optional classification', route: '/taxon_names' })
      }
    }
    if (!isCurrent()) return

    const byId = new Map(preparedRows.map(row => [String(row.id), row]))
    const asSubject = result.asSubject.map(row => byId.get(String(row.id)) || row)
    const asObject = result.asObject.map(row => byId.get(String(row.id)) || row)
    summaryAsSubjectRows.value = asSubject
    summaryAsObjectRows.value = asObject
    standardTaxa.value = data
    hasExcludedAssociations.value = result.hasExcluded || false
    selectedRelationships.value = selectedRelationshipsForOptions(
      relationshipOptions.value,
      relationshipPreferences.value
    )
    standardIndexComplete.value = true
    standardReady.value = true
    standardLoadState.value = 'ready'
  } catch (error) {
    if (isCurrent()) {
      standardReady.value = false
      standardLoadState.value = 'error'
      standardTaxa.value = { otuById: new Map(), dwcBySpecimen: new Map() }
      loadError.value = 'The standard view could not be loaded completely.'
      reportLoadError(error, { view: 'standard', phase: 'primary index', route: '/biological_associations/basic' })
    }
  } finally {
    if (isCurrent()) {
      isLoading.value = false
      if (standardLoadState.value === 'loading') standardLoadState.value = 'error'
    }
  }
}

function retryStandardView() {
  standardReady.value = false
  standardLoadState.value = 'idle'
  standardIndexError.value = ''
  loadError.value = ''
  return loadStandardView()
}

async function loadAdvancedView() {
  if (advancedReady.value && advancedLoadState.value === 'ready') return
  await loadAdvancedRows()
}

/**
 * Load Advanced from the cheap, precomputed /basic index -- but the whole
 * taxon, not one page of it. Filtering and sorting are client-side and have to
 * see every record, so every record has to be here. Species pages keep the old
 * current-OTU scope; higher-rank pages use the same TaxonName descendant scope
 * as Standard, otherwise a tribe/family OTU has no rows of its own even though
 * its descendants do.
 *
 * Nothing is published until names and families are complete: the table
 * appears finished rather than rewriting its own cells while being read.
 */
async function loadAdvancedRows() {
  if (viewMode.value !== 'advanced') return
  const requestId = ++loadRequestId
  const isCurrent = () => requestId === loadRequestId && viewMode.value === 'advanced'
  // VSpinner is an opaque overlay across the whole card, so only raise it while
  // there is nothing to cover -- the first build of the view. Switching back to
  // a loaded Advanced view costs nothing and must not blank the card.
  if (!advancedReady.value) isLoading.value = true
  advancedLoadState.value = 'loading'
  advancedMetadataError.value = ''
  failedAdvancedCitation.value = null
  // Keep the table mounted and keep showing the previous rows while the next
  // taxon loads. Clearing `advancedReady` here unmounts AdvancedAssociationsTable
  // (v-if) and loses the settings the remounted instance would have to rebuild.
  // `advancedLoadState` is what signals loading; the taxon watcher still resets
  // rows on a real change.
  loadError.value = ''
  try {
    const expand = coordinatify.value ? { 'otu_query[coordinatify]': true } : {}
    const scope = isSpeciesRankPage.value
      ? { ...expand, 'otu_query[otu_id][]': props.otuId }
      : {
          ...expand,
          'otu_query[taxon_name_id][]': props.taxonId,
          'otu_query[descendants]': true
        }
    const data = await fetchAllAssociationPages(
      (page, per) => {
        const request = () => makeAPIRequest.get('/biological_associations/basic', {
          params: { ...scope, per, page, extend: legacyBasicExtend }
        })
        // The package's request store expects one axios response per panel and
        // uses it for the panel's own data map, so only the first page is
        // registered there.
        return page === 1
          ? useOtuPageRequest('panel:biological-associations-v2', request)
          : request()
      },
      isCurrent,
      row => row.id,
      STANDARD_SUMMARY_PAGE_SIZE,
      // Keep the first anomaly: it is the one that explains the rest.
      issue => { if (isCurrent() && !advancedMetadataError.value) advancedMetadataError.value = issue },
      ADVANCED_MAX_ROWS
    )
    if (!data || !isCurrent()) return
    if (advancedMetadataError.value) failedAdvancedMetadata.value = {}

    const otuIds = [...new Set(data.flatMap(row =>
      ['subject', 'object'].map(side => participantOtuId(row, side))
    ).filter(Boolean).map(String))]
    // Both enrichments are on the critical path on purpose. The OTUs carry the
    // accepted TaxonName the table shows as the name in current use, and the
    // classification supplies the Family the index leaves empty for most
    // plants -- a table without them would rewrite half its cells a moment
    // later.
    let rows = data
    if (otuIds.length) {
      try {
        const taxa = await loadAdvancedTaxa(otuIds)
        if (!taxa || !isCurrent()) return
        const classification = await loadAdvancedClassificationFor(data, taxa.otuById, isCurrent)
        if (!classification || !isCurrent()) return
        advancedClassification.value = classification
        // The index is not consistent about `family`: the same OTU can carry
        // one on one record and none on the next. Copy it across before
        // falling back to ancestry, which is the only thing an OTU without a
        // TaxonName has left. Pure, so it costs nothing.
        rows = fillAssociationFamilies(data, taxa.otuById, new Map(), data)
        // Only today's taxa, as in Raw data and the Field Assistant. The index
        // does not say which side is this taxon, so a record stays when either
        // participant is within it; the object is only looked up where the
        // subject is not.
        const scoped = await keepWithinPageTaxon(rows, ['subject', 'object'], taxa.otuById, isCurrent, 'advanced')
        if (!scoped || !isCurrent()) return
        rows = scoped
      } catch (metadataError) {
        if (isCurrent()) {
          advancedMetadataError.value = 'Some taxonomy could not be loaded.'
          failedAdvancedMetadata.value = {}
          reportLoadError(metadataError, { view: 'advanced', phase: 'taxonomy', route: '/otus' })
        }
      }
    }
    if (!isCurrent()) return
    advancedRows.value = rows
    advancedReady.value = true
    advancedLoadState.value = 'ready'
  } catch (error) {
    if (requestId === loadRequestId) {
      advancedReady.value = false
      advancedLoadState.value = 'error'
      loadError.value = 'The advanced view could not be loaded completely.'
      reportLoadError(error, { view: 'advanced', phase: 'primary index', route: '/biological_associations/basic' })
    }
  } finally {
    if (requestId === loadRequestId) isLoading.value = false
  }
}

/**
 * Resolve Family (and Subfamily/Tribe when those columns are in play) through
 * one batched walk up the parent chain, sharing ancestors between rows.
 * The per-name `/taxon_names/:id?extend[]=ancestor_ids` lookup that Standard
 * still uses costs one request per name -- measured 1061 names on the project
 * root -- which a complete Advanced view cannot afford.
 */
async function loadAdvancedClassificationFor(rows, otuById, isCurrent) {
  const wanted = new Map()
  for (const row of rows) {
    for (const side of ['subject', 'object']) {
      const otuId = participantOtuId(row, side)
      const otu = otuId && otuById.get(String(otuId))
      if (otu) wanted.set(String(otuId), otu)
    }
  }
  // The walk shares every ancestor between rows, so covering all names rather
  // than only the ones missing a family costs a handful of extra requests --
  // and it means switching the Subfamily or Tribe column on afterwards needs
  // no further loading at all.
  if (!wanted.size) return advancedClassification.value
  return loadAdvancedClassification(wanted, makeAPIRequest, advancedClassificationCache, isCurrent)
}

/** Load the OTUs the Advanced rows refer to, skipping the ones already held. */
async function loadAdvancedTaxa(ids) {
  if (viewMode.value !== 'advanced') return null
  const requestId = ++advancedTaxaRequestId
  const wanted = [...new Set(ids.map(String))]
  const missing = wanted.filter(id => !advancedTaxa.value.otuById.has(id))
  if (!missing.length) return advancedTaxa.value

  const isCurrent = () => requestId === advancedTaxaRequestId && viewMode.value === 'advanced'
  try {
    const otus = await loadOtusByIds(missing, makeAPIRequest, isCurrent, 3)
    if (!otus || !isCurrent()) return null
    const otuById = new Map(advancedTaxa.value.otuById)
    for (const otu of otus) otuById.set(String(otu.id), otu)
    // The same resolution every view runs, so an OTU filed under an older name
    // still shows the name in current use and links to the right OTU page.
    if (!await resolveAcceptedNames(otuById, wanted, makeAPIRequest, isCurrent)) return null
    if (!isCurrent()) return null
    advancedTaxa.value = { ...advancedTaxa.value, otuById }
    return advancedTaxa.value
  } catch (error) {
    reportLoadError(error, { view: 'advanced', phase: 'current-page taxonomy', route: '/otus' })
    throw error
  }
}

async function loadAdvancedImages(ids) {
  const requestId = loadRequestId
  const result = new Map()
  if (!ids.length) return result
  try {
    const { data } = await makeAPIRequest.get('/depictions/gallery', {
      params: {
        depiction_object_type: ['BiologicalAssociation'],
        depiction_object_id: ids,
        per: 200
      }
    })
    if (requestId !== loadRequestId) return result
    for (const depiction of data || []) {
      const image = makeGalleryImage(depiction)
      const id = String(depiction.depiction_object_id)
      if (!result.has(id)) result.set(id, [])
      result.get(id).push(image)
    }
  } catch (error) {
    reportLoadError(error, { view: 'advanced', phase: 'images', route: '/depictions/gallery' })
    throw error
  }
  return result
}

async function showAdvancedCitations({ associationId, citationId, full = '' }) {
  const requestId = loadRequestId
  advancedMetadataError.value = ''
  failedAdvancedCitation.value = { associationId, citationId, full }
  // The source lookup already carries the rendered reference, so the usual
  // case opens without a request at all.
  if (full) {
    activeCitation.value = { id: citationId, full }
    failedAdvancedCitation.value = null
    return
  }
  try {
    const citations = await fetchLegacyCitations(associationId, requestId)
    if (requestId !== loadRequestId || viewMode.value !== 'advanced') return
    const entries = citations.get(associationId) || []
    // The table's fallback button carries no citation id — it renders the
    // /basic summary string rather than an individual reference. Show the
    // record just fetched instead of letting a String(null) lookup miss and
    // falling through to the summary rows, which are empty when Advanced was
    // opened directly.
    const match = citationId == null
      ? null
      : entries.find(entry => String(entry.id) === String(citationId))
    activeCitation.value = match || entries[0]
      || { full: allAssociationRows.value.find(row => row.id === associationId)?.citations || '' }
  } catch (error) {
    if (requestId === loadRequestId) {
      advancedMetadataError.value = 'The references could not be loaded.'
      reportLoadError(error, { view: 'advanced', phase: 'citation', route: '/citations' })
    }
  }
}

function retryAdvancedMetadata() {
  if (failedAdvancedCitation.value) return showAdvancedCitations(failedAdvancedCitation.value)
  if (failedAdvancedMetadata.value) return loadAdvancedRows()
}

/** The old citation modal fetched one association lazily, with scalar object
 * parameters and both source/citation-topic extensions. */
async function fetchLegacyCitations(associationId, requestId) {
  const params = new URLSearchParams()
  params.set('citation_object_id', associationId)
  params.set('citation_object_type', 'BiologicalAssociation')
  params.append('extend[]', 'source')
  params.append('extend[]', 'citation_topics')
  const citations = await fetchMetadata(`/citations?${params.toString()}`, requestId)
  const result = new Map([[associationId, []]])
  for (const cit of citations) {
    result.get(associationId).push({
      id: cit.id,
      short: cit.citation_source_body || '',
      full: cit.source?.cached || cit.citation_source_body || ''
    })
  }
  return result
}

async function showStandardRecords(group) {
  // A drilldown is a round trip -- its back button returns to the Field
  // Assistant -- so it opens Raw data without saving it as the chosen view.
  viewMode.value = 'expert'
  return selectGroup({ ...group, key: group.name, detailKey: group.key, fromStandard: true })
}

async function selectGroup(group) {
  const selectionToken = ++groupSelectionToken
  loadError.value = ''
  // Vue wraps objects stored in a ref in a reactive proxy. Comparing the
  // stored object with the argument by identity therefore rejects a valid
  // selection before the Raw request starts. A scalar token is stable across
  // that proxy conversion and also lets a newer click supersede an older one.
  selectedGroup.value = { ...group, ids: [...(group.ids || [])] }
  pagination.value = { page: 1, per: rawPer.value, total: group.count }
  if (selectionToken !== groupSelectionToken) return
  const refreshed = group.detailKey
    ? [...standardAsSubject.value, ...standardAsObject.value]
      .find(candidate => candidate.key === group.detailKey)
    : null
  if (refreshed) {
    selectedGroup.value = { ...group, ...refreshed, key: group.key }
    pagination.value = { page: 1, per: rawPer.value, total: refreshed.count }
  }
  if (selectionToken !== groupSelectionToken) return
  return loadBiologicalAssociations(1)
}

function clearGroupSelection() {
  ++groupSelectionToken
  const fromStandard = selectedGroup.value?.fromStandard
  ++loadRequestId
  selectedGroup.value = null
  biologicalAssociations.value = []
  if (fromStandard) viewMode.value = 'standard'
  loadCurrentView()
}

function makeGalleryImage(depiction) {
  const image = depiction.image || {}
  const original = image.original || (image.original_png && typeof __APP_ENV__ !== 'undefined'
    ? `${__APP_ENV__.url}/${image.original_png.substring(8)}?project_token=${__APP_ENV__.project_token}`
    : image.original_png)
  return {
    id: image.id,
    thumb: image.thumb,
    original,
    medium: image.medium,
    attribution: { label: depiction.attribution?.label || '' },
    source: { label: '' },
    // A BA plate is not an Otu/CO/FO depiction — hand the label + caption to
    // ImageLightbox as real fields (it shows label bold, caption beneath).
    // The old shape faked depictions:[{label: figure_label}], which the shared
    // lightbox would have run through its taxon-name parser.
    figure_label: depiction.figure_label || '',
    caption: depiction.caption || '',
    depictions: [],
    _associationId: depiction.depiction_object_id
  }
}

async function fetchMetadata(url, requestId) {
  return await fetchAllAssociationPages(
    (page, per) => makeAPIRequest.get(url, { params: { page, per } }),
    () => requestId === loadRequestId,
    // Gallery responses can omit a top-level id. Keep distinct depictions
    // of the same image rather than collapsing them by image id.
    row => row.id ?? row.depiction_id ?? JSON.stringify(row)
  ) || []
}

/** Entries share one shape with the Advanced producers -- { id, short, full }.
 * `full` is what the ReferenceModal binding reads; a second key name here left
 * the Raw data modal empty. */
async function fetchCitations(associationIds, requestId) {
  if (!associationIds.length) return new Map()

  const citParams = new URLSearchParams()
  citParams.append('citation_object_type', 'BiologicalAssociation')
  citParams.append('extend[]', 'source')
  associationIds.forEach((id) => citParams.append('citation_object_id[]', id))

  const citations = await fetchMetadata(`/citations?${citParams.toString()}`, requestId)

  const result = new Map()
  for (const cit of citations) {
    const entry = {
      id: cit.id,
      short: shortCitation(stripHtml(cit.citation_source_body || '')),
      full: cit.source?.cached || cit.citation_source_body || ''
    }
    if (!result.has(cit.citation_object_id)) result.set(cit.citation_object_id, [])
    result.get(cit.citation_object_id).push(entry)
  }
  return result
}

async function fetchDistributions(associationIds, requestId) {
  if (!associationIds.length) return new Map()

  const params = new URLSearchParams()
  associationIds.forEach((id) => params.append('biological_association_id[]', id))
  const data = await fetchMetadata(`/asserted_distributions?${params.toString()}`, requestId)

  const result = new Map()
  for (const dist of data) {
    const baId = dist.asserted_distribution_object_id
    const entry = {
      id: dist.id,
      area: areaLabel(dist.asserted_distribution_shape),
      isAbsent: !!dist.is_absent
    }
    if (!result.has(baId)) result.set(baId, [])
    result.get(baId).push(entry)
  }
  return result
}

/**
 * Query-string prefix scoping the request to either the taxon (default) or
 * a specific group's association ids (once drilled in from the summary).
 * Built as a literal query string, not an axios params object — id lists
 * need repeated `biological_association_id[]=` entries the same way every
 * other multi-id filter in this file does (see fetchDistributions etc.), which
 * an object passed to axios `params` isn't guaranteed to serialize as.
 */
function scopeQueryString(relationshipIds = null) {
  const params = new URLSearchParams()
  if (selectedGroup.value) {
    selectedGroup.value.ids.forEach((id) => params.append('biological_association_id[]', id))
  } else {
    if (coordinatify.value) params.append('otu_query[coordinatify]', 'true')
    params.append('otu_query[taxon_name_id][]', props.taxonId)
    params.append('otu_query[descendants]', 'true')
  }
  relationshipIds?.forEach((id) => params.append('biological_relationship_id[]', id))
  return params.toString()
}

async function ensureRelationshipIds(requestId) {
  if (relationshipIdsLoaded.value) return true
  const isCurrent = () => requestId === loadRequestId
  const relationships = await fetchAllAssociationPages(
    (page, per) => makeAPIRequest.get('/biological_relationships', {
      params: { page, per }
    }),
    isCurrent
  )
  if (!relationships || !isCurrent()) return false
  relationshipIdsByName.value = indexRelationshipIds(relationships)
  relationshipIdsLoaded.value = true
  return true
}

/**
 * Fetches the same page from /biological_associations/basic (same scope/
 * page/per params, so it lines up 1:1 with the full-endpoint page by id).
 * Reads from biological_association_indices — cheap even at large per,
 * unlike extend[]=taxonomy on the live model. Returns Map<associationId, basicRow>.
 */
async function fetchBasic(url, params) {
  const response = await makeAPIRequest.get(url, { params })
  const { data } = validateAssociationPage(response, params.page, row => row.id)
  return new Map(data.map((row) => [row.id, row]))
}

async function enrichExpertFamilies(basicMap, requestId) {
  const isCurrent = () => requestId === loadRequestId
  const familyRows = [
    ...summaryAsSubjectRows.value,
    ...summaryAsObjectRows.value
  ]
  const otuById = new Map([
    ...standardTaxa.value.otuById,
    ...expertOtuById
  ])
  if (props.otu?.id) {
    otuById.set(String(props.otu.id), {
      ...props.otu,
      taxon_name: props.otu.taxon_name || (props.otu.taxon_name_id ? props.taxon : null)
    })
  }

  let rows
  try {
    rows = await enrichAssociationFamilies(
      [...basicMap.values()], makeAPIRequest, otuById, taxonomicFamilyCache,
      familyRows, isCurrent
    )
  } catch (error) {
    // Raw data can still use the Basic rows when optional ancestry completion
    // is unavailable; only the Standard summary treats this as a warning at
    // its own transaction boundary.
    reportLoadError(error, { view: 'raw', phase: 'optional classification', route: '/taxon_names' })
    return basicMap
  }
  if (!rows || !isCurrent()) return null

  // Raw data shows the name as recorded, so this does not replace anything --
  // it supplies the accepted name the label cell prints after it, and the OTU
  // that link points at. Costs nothing on a page without synonyms.
  try {
    if (!await resolveAcceptedNames(otuById, [...otuById.keys()], makeAPIRequest, isCurrent)) return null
  } catch (error) {
    // Same boundary as the classification above: a record still reads correctly
    // under the name it was entered with, so Raw data renders without this.
    reportLoadError(error, { view: 'raw', phase: 'optional accepted names', route: '/otus' })
  }
  if (!isCurrent()) return null

  for (const [id, otu] of otuById) expertOtuById.set(id, otu)
  return new Map(rows.map(row => [row.id, row]))
}

// Guards against a slow request finishing after a newer one (e.g. switching
// summary groups faster than the previous group's fetch resolves) and
// overwriting fresher results with stale ones.
let loadRequestId = 0

async function loadBiologicalAssociations(page = 1) {
  const requestId = ++loadRequestId
  isLoading.value = true
  rawLoadState.value = 'loading'
  biologicalAssociations.value = []
  loadError.value = ''

  try {
    let scope
    let visibleTotal = null
    let requestPage = page
    let pageIds = null
    // The same strategy as Advanced: the whole /basic index of the taxon is
    // already in hand (loadCurrentView reads it before any details, and a
    // Field Assistant drilldown brings it along), so paging, the relationship
    // filter and the summary groups are worked out on those rows in the
    // browser. The expensive full endpoint is then asked only for the ids of
    // the one visible page -- never for a taxon-wide, descendant-expanded
    // query -- so a family or the project root costs the same per page as a
    // species. It also keeps Raw data's count equal to the Field Assistant's:
    // both drop the same unnamed OTUs.
    const indexInHand = summaryLoaded.value || allAssociationRows.value.length > 0
    if (indexInHand) {
      // The relationship selection (or the drilldown's records) first --
      // rawCandidateRows, the same rows the filter menus offer their terms
      // from. Then the column filters and the sort act here, on every record,
      // before the page is cut (filter() and arrange(), then slice()). Until
      // the filter values are loaded the index order stands and nothing is
      // filtered.
      const eligible = filterAndSortRawRows(
        rawCandidateRows.value,
        rawFilterRowById.value,
        rawEffectiveSettings.value,
        { applyFilters: !selectedGroup.value?.fromStandard }
      )
      lastRawAppliedKey = rawAppliedKey()
      visibleTotal = eligible.length
      if (!visibleTotal) {
        pagination.value = { page: 1, per: pagination.value.per, total: 0 }
        rawLoadState.value = 'ready'
        return
      }
      page = Math.min(page, Math.ceil(visibleTotal / pagination.value.per))
      pageIds = eligible
        .slice((page - 1) * pagination.value.per, page * pagination.value.per)
        .map(row => row.id)
      const query = new URLSearchParams()
      pageIds.forEach(id => query.append('biological_association_id[]', id))
      scope = query.toString()
      requestPage = 1
    } else {
      // Fallback without the index: let TaxonWorks scope, filter and page.
      // The full endpoint filters by relationship id, while /basic exposes
      // the human-readable names used by the dropdown, so resolve that
      // mapping once per panel instance.
      const filterRelationships = !selectedGroup.value?.fromStandard
        && relationshipOptions.value.length > 0
        && selectedRelationships.value.length < relationshipOptions.value.length
      let relationshipIds = null
      if (filterRelationships) {
        if (!await ensureRelationshipIds(requestId)) return
        relationshipIds = relationshipIdsForSelection(
          selectedRelationships.value,
          relationshipIdsByName.value
        )
        if (!relationshipIds.length) {
          pagination.value = { page: 1, per: rawPer.value, total: 0 }
          rawLoadState.value = 'ready'
          return
        }
      }
      scope = scopeQueryString(relationshipIds)
    }
    const params = { per: pagination.value.per, page: requestPage }
    const response = await useOtuPageRequest(
      'panel:biological-associations-v2',
      () => makeAPIRequest.get(`/biological_associations?${scope}`, {
        params: { ...params, extend: fullExtend }
      })
    )
    const validated = validateAssociationPage(response, requestPage, row => row.id)
    // An id query comes back in TaxonWorks' own order; keep the index order
    // the page was cut from, so records do not move between pages.
    const data = pageIds
      ? [...validated.data].sort((x, y) => pageIds.indexOf(x.id) - pageIds.indexOf(y.id))
      : validated.data

    if (requestId !== loadRequestId) return
    const associationIds = data.map((d) => d.id)

    // No depictions: Raw data has no Depictions column (removed 2026-12-05),
    // so their three requests are not made. Advanced loads its own on demand.
    const [distributionsMap, citationsMap, rawBasicMap] = await Promise.all([
      fetchDistributions(associationIds, requestId),
      fetchCitations(associationIds, requestId),
      fetchBasic(`/biological_associations/basic?${scope}`, params)
    ])

    if (requestId !== loadRequestId) return
    const basicMap = await enrichExpertFamilies(rawBasicMap, requestId)
    if (!basicMap || requestId !== loadRequestId) return

    // Pre-fetch DWC records for CO/FO subjects/objects (grouped by OTU to
    // avoid duplicate fetches). Supplies both the locality shown in the Area
    // column and the name (scientificName, authorship included) used for the
    // label cell. DWC gives the valid name; for a determination under a synonym
    // makeBiologicalAssociation shows the recorded name instead.
    const specimensByOtuId = new Map()
    for (const item of data) {
      const basic = basicMap.get(item.id)
      if (!basic) continue
      for (const [entity, otuId] of [
        [item.subject, basic.subject_otu_id],
        [item.object, basic.object_otu_id]
      ]) {
        const specimen = resolveSpecimenRef(entity)
        if (!specimen || !otuId) continue
        if (!specimensByOtuId.has(otuId)) specimensByOtuId.set(otuId, [])
        specimensByOtuId.get(otuId).push(specimen)
      }
    }
    const localityByCoId = new Map()
    await Promise.all(
      [...specimensByOtuId.entries()].map(async ([otuId, specimens]) => {
        const records = await fetchDwcForOtu(otuId)
        for (const specimen of specimens) {
          // dwc.json also carries AssertedDistribution rows and could hold a
          // CO and FO sharing a numeric id — match on both id and type.
          const record = records.find(
            (r) =>
              r.dwc_occurrence_object_id === specimen.id &&
              r.dwc_occurrence_object_type === specimen.type
          )
          if (!record) continue
          const parts = [record.country, record.stateProvince, record.county].filter(Boolean)
          const lat = record.decimalLatitude  ? Number(record.decimalLatitude)  : null
          const lon = record.decimalLongitude ? Number(record.decimalLongitude) : null
          const scientificName = record.scientificName || null
          if (parts.length || (lat && lon) || record.recordedBy || scientificName || record.family) {
            localityByCoId.set(specimenKey(specimen), {
              text: parts.join(': '),
              lat,
              lon,
              recordedBy: record.recordedBy || null,
              scientificName,
              family: record.family || null
            })
          }
        }
      })
    )

    // Name + link target of every participant that is an OTU, from the OTU
    // records already loaded for this page where there is one.
    const otuLinkByOtuId = await resolveOtuLinks(
      data.flatMap((item) => [item.subject, item.object])
        .filter((e) => e?.base_class === 'Otu')
        .map((e) => expertOtuById.get(String(e.id)) || e)
    )

    const associations = data.map((item) =>
      makeBiologicalAssociation(
        item,
        [], // images: Raw data no longer shows depictions
        distributionsMap.get(item.id) || [],
        citationsMap.get(item.id)     || [],
        basicMap.get(item.id)         || null,
        localityByCoId,
        expertOtuById,
        otuLinkByOtuId
      )
    )

    if (requestId !== loadRequestId) return // superseded by a newer request

    pagination.value = {
      page: visibleTotal === null ? validated.responsePage || requestPage : page,
      per: validated.responsePer || pagination.value.per,
      total: visibleTotal ?? validated.total ?? data.length
    }
    biologicalAssociations.value = associations
    rawLoadState.value = 'ready'

  } catch (e) {
    if (requestId === loadRequestId) {
      biologicalAssociations.value = []
      pagination.value = { ...pagination.value, total: 0 }
      loadError.value = 'The association records could not be loaded.'
      rawLoadState.value = 'error'
      reportLoadError(e, { view: 'raw', phase: 'association records', route: '/biological_associations' })
    }
  } finally {
    if (requestId === loadRequestId) {
      isLoading.value = false
      if (rawLoadState.value === 'loading') rawLoadState.value = 'error'
    }
  }
}
</script>

<style scoped>
/* TaxonPages sets its table text one step below the panels beside this one:
   `VTableBody` puts `text-xs` on the `tbody` it owns, while Descendants and
   synonyms, Nomenclature and Type all render their content at `text-sm`.
   Reading three panels in a row should not mean changing text size, so the
   rows of all three views follow their neighbours -- from the same Tailwind
   scale, and on the cells, which is where the size has to be set to beat the
   one the package put on the `tbody`.

   Column headings are deliberately left out: `VTableHeader` keeps them at
   `text-xs`, which is what the Stats panel's headings read at, and a heading
   set apart by size and letterspacing does not need to match its rows. */
:deep(table td) {
  font-size: var(--text-sm);
  line-height: var(--text-sm--line-height);
}

/* Raw data's column header controls, styled as in AdvancedAssociationsTable
   (scoped styles there do not reach this table). */
:deep(.advanced-outline) {
  background-color: transparent;
  color: var(--color-base-soft);
  border: 1px solid var(--color-base-soft);
}
:deep(.advanced-outline[data-active="true"]) {
  border-color: var(--color-secondary);
}
:deep(.advanced-filter[data-active="true"]) {
  color: var(--color-secondary);
}
:deep(.raw-sort) { background-color: transparent; color: inherit; border: 0; }
/* Less space between the group row and the column row, so the sticky header
   takes less of the scroll box: 4 px on each side of the line between them
   instead of VTableHeaderCell's 12 px (py-3). Kept equal in Raw data and
   Advanced (ts, 2026-12-05). */
:deep(.raw-header tr:first-child th) { padding-bottom: 0.25rem; }
:deep(.raw-header tr:nth-child(2) th) { padding-top: 0.25rem; }
/* Sticky header, as `.advanced-header`: an opaque base under VTableHeader's
   muted/30 overlay, so rows scrolling beneath it do not show through. */
:deep(.raw-header) {
  position: sticky;
  top: 0;
  z-index: 10;
  background-color: var(--color-base-foreground);
  background-image: linear-gradient(
    color-mix(in oklab, var(--color-base-muted) 30%, transparent),
    color-mix(in oklab, var(--color-base-muted) 30%, transparent)
  );
}

/* VPagination marks the current page with `bg-primary`. In the dark theme
   `--tp-primary` is rgb(23,23,23) on a rgb(38,38,38) card -- a contrast of
   1.2:1, so the selected page reads as unselected. `--color-secondary` is the
   accent both themes define for exactly this and stays legible in either. */
:deep(.tp-pagination button[aria-current='page']) {
  background-color: var(--color-secondary);
  color: var(--color-secondary-content);
  font-weight: 600;
}
:deep(.tp-pagination button) {
  border-color: color-mix(in oklab, var(--color-base-content) 20%, transparent);
}
</style>
