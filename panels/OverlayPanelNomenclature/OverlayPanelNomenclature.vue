<!--
  The package's nomenclature panel, unchanged, with the UUIDs TaxonWorks
  prints in the type-material lines removed from its rendered HTML. Catalog
  numbers stay. Hovering an entry highlights its source in the nomenclature
  references panel. See readme.md.
-->
<template>
  <div
    ref="rootRef"
    class="contents"
  >
    <PackagePanel v-bind="$attrs" />
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import packagePanel from '@/modules/otus/components/Panel/PanelNomenclature/main.js'
import { stripUuidsInElement } from './lib/stripUuids.js'
import { useNomenclatureSourceHover } from '../_shared/nomenclatureSourceHover.js'

defineOptions({ inheritAttrs: false })

const PackagePanel = packagePanel.component
const rootRef = ref(null)
let observer = null

useNomenclatureSourceHover(rootRef, 'citations')

// Package markup: each catalog row is `<li><span title v-html /><p v-html />`,
// the `<p>` holding the type-material line.
function clean(root) {
  root.querySelectorAll('li > p').forEach(stripUuidsInElement)
}

onMounted(() => {
  const root = rootRef.value
  if (!root) return

  clean(root)
  observer = new MutationObserver(() => clean(root))
  observer.observe(root, { childList: true, subtree: true, characterData: true })
})

onBeforeUnmount(() => observer?.disconnect())
</script>
