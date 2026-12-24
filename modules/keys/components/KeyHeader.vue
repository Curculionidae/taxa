<template>
  <header class="border-b border-base-muted pb-4 mb-6">
    <div class="flex items-start gap-2">
      <h1 class="text-2xl font-semibold text-base-content">{{ meta.title }}</h1>
      <!-- Curator mode only: edit the key's first couplet (its root lead), and
           open the key in TaxonWorks' "Use a key" task -->
      <TwEditLink
        class="key-print-hide mt-1.5"
        :href="rootLeadId ? twEditUrl.lead(rootLeadId) : null"
        title="Edit the key (root lead) in TaxonWorks"
      />
      <TwEditLink
        class="key-print-hide mt-1.5"
        icon="open"
        :href="rootLeadId ? twUseKeyUrl(rootLeadId) : null"
        title="Use this key in TaxonWorks"
      />
    </div>

    <p v-if="meta.taxonomicScope" class="mt-1 text-base-content [&_i]:italic">
      <span class="text-base-soft">Scope: </span><RouterLink
        v-if="meta.otuId"
        :to="{ name: 'otus-id', params: { id: meta.otuId } }"
        target="_blank"
        rel="noopener"
        class="text-secondary hover:underline"
      ><span v-if="meta.taxonomicScopeHtml" v-html="meta.taxonomicScopeHtml" /><template v-else>{{ meta.taxonomicScope }}</template></RouterLink><span
        v-else-if="meta.taxonomicScopeHtml"
        v-html="meta.taxonomicScopeHtml"
      /><template v-else>{{ meta.taxonomicScope }}</template>
    </p>

    <p v-if="primaryCitation" class="mt-2 text-sm text-base-content [&_i]:italic">
      <span class="text-base-soft">Primary source: </span><span v-html="sanitizeAndLinkifyHtml(primaryCitation)" />
    </p>

    <p v-if="meta.description" class="mt-2 text-base-content">{{ meta.description }}</p>

    <p v-if="meta.attribution" class="mt-1 text-sm text-base-soft">{{ attributionText }}</p>

    <div class="mt-3 flex flex-wrap gap-2 text-xs text-base-soft">
      <span v-if="meta.coupletsCount" class="border border-base-muted rounded px-2 py-0.5">
        {{ meta.coupletsCount }} couplets
      </span>
      <span v-if="meta.otusCount" class="border border-base-muted rounded px-2 py-0.5">
        {{ meta.otusCount }} taxa
      </span>
      <span v-if="meta.updatedInWords" class="border border-base-muted rounded px-2 py-0.5">
        updated {{ meta.updatedInWords }} ago
      </span>

      <button
        v-if="completeness || completenessLoading"
        type="button"
        :disabled="!completeness"
        class="border rounded px-2 py-0.5 transition-colors"
        :class="!completeness
          ? 'border-warning text-warning bg-warning/10 cursor-default'
          : completeness.isComplete
            ? 'border-success text-success bg-success/10 hover:bg-success/20 cursor-pointer'
            : 'border-danger text-danger bg-danger/10 hover:bg-danger/20 cursor-pointer'"
        @click="completeness && (showCompleteness = 'taxonomy')"
        @keydown.enter="completeness && (showCompleteness = 'taxonomy')"
        @keydown.space.prevent="completeness && (showCompleteness = 'taxonomy')"
      >Taxonomy: {{ !completeness
        ? 'loading…'
        : completeness.isComplete
          ? `complete (${completeness.expectedCount})`
          : `${completeness.coveredCount} / ${completeness.expectedCount}` }}</button>

      <GeographyPicker
        class="key-print-hide"
        :model-value="geoSelection"
        :checklists="geoChecklists"
        :updated="geoUpdated"
        :loading="geoLoading"
        @update:model-value="$emit('update:geoSelection', $event)"
        @open="$emit('geoOpen')"
      />
      <span v-if="geoError" class="py-0.5 text-danger key-print-hide">
        {{ geoError }} Open the area list to try again.
      </span>

      <span
        v-if="completeness?.geographic?.isUnavailable && !geoLoading"
        class="border border-base-muted rounded px-2 py-0.5"
      >{{ completeness.geographic.label }}: can't be told from the checklists</span>
      <button
        v-else-if="completeness && completeness.geographic"
        type="button"
        :disabled="geoLoading"
        class="border rounded px-2 py-0.5 transition-colors"
        :class="geoLoading
          ? 'border-warning text-warning bg-warning/10 cursor-default'
          : completeness.geographic.isComplete
            ? 'border-success text-success bg-success/10 hover:bg-success/20 cursor-pointer'
            : 'border-danger text-danger bg-danger/10 hover:bg-danger/20 cursor-pointer'"
        @click="!geoLoading && (showCompleteness = 'geography')"
        @keydown.enter="!geoLoading && (showCompleteness = 'geography')"
        @keydown.space.prevent="!geoLoading && (showCompleteness = 'geography')"
      >{{ completeness.geographic.label }}: {{ geoLoading
        ? 'loading…'
        : completeness.geographic.isComplete
          ? `complete (${completeness.geographic.expectedCount})`
          : `${completeness.geographic.keyedCount} / ${completeness.geographic.expectedCount}${completeness.geographic.unclearCount ? `, ${completeness.geographic.unclearCount} unclear` : ''}` }}</button>

      <button
        v-if="references.length > 1 || (references.length === 1 && !references[0].isPrimary)"
        type="button"
        class="border border-base-muted rounded px-2 py-0.5 cursor-pointer transition-colors bg-base-muted/40 hover:bg-base-muted/70 hover:text-base-content"
        @click="showReferences = true"
      >References cited ({{ references.length }})</button>
    </div>

    <!-- simple key (TaxonWorks is_virtual): a taxon list standing for a published key -->
    <p v-if="meta.isSimpleKey" class="mt-3 text-sm text-base-content">
      <SimpleKeyChip />The key has not been transcribed into
      TaxonWorks. Consult the original source.
    </p>

    <VModal v-if="showCompleteness && completeness" @close="showCompleteness = null">
      <template #header><div class="text-sm font-medium">{{
        showCompleteness === 'geography'
          ? `Completeness in ${completeness.geographic?.label || 'the selected area'}`
          : 'Completeness'
      }}</div></template>
      <div class="px-4 pb-4">
        <CompletenessReport :report="completeness" :mode="showCompleteness" />
      </div>
    </VModal>

    <VModal v-if="showReferences" @close="showReferences = false">
      <template #header><div class="text-sm font-medium">References cited</div></template>
      <ul class="px-4 pb-4 text-sm leading-relaxed space-y-2 [&_i]:italic">
        <li v-for="(r, i) in references" :key="i">
          <span v-if="r.isPrimary" class="text-base-soft">[primary] </span><span v-html="sanitizeAndLinkifyHtml(r.full)" />
        </li>
      </ul>
    </VModal>
  </header>
</template>

<script setup>
import { ref, computed } from 'vue'
import { sanitizeAndLinkifyHtml } from '@/utils'
import CompletenessReport from './CompletenessReport.vue'
import GeographyPicker from './GeographyPicker.vue'
import TwEditLink from '../../../panels/_shared/curatorMode/TwEditLink.vue'
import SimpleKeyChip from '../../../panels/_shared/SimpleKeyChip.vue'
import { twEditUrl, twUseKeyUrl } from '../../../panels/_shared/curatorMode/curatorMode.js'

const props = defineProps({
  meta: { type: Object, required: true },
  rootLeadId: { type: [String, Number], default: null },
  completeness: { type: Object, default: null },
  completenessLoading: { type: Boolean, default: false },
  references: { type: Array, default: () => [] },
  primaryCitation: { type: String, default: null },
  geoChecklists: { type: Array, default: () => [] },
  geoUpdated: { type: String, default: '' },
  geoError: { type: String, default: '' },
  geoLoading: { type: Boolean, default: false },
  geoSelection: { type: Array, default: () => [] }
})
defineEmits(['update:geoSelection', 'geoOpen'])

// null | 'taxonomy' | 'geography' — which completeness modal is open
const showCompleteness = ref(null)
const showReferences = ref(false)

// attribution shape from TaxonWorks attribution_to_json is loosely specified; render a
// best-effort string and never throw.
const attributionText = computed(() => {
  const a = props.meta.attribution
  if (!a) return ''
  if (typeof a === 'string') return a
  return a.label || a.text || ''
})
</script>
