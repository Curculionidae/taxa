<template>
  <VCard>
    <ClientOnly>
      <VSpinner v-if="isLoading" />
    </ClientOnly>
    <VCardHeader class="flex items-center justify-between gap-2">
      <span>Biological associations ({{ headerCount }})</span>
      <!-- Download of everything the panel knows about every association of
           this taxon, whatever view is open (ts, 2026-12-08). Loads on click
           only, so it adds nothing to the panel's own loading. TaxonPages' own
           `downloadFile` (@/utils) and the look of its download buttons
           (DwC filter: IconDownload, IconSpinner while busy). A failure or a
           warning reads beside the button, not only in its tooltip. -->
      <div class="-my-1 flex items-center gap-2">
        <span
          v-if="downloadError || downloadWarning"
          data-testid="biological-associations-download-message"
          :role="downloadError ? 'alert' : 'status'"
          class="text-xs font-normal text-right"
          :class="downloadError ? '' : 'text-warning'"
        >
          {{ downloadError || downloadWarning }}
          <button
            v-if="downloadError"
            type="button"
            class="ml-1 text-secondary hover:underline cursor-pointer"
            @click="downloadAllAssociations"
          >Retry</button>
        </span>
        <VButton
          class="flex items-center"
          size="sm"
          data-testid="biological-associations-download"
          :title="downloadTitle"
          :aria-label="downloadTitle"
          :aria-busy="panelDownloading"
          :disabled="panelDownloading"
          @click="downloadAllAssociations"
        >
          <IconSpinner v-if="panelDownloading" class="w-4 h-4" />
          <IconDownload v-else class="w-4 h-4" />
        </VButton>
      </div>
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
          <!-- "per page" after the box, as in Advanced (ts, 2026-12-08). -->
          <label v-if="!showSummary" class="flex items-center gap-2 text-sm">
            <SelectInput
              class="page-size-select"
              :model-value="pagination.per"
              aria-label="Rows per page"
              @update:model-value="setRawPerPage(Number($event))"
            >
              <option v-for="size in RAW_PAGE_SIZES" :key="size" :value="size">{{ size }}</option>
            </SelectInput>
            <span>per page</span>
          </label>
        </div>
        <div
          ref="advancedToolbar"
          class="flex w-full flex-wrap items-center justify-start gap-3 sm:ml-auto sm:w-auto sm:justify-end"
        >
          <RelationshipFilter
            v-if="viewMode === 'expert' && relationshipOptions.length"
            :model-value="selectedRelationships"
            :options="relationshipOptions"
            @update:model-value="setSelectedRelationships"
          />
        </div>
      </div>

      <div v-if="loadError" data-testid="biological-associations-error" role="alert" class="mb-4 text-sm">
        {{ loadError }}
        <button type="button" class="text-secondary hover:underline cursor-pointer" @click="retryCurrentView">
          Retry
        </button>
      </div>

      <AdvancedAssociationsTable
        ref="advancedTable"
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

      <!-- Raw data above collapseAboveRank: the summary grouped by Family or
           Genus, or None -- every record in the paged table, as on a genus
           page (ts, 2026-12-08). Stays above the table so the reader can go
           back to a grouping. -->
      <div
        v-if="viewMode === 'expert' && canGroup"
        role="group"
        aria-label="Group by"
        data-testid="biological-associations-group-by"
        class="mb-4 flex items-center gap-2 text-sm"
      >
        <span class="opacity-60">Group by:</span>
        <button
          v-for="option in GROUP_BY_OPTIONS"
          :key="option.value"
          type="button"
          class="px-2 py-1 rounded cursor-pointer"
          :class="groupBy === option.value ? 'bg-secondary text-secondary-content' : 'hover:underline'"
          :aria-pressed="groupBy === option.value"
          @click="setGroupBy(option.value)"
        >{{ option.label }}</button>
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

      <!-- Summary: pages above collapseAboveRank (family group and above with the
           project's taxa_page.yml), before drilling into a group.
           Two directions, since this taxon can appear as subject or object of an
           association (or both) — grouping always by "object" would be degenerate
           on a page whose taxon is itself the object side (e.g. a host plant page). -->
      <template v-else-if="viewMode === 'advanced'" />
      <template v-else-if="showSummary">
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

      <!-- AssociationPagination: the package's VPagination plus the last page
           after the "...", as in Advanced (ts, 2026-12-08). -->
      <AssociationPagination
        v-if="biologicalAssociations.length"
        class="mb-4"
        v-model="pagination.page"
        :total="pagination.total"
        :per="pagination.per"
        @select="(value) => { loadBiologicalAssociations(value) }"
      />
      <VTable v-if="biologicalAssociations.length" ref="rawTableRoot">
        <VTableHeader class="normal-case">
          <VTableHeaderRow>
            <VTableHeaderCell colspan="2">Subject</VTableHeaderCell>
            <VTableHeaderCell class="border-l-2 border-r-2">Relationship</VTableHeaderCell>
            <VTableHeaderCell colspan="2">Object</VTableHeaderCell>
            <VTableHeaderCell class="border-l-2" colspan="3">Metadata</VTableHeaderCell>
            <VTableHeaderCell v-if="isCuratorMode" />
          </VTableHeaderRow>
          <VTableHeaderRow>
            <VTableHeaderCell>Family</VTableHeaderCell>
            <!-- data-copy-extra: a copied selection gets a "Record type" column
                 after each Label (tableClipboard.js, ts 2026-12-08). -->
            <VTableHeaderCell data-copy-extra="Record type">Label</VTableHeaderCell>
            <VTableHeaderCell class="border-l-2 border-r-2">Relationship</VTableHeaderCell>
            <VTableHeaderCell>Family</VTableHeaderCell>
            <VTableHeaderCell data-copy-extra="Record type">Label</VTableHeaderCell>
            <VTableHeaderCell class="border-l-2">Depictions</VTableHeaderCell>
            <VTableHeaderCell>Area</VTableHeaderCell>
            <VTableHeaderCell>Citations</VTableHeaderCell>
            <VTableHeaderCell v-if="isCuratorMode" />
          </VTableHeaderRow>
        </VTableHeader>
        <VTableBody>
          <VTableBodyRow
            v-for="ba in biologicalAssociations"
            :key="ba.id"
          >
            <VTableBodyCell>{{ ba.subjectFamily }}</VTableBodyCell>

            <!-- Subject label -->
            <VTableBodyCell>
              <div class="flex flex-col gap-0.5" :data-copy-extra="ba.subjectSpecimenType || ''">
                <div
                  v-if="ba.subjectSpecimenType"
                  class="flex items-center gap-1"
                  data-copy-ignore
                >
                  <span class="text-xs opacity-50">{{ ba.subjectSpecimenType === 'CollectionObject' ? 'Collection Object' : 'Field Occurrence' }}</span>
                  <button
                    class="shrink-0 opacity-40 hover:opacity-100 cursor-pointer leading-none text-xs"
                    title="Show details"
                    @click="dwcTableRef.show({ id: ba.subjectSpecimenId, type: ba.subjectSpecimenType })"
                  >ⓘ</button>
                </div>
                <span>
                  <span v-if="ba.subjectLabelPrefix">{{ ba.subjectLabelPrefix }}</span>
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
                    <em class="px-1" data-copy-text=" now ">now</em>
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

            <VTableBodyCell>{{ ba.objectFamily }}</VTableBodyCell>

            <!-- Object label -->
            <VTableBodyCell>
              <div class="flex flex-col gap-0.5" :data-copy-extra="ba.objectSpecimenType || ''">
                <div
                  v-if="ba.objectSpecimenType"
                  class="flex items-center gap-1"
                  data-copy-ignore
                >
                  <span class="text-xs opacity-50">{{ ba.objectSpecimenType === 'CollectionObject' ? 'Collection Object' : 'Field Occurrence' }}</span>
                  <button
                    class="shrink-0 opacity-40 hover:opacity-100 cursor-pointer leading-none text-xs"
                    title="Show details"
                    @click="dwcTableRef.show({ id: ba.objectSpecimenId, type: ba.objectSpecimenType })"
                  >ⓘ</button>
                </div>
                <span>
                  <span v-if="ba.objectLabelPrefix">{{ ba.objectLabelPrefix }}</span>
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
                    <em class="px-1" data-copy-text=" now ">now</em>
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

            <!-- Depictions -->
            <VTableBodyCell class="border-l-2">
              <div
                v-if="ba.images.length"
                class="relative inline-block cursor-pointer"
                @click="openViewer(ba)"
              >
                <img
                  :src="ba.images[0].thumb"
                  :alt="ba.images[0].figure_label"
                  :title="ba.images[0].figure_label"
                  class="h-12 w-12 object-cover rounded"
                />
                <span
                  v-if="ba.images.length > 1"
                  class="absolute -top-1 -right-1 bg-secondary text-secondary-content text-xs rounded-full px-1"
                >
                  +{{ ba.images.length - 1 }}
                </span>
              </div>
            </VTableBodyCell>

            <!-- Area: asserted distributions, or locality from subject CO/FO -->
            <VTableBodyCell>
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

      <AssociationPagination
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
        No records found.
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
 * details, including depictions, distributions, citations and specimen modals.
 * Full association requests intentionally never extend taxonomy: the basic
 * index supplies classification without recomputing ancestry per record.
 */

import { computed, defineAsyncComponent, onMounted, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { downloadFile, makeAPIRequest, sanitizeAndLinkifyHtml } from '@/utils'
import { useOtuPageRequest } from '@/modules/otus/helpers/useOtuPageRequest.js'
import {
  HIGHER_CLASSIFICATION_GROUP,
  FAMILY_GROUP,
  GENUS_GROUP,
  SPECIES_GROUP,
  SPECIES_AND_INFRASPECIES_GROUP
} from '@/modules/otus/constants'
import StandardAssociationsTable from './StandardAssociationsTable.vue'
import AssociationPagination from './AssociationPagination.vue'
import { advancedScope } from './browserSessionStorage.js'
import { VIEW_MODES, VIEW_MODE_LABELS, DEFAULT_VIEW_MODE, RAW_PAGE_SIZES, readViewMode, writeViewMode, readRawPerPage, writeRawPerPage,
  RAW_GROUP_BY, RAW_GROUP_BY_LABELS, readRawGroupBy, writeRawGroupBy } from './viewModePreference.js'
import { copyTableSelection } from './tableClipboard.js'
import RelationshipFilter from './RelationshipFilter.vue'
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
  isHarmlessIndexIssue,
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
import { loadAdvancedClassification, loadAdvancedMetadata } from './loadAdvancedAssociations.js'
import { mapWithConcurrency } from './concurrency.js'
import { cachingIndexApi } from './indexRequestCache.js'
import { associationExportCells, associationTsv, EXPORT_METADATA_KINDS } from './associationExport.js'
import { isSynonymPage } from '../_shared/synonymPage.js'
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
  const rankIndex = RANK_ORDER.findIndex((group) => props.taxon?.rank_string?.includes(group))
  if (cutoffIndex === -1 || rankIndex === -1) return false
  return rankIndex >= cutoffIndex
})

// Advanced's and the Field Assistant's own rank rule, independent of Raw
// data's collapse setting: a species page reads the page OTU's own
// associations (Advanced) and the shared otu_query index (Field Assistant);
// every broader page reads the TaxonName's descendants (Advanced) and the two
// directional indexes (Field Assistant). Both used isFlatRank until
// 2026-12-08, when Raw data began paging genus-group pages
// (collapseAboveRank 'GenusGroup'); following it would have sent a genus page
// in Advanced to the genus OTU's own records only.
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
// The Field Assistant's own rows and flag. Above species rank it reads other
// indexes than Raw data (the two directional ones) and fills in families, so
// it keeps its result here instead of overwriting Raw data's: Raw data pages
// and lists its relationships from summaryAs*Rows and hasExcludedAssociations
// (review 2026-12-08, finding 3).
const standardAsSubjectRows = ref([])
const standardAsObjectRows = ref([])
const standardHasExcluded = ref(false)
const viewMode = ref(DEFAULT_VIEW_MODE)
const standardReady = ref(false)
const standardLoadState = ref('idle')
const standardIndexComplete = ref(false)
const standardIndexError = ref('')
const advancedReady = ref(false)
const advancedLoadState = ref('idle')
const advancedMetadataError = ref('')
const advancedRows = ref([])
// True once Advanced's rows are the whole index with names and classification:
// no index issue beyond repeated rows, no failed taxonomy. Only then does the
// download reuse them. Plain variable: nothing on screen depends on it, and
// unlike advancedMetadataError it survives a switch to another view.
let advancedRowsComplete = false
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
const allStandardRows = computed(() => [...new Map([
  ...standardAsSubjectRows.value, ...standardAsObjectRows.value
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
  ? groupStandardAssociations(standardAsSubjectRows.value, 'subject', standardTaxa.value.otuById, standardTaxa.value.dwcBySpecimen)
  : [])
const standardAsObject = computed(() => standardReady.value
  ? groupStandardAssociations(standardAsObjectRows.value, 'object', standardTaxa.value.otuById, standardTaxa.value.dwcBySpecimen)
  : [])
const GROUP_BY_OPTIONS = RAW_GROUP_BY.map(value => ({ value, label: RAW_GROUP_BY_LABELS[value] }))
// 'family' | 'genus' | 'none'; the saved choice is restored on mount
// (restoreViewMode), the server render starts with Family.
const groupBy = ref(RAW_GROUP_BY[0])
const selectedGroup = ref(null) // { key, count, ids } while drilled into one group

// The page groups its records (above collapseAboveRank, no group opened);
// `groupBy` 'none' then shows them all in the paged table instead.
const canGroup = computed(() => (!isFlatRank.value || forcedSummary.value) && !selectedGroup.value)
const showSummary = computed(() => canGroup.value && groupBy.value !== 'none')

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
  if (viewMode.value === 'standard') return allStandardRows.value.length
  const rows = [...filteredStandardSubjectRows.value, ...filteredStandardObjectRows.value]
  return new Set(rows.map((r) => r.id)).size
})

const biologicalAssociations = ref([])
const isLoading = ref(false)
const advancedTable = ref(null)

// ---- Faster view switches (ts, 2026-12-08) ----
// 1. Every /biological_associations/basic index is read once per taxon and
//    shared by Raw data, the Field Assistant, Advanced and the download
//    (indexRequestCache.js). `indexApi` stands in for makeAPIRequest there.
const indexCache = new Map()
const indexApi = cachingIndexApi(makeAPIRequest, indexCache)
// 2. Raw data keeps the pages it has shown (RAW_PAGE_CACHE_SIZE, newest kept),
//    keyed by everything that decides a page's records, and returns to the
//    page it was on after a visit to another view.
const RAW_PAGE_CACHE_SIZE = 30
const rawPageCache = new Map()
let rawReturnPage = 1
function rawPageKey(page) {
  const group = selectedGroup.value
  const filterRelationships = !group?.fromStandard && relationshipOptions.value.length > 0
    && selectedRelationships.value.length < relationshipOptions.value.length
  return JSON.stringify([page, pagination.value.per, rawHasExcluded(),
    group ? [group.key, !!group.fromStandard, (group.ids || []).join(',')] : null,
    filterRelationships ? [...selectedRelationships.value].sort() : null])
}
/** Whether Raw data has to page by id: a drilldown out of the Field Assistant
 * follows the Field Assistant's index, everything else Raw data's own. */
function rawHasExcluded() {
  return selectedGroup.value?.fromStandard ? standardHasExcluded.value : hasExcludedAssociations.value
}
function rememberRawPage(key, value) {
  rawPageCache.delete(key)
  rawPageCache.set(key, value)
  while (rawPageCache.size > RAW_PAGE_CACHE_SIZE) rawPageCache.delete(rawPageCache.keys().next().value)
}
// 3. OTUs one view has loaded are handed to the others (Advanced <-> Raw data
//    summary / Field Assistant) instead of being asked for again.
function knownOtus(...maps) {
  return new Map(maps.flatMap(map => [...(map || new Map())]))
}

// ---- Download button (ts, 2026-12-08) ----
// One TSV row per association with everything the panel knows (columns in
// associationExport.js), independent of the view. Nothing loads until the
// button is pressed. The scope is the taxon and every taxon below it, on
// species pages too, so a species' download holds its subspecies (ts,
// 2026-12-08). What Advanced already holds (index rows, names,
// classification, annotations) is reused when it is complete and has that
// same scope; the rest is fetched the way Advanced fetches it, plus the
// specimens' DwC records (locality, collector, date) from /dwc_occurrences.
// Whatever a press loaded is kept for the next press on the same taxon, also
// after a failure, so a retry only asks for what is still missing.
//
// A download belongs to the taxon it was started for, not to the page on
// screen: it carries on when the reader moves to another taxon or leaves the
// panel, and saves its file when it is ready (ts, 2026-12-09). Everything it
// needs from the page is read when the button is pressed.
const runningDownloads = ref(new Set()) // keys `${taxonId}:${otuId}` with a download under way
const currentDownloadKey = () => `${props.taxonId}:${props.otuId}`
// The button spins only for the taxon on screen.
const panelDownloading = computed(() => runningDownloads.value.has(`${props.taxonId}:${props.otuId}`))
const downloadError = ref('')
const downloadWarning = ref('')
// { key, index, metadata, dwc, dwcKnown } for the taxon on screen. `dwc` is
// set once every specimen arrived; `dwcKnown` holds what arrived so far.
let downloadData = null
const downloadTitle = computed(() => panelDownloading.value ? 'Preparing download…'
  : downloadError.value ? `${downloadError.value} Click to try again.`
  : 'Download all biological associations of this taxon and the taxa below it (TSV)')
// fetchAllAssociationPages' issue when ADVANCED_MAX_ROWS stopped the reading.
const CAPPED_ISSUE = /^Only the first (\d+) records were read/

/** The records the download covers: the taxon and its descendants with their
 * nomenclatural coordinates. An OTU page without a TaxonName has only itself. */
function downloadScopeParams() {
  const expand = coordinatify.value ? { 'otu_query[coordinatify]': true } : {}
  return props.taxonId
    ? { ...expand, 'otu_query[taxon_name_id][]': props.taxonId, 'otu_query[descendants]': true }
    : { ...expand, 'otu_query[otu_id][]': props.otuId }
}

/** The index rows with names and classification, plus any warning about the
 * index. Advanced's when it read exactly these records and nothing in them is
 * known to be missing; otherwise loaded here the same way, without touching
 * the Advanced view's own state. `reread` asks TaxonWorks again instead of
 * taking the index from memory (after a press that saw a warning). The
 * Advanced check runs before the first await, while the page is still the
 * one the button was pressed on. */
async function loadDownloadIndex(scope, { reread = false } = {}) {
  if (!reread && advancedReady.value && advancedRows.value.length && advancedRowsComplete
    && JSON.stringify(advancedScopeParams()) === JSON.stringify(scope)) {
    return { rows: advancedRows.value, otuById: advancedTaxa.value.otuById,
      classification: advancedClassification.value, warning: '', rereadable: false }
  }
  // The memoised index (indexRequestCache.js) would hand back the same
  // incomplete pages; a Retry in any view empties it the same way.
  if (reread) indexCache.clear()
  const isCurrent = () => true // a download is never superseded, see above
  // Repeated rows are dropped and cost nothing (isHarmlessIndexIssue). Any
  // other issue still gives a file, with the first issue shown beside the
  // button -- a labelled partial list, as Advanced shows it.
  let warning = ''
  const data = await fetchAllAssociationPages(
    (page, per) => indexApi.get('/biological_associations/basic', {
      params: { ...scope, per, page, extend: legacyBasicExtend }
    }),
    isCurrent, row => row.id, STANDARD_SUMMARY_PAGE_SIZE,
    issue => { if (!isHarmlessIndexIssue(issue)) warning ||= issue }, ADVANCED_MAX_ROWS)
  if (!data) return null
  // The next press reads the index again after a warning, unless the warning
  // is the row cap: reading again would stop at the same row.
  const rereadable = !!warning && !CAPPED_ISSUE.test(warning)
  const otuIds = [...new Set(data.flatMap(row =>
    ['subject', 'object'].map(side => participantOtuId(row, side))).filter(Boolean).map(String))]
  // OTUs another view already loaded are not asked for again.
  const otuById = knownOtus(standardTaxa.value.otuById, advancedTaxa.value.otuById)
  if (!otuIds.length) return { rows: data, otuById, classification: new Map(), warning, rereadable }
  const missing = otuIds.filter(id => !otuById.has(id))
  const otus = missing.length ? await loadOtusByIds(missing, makeAPIRequest, isCurrent, 3) : []
  if (!otus) return null
  for (const otu of otus) otuById.set(String(otu.id), otu)
  if (!await resolveAcceptedNames(otuById, otuIds, makeAPIRequest, isCurrent)) return null
  const classification = await loadAdvancedClassificationFor(data, otuById, isCurrent)
  if (!classification) return null
  return { rows: fillAssociationFamilies(data, otuById, new Map(), data), otuById, classification, warning, rereadable }
}

/** The index warning as the line beside the button reads it. */
function downloadIndexWarning(issue) {
  if (!issue) return ''
  const capped = issue.match(CAPPED_ISSUE)
  return capped ? `The file holds the first ${capped[1]} records only.` : `The file may be incomplete: ${issue}`
}

async function downloadAllAssociations() {
  const key = currentDownloadKey()
  if (runningDownloads.value.has(key)) return
  // Everything the download takes from the page, read now: the reader may be
  // on another taxon by the time the file is ready.
  const scope = downloadScopeParams()
  const fileLabel = props.taxon?.cached || props.taxon?.name || props.otu?.name || `otu ${props.otuId}`
  const onScreen = () => key === currentDownloadKey()
  const isCurrent = () => true
  runningDownloads.value.add(key)
  downloadError.value = ''
  downloadWarning.value = ''
  try {
    const previous = downloadData?.key === key ? downloadData : null
    const reread = !!previous?.index?.rereadable
    const index = (!reread && previous?.index) || await loadDownloadIndex(scope, { reread })
    if (!index) return
    // A new index starts its annotations afresh (they are per record), but
    // the specimen records already in hand stay valid.
    const saved = previous?.index === index ? previous
      : { key, index, metadata: {}, dwc: null,
          dwcKnown: new Map([...(previous?.dwcKnown || []), ...(previous?.dwc || [])]) }
    if (onScreen()) downloadData = saved
    // Annotations Advanced loaded for these same rows count as loaded.
    const fromAdvanced = index.rows === advancedRows.value ? advancedTable.value?.metadata || {} : {}
    const metadata = { ...fromAdvanced, ...saved.metadata }
    const ids = index.rows.map(row => row.id)
    const missing = EXPORT_METADATA_KINDS.filter(kind => !metadata[kind])
    // Two kinds at a time with two requests each, beside three specimen
    // batches: about seven requests in flight, below the limits measured in
    // readme.md ("Request pool and concurrency limits"). Both are awaited
    // together (Promise.allSettled), so a failure on one side neither leaves
    // the other running unobserved nor throws away what it brought back.
    let specimenError = null
    const [annotations, specimens] = await Promise.allSettled([
      mapWithConcurrency(missing, 2, async kind => {
        const result = await loadAdvancedMetadata(ids, kind, makeAPIRequest, isCurrent, advancedSourceCache)
        if (result) metadata[kind] = saved.metadata[kind] = result
        return kind
      }, isCurrent),
      saved.dwc ? Promise.resolve(saved.dwc)
        : loadSpecimenDwc(index.rows, makeAPIRequest, isCurrent, {
            known: new Map([...standardTaxa.value.dwcBySpecimen, ...advancedTaxa.value.dwcBySpecimen, ...saved.dwcKnown]),
            onError: error => { specimenError ||= error }
          })
    ])
    if (specimens.status === 'fulfilled' && specimens.value) {
      if (specimenError) saved.dwcKnown = specimens.value
      else saved.dwc = specimens.value
    }
    if (annotations.status === 'rejected') throw annotations.reason
    if (specimens.status === 'rejected') throw specimens.reason
    if (!annotations.value || !specimens.value) return
    if (missing.some(kind => !metadata[kind])) throw new Error('Some annotations could not be loaded.')
    // A file is only written complete (ts, 2026-12-09): without every
    // specimen's record its locality, date and collector columns would have
    // holes, so the download stops and offers a Retry instead.
    if (specimenError) {
      if (onScreen()) downloadError.value = 'Some specimen records could not be loaded.'
      reportLoadError(specimenError, { view: 'download', phase: 'specimens', route: '/dwc_occurrences' })
      return
    }
    const cells = associationExportCells(index.rows, { otuById: index.otuById, dwcBySpecimen: saved.dwc },
      metadata, index.classification)
    const name = [fileLabel, new Date().toISOString().slice(0, 10)].join(' ')
      .replace(/[^\p{L}\p{N}-]+/gu, '_').replace(/^_+|_+$/g, '')
    // The byte order mark (\uFEFF) makes Excel read the file as UTF-8, so
    // authors such as Schönherr keep their umlaut.
    downloadFile('\uFEFF' + associationTsv(cells), `biological_associations_${name}.tsv`,
      'text/tab-separated-values;charset=utf-8')
    if (onScreen()) downloadWarning.value = downloadIndexWarning(index.warning)
  } catch (error) {
    // A download for a taxon no longer on screen fails quietly: its message
    // would sit beside another taxon's button.
    if (onScreen()) downloadError.value = 'The download could not be prepared.'
    reportLoadError(error, { view: 'download', phase: 'download', route: '' })
  } finally {
    runningDownloads.value.delete(key)
  }
}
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

// A Label cell copies as its name ("now" spaced out, the record-type line and
// ⓘ left out), followed by its record type in a column of its own, empty
// without a specimen (data-copy-extra, tableClipboard.js; ts 2026-12-08).
function copyRawSelection(event) { copyTableSelection(event, rawTableRoot.value?.$el) }

const dwcPromiseCache = {} // keyed by otuId — used for OTU search locality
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

function fetchDwcForOtu(otuId, errorSet = null, view = 'standard') {
  if (!dwcPromiseCache[otuId]) {
    dwcPromiseCache[otuId] = makeAPIRequest
    .get(`/otus/${otuId}/inventory/dwc.json`)
    .then((r) => {
      if (!Array.isArray(r.data)) throw new Error('Expected a DwC record list')
      return r.data
    })
  }
  return dwcPromiseCache[otuId].catch((error) => {
      delete dwcPromiseCache[otuId]
      if (errorSet) {
        errorSet.add(String(otuId))
        reportLoadError(error, {
          view, phase: 'optional DwC inventory', route: '/otus/:id/inventory/dwc.json'
        })
      }
      return []
    })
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

function openViewer(ba) {
  viewer.images = ba.images
  viewer.index = 0
}

onMounted(() => {
  document.addEventListener('copy', copyRawSelection)
  restoreViewMode()
  watch(() => [props.taxonId, props.otuId], () => {
    ++loadRequestId
    // A download under way is not stopped: it finishes for its own taxon.
    indexCache.clear()
    rawPageCache.clear()
    rawReturnPage = 1
    downloadError.value = ''
    downloadWarning.value = ''
    downloadData = null
    advancedRowsComplete = false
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
    standardAsSubjectRows.value = []
    standardAsObjectRows.value = []
    standardHasExcluded.value = false
    selectedRelationships.value = []
    relationshipPreferences.value = readSessionRelationshipPreferences()
    standardTaxa.value = { otuById: new Map(), dwcBySpecimen: new Map() }
    selectedGroup.value = null
    forcedSummary.value = false
    biologicalAssociations.value = []
    pagination.value = { page: 1, per: rawPer.value, total: 0 }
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
  rawReturnPage = 1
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
  groupBy.value = readRawGroupBy()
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
  // A drilldown out of the Field Assistant already shows Raw data's table, so
  // the Raw data button has to leave the drilldown for Raw data's own records
  // rather than do nothing (review 2026-12-08, finding 5).
  if (viewMode.value === mode && !selectedGroup.value?.fromStandard) return
  ++groupSelectionToken
  // Raw data comes back on the page it was left on (ts, 2026-12-08); the page
  // of a drilled-down group does not outlive the group.
  if (viewMode.value === 'expert' && !selectedGroup.value) rawReturnPage = pagination.value.page
  viewMode.value = mode
  writeViewMode(mode)
  selectedGroup.value = null
  forcedSummary.value = false
  pagination.value = { page: mode === 'expert' ? rawReturnPage : 1, per: rawPer.value, total: 0 }
  activeCitation.value = null
  advancedMetadataError.value = ''
  failedAdvancedCitation.value = null
  failedAdvancedMetadata.value = null
  viewer.images = []
  rawLoadState.value = 'idle'
  return loadCurrentView()
}

// The error line's Retry: ask TaxonWorks again, not the index cache or the
// pages Raw data keeps.
function retryCurrentView() {
  indexCache.clear()
  rawPageCache.clear()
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
    indexApi,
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
  const otuById = knownOtus(advancedTaxa.value.otuById, standardTaxa.value.otuById)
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
  const { asSubject, asObject } = splitAssociationsByDirection(namedRows, subjectIds, objectIds, otuScope)
  return { asSubject, asObject, otuById, hasExcluded: namedRows.length !== rows.length }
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
  // Raw data's summary refs are only read here (ensureSummary's cache on a
  // species page), never written: the result goes to the Field Assistant's
  // own standardAs*Rows. standardReady above hides the table while this runs,
  // and a change of taxon clears all of them in its own watcher.
  try {
    let result = isSpeciesRankPage.value
      ? await ensureSummary(requestId)
      : await loadDirectionalStandardSummary(props.taxonId, indexApi, isCurrent, undefined,
        issue => { if (isCurrent()) standardIndexError.value = issue })
    if (!result || !isCurrent()) return

    const standardDwcErrors = new Set()
    const data = await loadStandardTaxa(
      result.asSubject,
      result.asObject,
      makeAPIRequest,
      otuId => fetchDwcForOtu(otuId, standardDwcErrors),
      isCurrent,
      knownOtus(advancedTaxa.value.otuById, result.otuById || standardTaxa.value.otuById)
    )
    if (!data || !isCurrent()) return
    if (standardDwcErrors.size) {
      standardIndexError.value = 'Some specimen details could not be loaded.'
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
    standardAsSubjectRows.value = asSubject
    standardAsObjectRows.value = asObject
    standardTaxa.value = data
    standardHasExcluded.value = result.hasExcluded || false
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
  indexCache.clear() // a retry asks TaxonWorks again, also for a degraded index
  rawPageCache.clear()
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

/** The records Advanced reads, and the download with it: this OTU on a species
 * page, otherwise the taxon and its descendants. */
function advancedScopeParams() {
  const expand = coordinatify.value ? { 'otu_query[coordinatify]': true } : {}
  return isSpeciesRankPage.value
    ? { ...expand, 'otu_query[otu_id][]': props.otuId }
    : {
        ...expand,
        'otu_query[taxon_name_id][]': props.taxonId,
        'otu_query[descendants]': true
      }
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
  let rowsComplete = true
  try {
    const scope = advancedScopeParams()
    const data = await fetchAllAssociationPages(
      (page, per) => {
        const request = () => indexApi.get('/biological_associations/basic', {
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
      issue => {
        if (!isHarmlessIndexIssue(issue)) rowsComplete = false
        if (isCurrent() && !advancedMetadataError.value) advancedMetadataError.value = issue
      },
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
      } catch (metadataError) {
        rowsComplete = false
        if (isCurrent()) {
          advancedMetadataError.value = 'Some taxonomy could not be loaded.'
          failedAdvancedMetadata.value = {}
          reportLoadError(metadataError, { view: 'advanced', phase: 'taxonomy', route: '/otus' })
        }
      }
    }
    if (!isCurrent()) return
    advancedRows.value = rows
    advancedRowsComplete = rowsComplete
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
  if (wanted.every(id => advancedTaxa.value.otuById.has(id))) return advancedTaxa.value
  // OTUs the Raw data summary or the Field Assistant already loaded count as
  // loaded; resolveAcceptedNames below completes their accepted names.
  const otuById = knownOtus(standardTaxa.value.otuById, advancedTaxa.value.otuById)
  const missing = wanted.filter(id => !otuById.has(id))

  const isCurrent = () => requestId === advancedTaxaRequestId && viewMode.value === 'advanced'
  try {
    const otus = missing.length ? await loadOtusByIds(missing, makeAPIRequest, isCurrent, 3) : []
    if (!otus || !isCurrent()) return null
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
    // record just fetched instead of letting a String(null) lookup miss.
    // Without one, the summary string comes from Advanced's own index rows,
    // which are always there while Advanced is: Raw data's summary rows are
    // empty unless Raw data was opened, and the Field Assistant keeps its own
    // since 2026-12-08 (second review, 2026-12-09).
    const match = citationId == null
      ? null
      : entries.find(entry => String(entry.id) === String(citationId))
    const indexRow = [...advancedRows.value, ...allAssociationRows.value]
      .find(row => String(row.id) === String(associationId))
    activeCitation.value = match || entries[0] || { full: indexRow?.citations || '' }
  } catch (error) {
    if (requestId === loadRequestId) {
      advancedMetadataError.value = 'The references could not be loaded.'
      reportLoadError(error, { view: 'advanced', phase: 'citation', route: '/citations' })
    }
  }
}

function retryAdvancedMetadata() {
  if (failedAdvancedCitation.value) return showAdvancedCitations(failedAdvancedCitation.value)
  if (failedAdvancedMetadata.value) {
    indexCache.clear()
    rawPageCache.clear()
    return loadAdvancedRows()
  }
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

/**
 * Raw data's Group by: Family and Genus are the summary, built from the index
 * already in hand; None pages through every record like a genus page (ts,
 * 2026-12-08). The choice is saved for the browser session, like the view and
 * the page size (writeRawGroupBy, viewModePreference.js).
 */
function setGroupBy(value) {
  if (groupBy.value === value || !RAW_GROUP_BY.includes(value)) return
  const fromTable = groupBy.value === 'none'
  groupBy.value = value
  writeRawGroupBy(value)
  if (viewMode.value !== 'expert' || !canGroup.value) return
  if (value === 'none') {
    pagination.value = { page: 1, per: rawPer.value, total: 0 }
    // Loads the index first if it is not in yet, then the page.
    return loadCurrentView()
  }
  if (fromTable && summaryLoaded.value) {
    // Back to the summary: a page still loading for the table is dropped.
    ++loadRequestId
    isLoading.value = false
    loadError.value = ''
    rawLoadState.value = 'ready'
  }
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

async function fetchDepictions(associationIds, requestId, onGap = () => {}) {
  if (!associationIds.length) return new Map()

  const depictionParams = new URLSearchParams()
  depictionParams.append('depiction_object_type', 'BiologicalAssociation')
  associationIds.forEach((id) => depictionParams.append('depiction_object_id[]', id))

  const depictions = await fetchMetadata(`/depictions?${depictionParams.toString()}`, requestId)
  if (!depictions.length) return new Map()

  const galleryParams = new URLSearchParams()
  depictions.forEach((d) => galleryParams.append('depiction_id[]', d.id))
  const galleryItems = await fetchMetadata(`/depictions/gallery?${galleryParams.toString()}`, requestId)

  const result = new Map()
  const allImages = []
  for (const item of galleryItems) {
    const image = makeGalleryImage(item)
    if (!result.has(image._associationId)) result.set(image._associationId, [])
    result.get(image._associationId).push(image)
    allImages.push(image)
  }

  if (allImages.length) {
    try {
      const imgParams = new URLSearchParams()
      allImages.forEach((img) => imgParams.append('image_id[]', img.id))
      imgParams.append('extend[]', 'source')
      const imgDataList = await fetchMetadata(`/images?${imgParams.toString()}`, requestId)
      const sourceByImageId = new Map(imgDataList.map((d) => [d.id, d.source]))
      for (const image of allImages) {
        const src = sourceByImageId.get(image.id)
        if (src?.label) {
          image.source = { label: sanitizeAndLinkifyHtml(src.label) }
        }
      }
    } catch { onGap() /* source unavailable: the images show without it */ }
  }
  return result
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
 * other multi-id filter in this file does (see fetchDepictions etc.), which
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

async function enrichExpertFamilies(basicMap, requestId, onGap = () => {}) {
  const isCurrent = () => requestId === loadRequestId
  // The Field Assistant's rows carry the families it filled in, so they help
  // as hints too.
  const familyRows = [
    ...summaryAsSubjectRows.value,
    ...summaryAsObjectRows.value,
    ...standardAsSubjectRows.value,
    ...standardAsObjectRows.value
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
    onGap()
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
    onGap()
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
  // A page shown before, with the same size, relationships and group, comes
  // back from memory at once: no request, no spinner (ts, 2026-12-08).
  const cacheKey = rawPageKey(page)
  const cached = rawPageCache.get(cacheKey)
  if (cached) {
    loadError.value = ''
    pagination.value = { ...cached.pagination }
    biologicalAssociations.value = cached.rows
    rawLoadState.value = 'ready'
    isLoading.value = false
    return
  }
  isLoading.value = true
  rawLoadState.value = 'loading'
  biologicalAssociations.value = []
  loadError.value = ''
  // Set when an optional part of the page fell back to less -- a specimen
  // without its locality, a name without its family or accepted name, an OTU
  // link to itself. The page still shows, as before, but is not kept in
  // rawPageCache, so the next visit asks again (review 2026-12-08, finding 6).
  let pageHasGaps = false
  const markGap = () => { pageHasGaps = true }

  try {
    // The full endpoint filters by relationship id, while /basic exposes the
    // human-readable names used by the dropdown. Resolve that mapping once per
    // panel instance and let TaxonWorks filter before applying pagination.
    // A drilldown out of Standard already names its records by id, chosen by
    // the evidence rule rather than the dropdown. Applying the relationship
    // filter on top would show fewer records than the count that was clicked.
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

    let scope = scopeQueryString(relationshipIds)
    let visibleTotal = null
    let requestPage = page
    if (rawHasExcluded()) {
      // Remove unnamed OTUs before slicing. Query only this page's IDs so the
      // full endpoint cannot bring excluded rows back or leave holes in pages.
      const groupIds = selectedGroup.value && new Set(selectedGroup.value.ids)
      const candidates = selectedGroup.value?.fromStandard
        ? allStandardRows.value
        : filterRowsByRelationships(allAssociationRows.value, selectedRelationships.value)
      const eligible = candidates.filter(row => !groupIds || groupIds.has(row.id))
      visibleTotal = eligible.length
      if (!visibleTotal) {
        pagination.value = { page: 1, per: pagination.value.per, total: 0 }
        rawLoadState.value = 'ready'
        return
      }
      page = Math.min(page, Math.ceil(visibleTotal / pagination.value.per))
      const query = new URLSearchParams()
      eligible.slice((page - 1) * pagination.value.per, page * pagination.value.per)
        .forEach(row => query.append('biological_association_id[]', row.id))
      scope = query.toString()
      requestPage = 1
    }
    const params = { per: pagination.value.per, page: requestPage }
    const response = await useOtuPageRequest(
      'panel:biological-associations-v2',
      () => makeAPIRequest.get(`/biological_associations?${scope}`, {
        params: { ...params, extend: fullExtend }
      })
    )
    const validated = validateAssociationPage(response, requestPage, row => row.id)
    const { data } = validated

    if (requestId !== loadRequestId) return
    const associationIds = data.map((d) => d.id)

    const [depictionsMap, distributionsMap, citationsMap, rawBasicMap] = await Promise.all([
      fetchDepictions(associationIds, requestId, markGap),
      fetchDistributions(associationIds, requestId),
      fetchCitations(associationIds, requestId),
      fetchBasic(`/biological_associations/basic?${scope}`, params)
    ])

    if (requestId !== loadRequestId) return
    const basicMap = await enrichExpertFamilies(rawBasicMap, requestId, markGap)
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
    const dwcErrors = new Set()
    await Promise.all(
      [...specimensByOtuId.entries()].map(async ([otuId, specimens]) => {
        const records = await fetchDwcForOtu(otuId, dwcErrors, 'raw')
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

    if (dwcErrors.size) markGap()

    // Name + link target of every participant that is an OTU, from the OTU
    // records already loaded for this page where there is one. The resolver
    // never fails -- it names an OTU from its tag instead -- so its requests
    // are watched here to know whether that happened. A lookup another panel
    // started and that fails is not seen this way; _shared/otuLink.js stays
    // as it is (ts, 2026-12-09), so that rare case is accepted.
    const otuLinkByOtuId = await resolveOtuLinks(
      data.flatMap((item) => [item.subject, item.object])
        .filter((e) => e?.base_class === 'Otu')
        .map((e) => expertOtuById.get(String(e.id)) || e),
      { request: (url, config) => makeAPIRequest.get(url, config).catch(error => { markGap(); throw error }) }
    )

    const associations = data.map((item) =>
      makeBiologicalAssociation(
        item,
        depictionsMap.get(item.id)    || [],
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
    if (!pageHasGaps) rememberRawPage(cacheKey, { rows: associations, pagination: { ...pagination.value } })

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

/* VPagination (and AssociationPagination, its copy) marks the current page with `bg-primary`. In the dark theme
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
/* The page-size box: the browser's own arrow 4 px from the right border
   instead of SelectInput's 12 px (px-3), so it sits closer to the number
   (ts, 2026-12-08). Same rule in AdvancedAssociationsTable.vue. */
.page-size-select { padding-right: 0.25rem; }
</style>
