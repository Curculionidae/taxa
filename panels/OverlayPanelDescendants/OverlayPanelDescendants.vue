<!--
  The package's own descendants panel, unchanged, plus curator-mode
  "Edit in TaxonWorks" pencils on every taxon name and synonym, added to its
  rendered HTML (lib/decorateTree.js); "Edit taxon name" after "No records found.".
  For everyone: synonyms of the descendants are not clickable, only the page's
  own synonyms and all valid names are (scoped style below). See readme.md.
-->
<template>
  <div
    ref="rootRef"
    class="contents pp-descendants"
  >
    <PackagePanel v-bind="$attrs" />
  </div>
</template>

<script setup>
import { ref, useAttrs } from 'vue'
import packagePanel from '@/modules/otus/components/Panel/PanelDescendants/main.js'
import { twEditUrl } from '../_shared/curatorMode/curatorMode.js'
import { useOverlayPencils } from '../_shared/curatorMode/overlayPencils.js'
import { nameIdLoader } from './lib/nameIdLoader.js'
import { decorateEmpty, decorateTree } from './lib/decorateTree.js'

defineOptions({ inheritAttrs: false })

const PackagePanel = packagePanel.component
const attrs = useAttrs()
const rootRef = ref(null)
const busy = new WeakSet()

useOverlayPencils(rootRef, (root) => {
  decorateTree(root, nameIdLoader, twEditUrl.taxonName, busy)
  decorateEmpty(root, attrs.taxonId ?? attrs['taxon-id'], twEditUrl.taxonName)
})
</script>

<style scoped>
/*
  Synonyms of the descendants, at any depth (in a genus: the species'
  synonyms), read as plain text, so the valid names stand out. The page's own
  synonyms and every valid name stay links. CSS only, the package markup stays
  as it is: no hydration mismatch, and curator mode still finds every name
  (lib/decorateTree.js reads the hrefs) and keeps its pencils ([data-tw-edit]).

  Markup: top ul.tree > li (the page's name) > ul.synonyms (its synonyms)
                                            > ul.tree > li (a direct descendant)
                                                         > ul.synonyms, ul.tree
*/
.pp-descendants :deep(ul.tree ul.tree ul.synonyms a:not([data-tw-edit])) {
  color: inherit;
  text-decoration: none;
  cursor: text;
  pointer-events: none;
}
</style>
