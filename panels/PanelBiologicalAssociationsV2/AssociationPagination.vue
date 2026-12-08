<!--
  The package's VPagination (@sfgrp/taxonpages 0.8.6,
  src/components/Pagination/VPagination.global.vue) with one change, asked for
  by ts (2026-12-08): when the page numbers stop before the end, the last page
  follows the "..." as a button of its own, so the reader sees how many pages
  there are (Advanced's count line no longer says "page 1 of 18").

  The rest is the package's markup, classes, translation keys and events
  unchanged (`tp-pagination`, so the panel's own styling of the current page
  still applies). VPagination has no option for this, and the package is not
  changed from here, so the panel carries this copy; compare it with the
  package's file when TaxonPages is updated.
-->
<template>
  <ul
    aria-disabled="false"
    :aria-label="$t('component.pagination.label')"
    class="flex flex-row text-sm tp-pagination"
  >
    <li>
      <button
        type="button"
        :disabled="currentPage < 2 || !pages"
        :aria-label="$t('component.pagination.first')"
        class="border border-r-0 cursor-pointer border-base-border rounded-l-md px-2 py-1.5"
        @click="currentPage = 1"
      >
        «
      </button>
    </li>
    <li
      role="presentation"
      class="page-item"
    >
      <button
        type="button"
        :disabled="currentPage < 2 || !pages"
        :aria-label="$t('component.pagination.previous')"
        class="border border-r-0 cursor-pointer border-base-border px-2 py-1.5 min-w-2"
        @click="currentPage--"
      >
        ‹
      </button>
    </li>

    <li
      v-if="modelValue > props.rangePages"
      class="border border-r-0 border-base-border px-2 text-xs py-1.5 select-none"
    >
      ...
    </li>

    <template
      v-for="n in pages"
      :key="n"
    >
      <li
        v-if="n < rangeMax && rangeMin < n"
        class="page-item"
      >
        <button
          type="button"
          :aria-label="`Go to page ${n}`"
          :aria-current="currentPage === n ? 'page' : undefined"
          :disabled="currentPage === n"
          :class="pageButtonClass(n)"
          @click="() => (currentPage = n)"
        >
          {{ n }}
        </button>
      </li>
    </template>

    <!-- Only when pages are actually skipped: with the last page right after
         the shown range, "..." would hide nothing. -->
    <li
      v-if="pages >= rangeMax + 1"
      class="border border-base-border px-2 py-1.5 border-r-0 select-none"
    >
      ...
    </li>
    <!-- The last page, whenever the range above stops before it. -->
    <li
      v-if="pages >= rangeMax"
      class="page-item"
    >
      <button
        type="button"
        :aria-label="`Go to page ${pages}`"
        :class="pageButtonClass(pages)"
        @click="() => (currentPage = pages)"
      >
        {{ pages }}
      </button>
    </li>

    <li class="page-item">
      <button
        type="button"
        :aria-label="$t('component.pagination.next')"
        class="border border-base-border border-r-0 px-2 py-1.5 cursor-pointer min-w-2"
        :disabled="currentPage === pages || !pages"
        @click="() => currentPage++"
      >
        ›
      </button>
    </li>
    <li role="presentation">
      <button
        type="button"
        :disabled="currentPage === pages || !pages"
        :aria-label="$t('component.pagination.last')"
        class="border border-base-border rounded-r-md px-2 py-1.5 cursor-pointer"
        @click="() => (currentPage = pages)"
      >
        »
      </button>
    </li>
  </ul>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  modelValue: {
    type: Number,
    required: true
  },

  total: {
    type: Number,
    required: true
  },

  per: {
    type: Number,
    required: true
  },

  rangePages: {
    type: Number,
    default: 5
  }
})

const emit = defineEmits(['update:modelValue', 'select'])

const pages = computed(() => Math.ceil(props.total / props.per))
const currentPage = computed({
  get: () => props.modelValue,
  set: (value) => {
    emit('select', value)
    emit('update:modelValue', value)
  }
})

// Page numbers shown are those strictly between rangeMin and rangeMax, as in
// the package: the current page and four on either side.
const rangeMax = computed(() => props.modelValue + props.rangePages)
const rangeMin = computed(() => props.modelValue - props.rangePages)

function pageButtonClass(n) {
  return [
    'border',
    'px-2',
    'py-1.5',
    'cursor-pointer',
    'border-r-0',
    'tabular-nums',
    'border-base-border',
    currentPage.value === n
      ? 'text-primary-content bg-primary'
      : 'text-base-content'
  ]
}
</script>

<style scoped>
.tp-pagination button {
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.tp-pagination button:not(:disabled):hover {
  background-color: var(--tp-base-muted);
}
</style>
