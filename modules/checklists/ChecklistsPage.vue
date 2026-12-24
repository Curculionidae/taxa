<template>
  <main class="min-h-screen bg-base-background text-base-content">
    <header class="border-b border-base-border/40 bg-base-foreground">
      <div class="container mx-auto box-border flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-3">
        <h1 class="text-2xl font-bold">
          Country checklists
        </h1>
        <p
          class="box-border flex items-center gap-1.5 self-center rounded-md border border-warning bg-base-foreground px-2 py-0.5 text-xs text-base-content"
          role="note"
        >
          <svg
            class="h-4 w-4 shrink-0 text-warning"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
            <path d="M12 9v4" />
            <path d="M12 17h.01" />
          </svg>
          Distribution data is generally incomplete
        </p>
        <p class="text-sm text-base-content/70">
          Weevil species reported in each country. Counts are distinct species in the occurrence records.
          <template v-if="checklistUpdated">Checklists are compiled from cached data, last updated {{ checklistUpdated }}.</template>
          <!-- Curator mode only: the same red and black as "Leave curator mode"
               (panels/_shared/curatorMode/CuratorModeButton.vue), so it reads as a curator tool. -->
          <RouterLink
            v-if="isCuratorMode"
            :to="{ name: 'checklists-curator' }"
            class="ml-2 inline-block whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium pp-curator-button focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            How records are placed (curator)
          </RouterLink>
        </p>
      </div>
    </header>

    <div class="container mx-auto box-border min-w-0 px-4 pt-4">
      <div class="flex flex-wrap items-start gap-3 rounded-lg border border-base-border bg-base-foreground p-4">
        <div class="min-w-[14rem] flex-1 sm:max-w-sm">
          <label class="block text-sm font-semibold" for="distribution-country">
            Country or area
          </label>
          <div class="relative mt-1">
          <select
            id="distribution-country"
            :class="{ 'pr-16': selectedCountry }"
            class="box-border block w-full min-w-0 max-w-full rounded-md border border-base-border bg-base-foreground px-3 py-2 font-normal focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            :value="selectedCountryOption"
            @change="selectCountry($event.target.value)"
          >
            <option value="">Select a country</option>
            <option
              v-for="country in countries"
              :key="country.key"
              :value="country.name"
            >
              {{ countryDisplayName(country.name) }} ({{ country.count }})
            </option>
          </select>
          <button
            v-if="selectedCountry"
            class="absolute right-8 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-lg leading-none text-base-soft hover:bg-base-muted hover:text-base-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            type="button"
            title="Clear the country or area"
            aria-label="Clear the country or area"
            @click="selectCountry('')"
          >×</button>
          </div>
        </div>

        <div v-if="subdivisionOptions.length" class="min-w-[14rem] flex-1 sm:max-w-sm">
          <label class="block text-sm font-semibold" for="distribution-region">
            {{ regionLabel }}
          </label>
          <select
            id="distribution-region"
            class="mt-1 box-border block w-full min-w-0 max-w-full rounded-md border border-base-border bg-base-foreground px-3 py-2 font-normal focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            :value="selectedSubdivision"
            @change="selectRegion($event.target.value)"
          >
            <option value="">
              {{ isAssociatedAreaSelection ? `Choose a ${regionLabel.toLocaleLowerCase()}` : `All of ${countryDisplayName(selectedCountry)}` }}
            </option>
            <option
              v-for="region in subdivisionOptions"
              :key="region.key"
              :value="region.name"
            >
              {{ countryDisplayName(region.name) }}<template v-if="region.count !== null"> ({{ region.count }})</template>
            </option>
          </select>
        </div>

        <div v-if="associatedAreaOptions.length" class="min-w-[14rem] flex-1 sm:max-w-sm">
          <label class="block text-sm font-semibold" for="distribution-associated-area">
            Territory or associated area
          </label>
          <select
            id="distribution-associated-area"
            class="mt-1 box-border block w-full min-w-0 max-w-full rounded-md border border-base-border bg-base-foreground px-3 py-2 font-normal focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            :value="selectedAssociatedArea"
            @change="selectRegion($event.target.value)"
          >
            <option value="">
              {{ selectedRegion && !isAssociatedAreaSelection ? 'Choose a territory or associated area' : 'No territory or associated area selected' }}
            </option>
            <option
              v-for="area in associatedAreaOptions"
              :key="area.key"
              :value="area.name"
            >
              {{ countryDisplayName(area.name) }} ({{ area.count }})
            </option>
          </select>
        </div>

        <div class="min-w-[14rem] flex-1 sm:max-w-sm">
          <label class="block text-sm font-semibold" for="taxon-filter">Taxon</label>
          <div class="relative mt-1">
            <!-- The chosen taxon sits inside the field as a chip, before the text input. -->
            <div class="box-border flex w-full min-w-0 max-w-full items-center gap-1.5 rounded-md border border-base-border bg-base-foreground px-1.5 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary">
            <span
              v-if="higherTaxonFilter"
              class="ml-0.5 inline-flex max-w-[60%] shrink-0 items-center gap-1 rounded-full border border-base-border bg-base-muted py-0.5 pl-2.5 pr-0.5 text-sm"
              :title="!selectedCountry && !taxaIndexFailed ? 'The map and the country list count this taxon.' : undefined"
            >
              <span class="truncate">{{ higherTaxonFilter.rank }} <span :class="{ italic: higherTaxonFilter.rank === 'genus' }">{{ higherTaxonFilter.name }}</span></span>
              <button
                type="button"
                class="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full hover:bg-base-border"
                :aria-label="`Remove the ${higherTaxonFilter.name} filter`"
                @click="setHigherTaxonFilter(null)"
              >×</button>
            </span>
            <input
              id="taxon-filter"
              v-model="taxonQuery"
              class="box-border block w-full min-w-0 flex-1 border-0 bg-transparent px-1.5 py-[7px] text-base placeholder:text-base-content/45 focus:outline-none"
              type="search"
              :placeholder="higherTaxonFilter ? 'Another taxon' : 'Genus, tribe, subfamily or family'"
              autocomplete="off"
              role="combobox"
              aria-autocomplete="list"
              aria-controls="higher-taxon-suggestions"
              :aria-expanded="suggestionsOpen && higherTaxonSuggestions.length > 0"
              :aria-activedescendant="activeSuggestion >= 0 ? `higher-taxon-${activeSuggestion}` : undefined"
              @input="suggestionsOpen = true"
              @focus="suggestionsOpen = true; loadTaxaIndex()"
              @blur="suggestionsOpen = false"
              @keydown="onTaxonFilterKeydown"
            />
            </div>
            <ul
              v-if="suggestionsOpen && higherTaxonSuggestions.length"
              id="higher-taxon-suggestions"
              class="absolute left-0 right-0 z-[1000] mt-1 max-h-72 overflow-y-auto rounded-md border border-base-border bg-base-foreground py-1 text-sm shadow-lg"
              role="listbox"
              aria-label="Higher taxa"
            >
              <li
                v-for="(taxon, index) in higherTaxonSuggestions"
                :id="`higher-taxon-${index}`"
                :key="taxon.key"
                role="option"
                :aria-selected="index === activeSuggestion"
                class="flex cursor-pointer items-baseline justify-between gap-3 px-3 py-1.5 hover:bg-base-muted"
                :class="{ 'bg-base-muted': index === activeSuggestion }"
                @mousedown.prevent="chooseHigherTaxon(taxon)"
              >
                <span :class="{ italic: taxon.rank === 'genus' }">{{ taxon.name }}</span>
                <span class="shrink-0 text-xs text-base-soft">{{ taxon.rank }}, {{ taxon.count }} {{ suggestionsAreLocal ? 'here' : 'taxa' }}</span>
              </li>
            </ul>
          </div>
          <p v-if="higherTaxonFilter && taxaIndexFailed" class="mt-2 text-xs text-danger" role="status">
            The counts for this taxon could not be loaded, so the map and the country list show all taxa.
          </p>
          <p v-if="taxonNotFound" class="mt-2 text-xs text-danger" role="status">
            The taxon “{{ taxonNotFound }}” in the link was not found; all taxa are shown.
          </p>
        </div>

        <p
          v-if="countsLoading"
          class="self-end pb-2 text-xs text-base-content/60"
          role="status"
        >
          Loading country species counts…
        </p>
        <p
          v-else-if="countsError"
          class="self-end pb-2 text-sm text-danger"
          role="alert"
        >
          {{ countsError }}
          <button
            class="ml-1 font-semibold underline"
            type="button"
            @click="retryLoading"
          >Retry</button>
        </p>
      </div>
    </div>

    <section class="container mx-auto box-border grid min-w-0 gap-4 px-4 py-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(21rem,0.85fr)]">
      <div class="flex min-w-0 flex-col gap-4">
        <section
          v-if="selectedCountry"
          aria-label="Checklist selection" class="flex min-w-0 flex-col gap-4 rounded-lg border border-base-border bg-base-foreground p-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex min-w-0 items-baseline gap-3">
              <h2 class="flex items-center gap-2 text-xl font-semibold">
                <img
                  v-if="countryCode(mapSelectionName)"
                  class="h-4 w-6 shrink-0 rounded-sm object-cover"
                  :src="`https://flagcdn.com/w40/${countryCode(mapSelectionName)}.png`"
                  alt=""
                  aria-hidden="true"
                />
                <span>{{ pageTitle }}</span>
              </h2>
              <span class="shrink-0 text-sm tabular-nums text-base-content/65">
                {{ displayedSpeciesCount }} species
              </span>
            </div>
            <button
              v-if="selectedRegion"
              class="text-xs font-medium text-secondary hover:underline"
              type="button"
              @click="selectRegion('')"
            >{{ isAssociatedAreaSelection ? `← ${countryDisplayName(selectedCountry)}` : `← All of ${countryDisplayName(selectedCountry)}` }}</button>
            <div
              v-if="!countryLoading && !countryError && species.length"
              class="flex flex-wrap items-center gap-2"
            >
              <span class="text-xs text-base-content/55">Download</span>
              <button
                class="rounded-md border border-base-border px-2.5 py-1.5 text-xs font-medium hover:bg-base-muted/40"
                type="button"
                title="Export the full country checklist as CSV, including taxa, evidence, and citations."
                @click="downloadCountryCSV"
              >CSV</button>
              <button
                class="rounded-md border border-base-border px-2.5 py-1.5 text-xs font-medium hover:bg-base-muted/40"
                type="button"
                title="Export the full country checklist as plain text."
                @click="downloadCountryText"
              >Plain text</button>
              <button
                class="rounded-md border border-base-border px-2.5 py-1.5 text-xs font-medium hover:bg-base-muted/40"
                type="button"
                title="Export a formatted country checklist for Word and other word processors."
                @click="downloadCountryRtf"
              >RTF</button>
            </div>
          </div>

        </section>

        <section aria-label="Weevil species world map" class="min-w-0 rounded-lg border border-base-border bg-base-foreground p-3">
          <div class="relative overflow-hidden rounded-lg bg-base-foreground ring-1 ring-base-border/50">
            <ClientOnly>
              <ChecklistMap
                ref="countryMapRef"
                v-if="countryGeoJson"
                class="country-checklist-map h-[26rem] max-h-[26rem] sm:h-[30rem] sm:max-h-[30rem] xl:h-[max(20rem,calc(100vh-27rem))] xl:max-h-none"
                dragging
                :zoom="2"
                :center="[15, 0]"
                :geojson="countryGeoJson"
                :geojson-options="geojsonOptions"
                @geojson:ready="onCountryMapReady"
              />
              <VSpinner
                v-if="countsLoading"
                class="absolute left-1/2 top-4 z-[500] -translate-x-1/2"
              />
            </ClientOnly>
            <p
              v-if="mapError"
              class="px-4 py-3 text-sm text-danger"
              role="alert"
            >
              {{ mapError }}
            </p>
          </div>

          <div class="mt-3 flex flex-wrap gap-2" role="group" aria-label="Map view">
            <button
              class="rounded-md border border-base-border bg-base-foreground px-3 py-2 text-sm font-medium hover:bg-base-muted/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
              type="button"
              :disabled="!mapReady"
              @click="showWorldView"
            >World view</button>
            <button
              class="rounded-md border border-base-border bg-base-foreground px-3 py-2 text-sm font-medium hover:bg-base-muted/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-50"
              type="button"
              :disabled="!mapReady || !selectedCountry"
              :title="selectedCountry ? `Return to ${selectionLabel}` : 'Select a country or area first'"
              @click="syncMapSelection"
            >Return to selection</button>
          </div>

          <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-base-content/70">
            <span class="font-semibold">Reported species</span>
            <span
              v-for="step in legend"
              :key="step.label"
              class="inline-flex items-center gap-1.5"
            >
              <span
                class="h-3 w-3 rounded-sm ring-1 ring-base-border"
                :style="{ backgroundColor: `var(${step.token})`, opacity: step.max === 0 ? 0.48 : 0.88 }"
              />
              {{ step.label }}
            </span>
            <span class="text-base-content/55">Click a country to view its checklist. For the United States, Canada, Australia, China and Russia, click a state or province to narrow it.</span>
          </div>
          <p class="mt-3 text-xs text-base-soft">
            This feature was adapted from
            <a
              href="https://jrpletch.github.io/fleasoftheworld/"
              target="_blank"
              rel="noopener"
              class="text-secondary hover:underline"
            >Fleas of the World Online</a>.
          </p>
        </section>
      </div>

      <aside class="min-w-0 rounded-lg border border-base-border bg-base-foreground p-4">
        <template v-if="selectedCountry">
          <div
            class="mb-3 flex border-b border-base-border/60"
            role="tablist"
            aria-label="Country checklist views"
          >
            <button
              id="country-tab-species"
              class="border-b-2 px-3 py-2 text-sm font-medium"
              :class="activeCountryTab === 'species' ? 'border-secondary text-base-content' : 'border-transparent text-base-content/60 hover:text-base-content'"
              type="button"
              role="tab"
              :aria-selected="activeCountryTab === 'species'"
              aria-controls="country-panel-species"
              @click="activeCountryTab = 'species'"
            >Species checklist</button>
            <button
              id="country-tab-references"
              class="border-b-2 px-3 py-2 text-sm font-medium"
              :class="activeCountryTab === 'references' ? 'border-secondary text-base-content' : 'border-transparent text-base-content/60 hover:text-base-content'"
              type="button"
              role="tab"
              :aria-selected="activeCountryTab === 'references'"
              aria-controls="country-panel-references"
              @click="activeCountryTab = 'references'"
            >References</button>
          </div>
          <p
            v-if="countryLoading"
            class="mt-4 text-sm text-base-content/65"
            role="status"
          >
            Loading checklist and references…
          </p>
          <p
            v-else-if="countryError"
            class="mt-3 text-sm text-danger"
            role="alert"
          >
            {{ countryError }}
          </p>
              <section
                v-else-if="activeCountryTab === 'species'"
                id="country-panel-species"
                role="tabpanel"
                aria-labelledby="country-tab-species"
              >
                <template v-if="species.length">
                  <input
                    id="species-filter"
                    v-model="speciesFilter"
                    class="box-border block w-full min-w-0 max-w-full rounded-md border border-base-border bg-base-foreground px-3 py-2 text-sm placeholder:text-base-content/45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    type="search"
                    placeholder="Filter by species name"
                    aria-label="Filter the species and subspecies checklist by name"
                    autocomplete="off"
                  />
                  <p class="mt-2 text-xs text-base-content/55">
                    {{ filteredSpecies.filter((taxon) => !taxon.reassessed).length }} of {{ species.filter((taxon) => !taxon.reassessed).length }} listed taxa<template v-if="species.some((taxon) => taxon.reassessed)">, plus reassessed ones, not counted</template>
                  </p>
                  <ul class="mt-2 max-h-[28rem] divide-y divide-base-border/50 overflow-y-auto border-y border-base-border/50 xl:max-h-[calc(100vh-12rem)] xl:min-h-[12rem]">
                    <template
                      v-for="row in filteredSpeciesRows"
                      :key="row.key"
                    >
                    <li
                      v-if="row.type === 'heading' && row.rank === 'family'"
                      class="sticky top-0 z-10 bg-base-muted px-2 py-1.5 text-xs font-semibold uppercase tracking-wide text-base-content/75"
                    >
                      {{ row.name }}
                      <span class="ml-1 font-normal normal-case text-base-content/55">({{ row.count }})</span>
                    </li>
                    <li
                      v-else-if="row.type === 'heading'"
                      class="pb-1 pr-2 text-sm"
                      :class="HEADING_INDENT[row.rank]"
                    >
                      <span class="text-xs text-base-soft">{{ HEADING_LABELS[row.rank] }}</span>
                      <span class="ml-1 font-semibold" :class="{ italic: row.rank === 'genus' }">{{ row.name }}</span>
                      <span class="ml-1 text-xs text-base-soft">({{ row.count }})</span>
                    </li>
                    <template v-else>
                    <li
                      v-for="taxon in [row.item]"
                      :key="taxon.key"
                      class="py-2.5 pl-7 pr-2 text-sm"
                      :class="{ 'border-l-4 border-danger bg-danger/10 pl-6': taxon.reassessed }"
                    >
                      <RouterLink
                        v-if="taxon.otuId"
                        :to="{ name: 'otus-id-overview', params: { id: taxon.otuId } }"
                        target="_blank"
                        rel="noopener"
                        class="font-medium italic text-secondary hover:underline"
                      >{{ taxon.name }}</RouterLink>
                      <span v-else class="font-medium italic">{{ taxon.name }}</span>
                      <span v-if="taxon.authorship" class="ml-1 text-base-content/75">{{ taxon.authorship }}</span>
                      <span
                        v-if="taxon.adventive"
                        class="ml-1.5 inline-block rounded-full px-2 py-0.5 text-xs font-medium"
                        :style="ADVENTIVE_CHIP_STYLE"
                        title="Tagged as adventive (introduced) in TaxonWorks"
                      >Adventive</span>
                      <span
                        v-if="taxon.endemic"
                        class="ml-1.5 inline-block rounded-full border border-base-border px-2 py-0.5 text-xs font-medium"
                        title="Tagged as endemic in TaxonWorks: known only from here"
                      >Endemic</span>
                      <div v-if="taxon.reassessments.length" class="mt-1 text-xs">
                        <span class="font-semibold" :class="taxon.reassessed ? 'text-danger' : 'text-base-content/75'">{{ taxon.reassessed ? 'Reassessed, not counted:' : 'Reassessed record:' }}</span>
                        <template v-for="(reassessment, index) in taxon.reassessments" :key="reassessment.text">
                          <span v-if="index" aria-hidden="true">; </span>
                          {{ reassessment.text }}<span v-if="reassessment.sources.length" class="text-base-content/75"> ({{ reassessment.sources.join('; ') }})</span>
                        </template>
                      </div>
                      <button
                        :id="`record-count-${taxon.key}`"
                        class="ml-1 text-xs text-secondary hover:underline"
                        type="button"
                        :aria-expanded="expandedTaxonKey === taxon.key"
                        :aria-controls="`record-sources-${taxon.key}`"
                        @click="expandedTaxonKey = expandedTaxonKey === taxon.key ? '' : taxon.key"
                      >{{ recordEvidenceByTaxon.get(taxon.key)?.total ?? 0 }} {{ recordEvidenceByTaxon.get(taxon.key)?.total === 1 ? 'record' : 'records' }}</button>
                      <div
                        v-if="expandedTaxonKey === taxon.key"
                        :id="`record-sources-${taxon.key}`"
                        class="mt-2 border-l-2 border-secondary/50 pl-3 text-xs text-base-content/75"
                      >
                        <p
                          v-if="recordEvidenceByTaxon.get(taxon.key)"
                          class="mb-1 font-medium"
                        >
                          <span v-if="recordEvidenceByTaxon.get(taxon.key).citations">
                            {{ recordEvidenceByTaxon.get(taxon.key).citations }} {{ recordEvidenceByTaxon.get(taxon.key).citations === 1 ? 'citation' : 'citations' }}
                          </span>
                          <span
                            v-if="recordEvidenceByTaxon.get(taxon.key).citations && recordEvidenceByTaxon.get(taxon.key).specimens"
                            aria-hidden="true"
                          > · </span>
                          <span v-if="recordEvidenceByTaxon.get(taxon.key).specimens">
                            {{ recordEvidenceByTaxon.get(taxon.key).specimens }} {{ recordEvidenceByTaxon.get(taxon.key).specimens === 1 ? 'occurrence' : 'occurrences' }}
                          </span>
                        </p>
                        <ul
                          v-if="sourcesByTaxon.get(taxon.key)?.length"
                          class="space-y-1.5"
                        >
                          <li
                            v-for="source in sourcesByTaxon.get(taxon.key)"
                            :key="source.key"
                          >
                            <template v-if="source.type === 'reference'">
                              <template v-if="source.place">
                                <span class="font-medium">{{ source.place }}</span>
                                <span aria-hidden="true"> · </span>
                              </template>
                              <template v-if="source.citations.length">
                                <template
                                  v-for="(citation, index) in source.citations"
                                  :key="citation.key"
                                >
                                  <button
                                    class="text-secondary hover:underline"
                                    type="button"
                                    :aria-label="`${source.place ? `${source.place}: ` : ''}${citation.short}; show full citation`"
                                    @click="openCitation(citation, source.place)"
                                  >{{ citation.short }}</button>
                                  <span v-if="index < source.citations.length - 1" aria-hidden="true">; </span>
                                </template>
                              </template>
                              <span v-else class="text-base-content/55">No citation recorded</span>
                            </template>
                            <template v-else>
                              <span class="font-medium">Specimen:</span>
                              {{ source.label }}
                            </template>
                          </li>
                        </ul>
                        <p v-else>No citation or specimen details are available for these records.</p>
                      </div>
                    </li>
                    </template>
                    </template>
                  </ul>
                </template>
                <p v-else class="text-sm text-base-content/65">
                  No weevil species occurrence records are currently indexed for {{ selectionLabel }}.
                </p>
              </section>

              <section
                v-else
                id="country-panel-references"
                role="tabpanel"
                aria-labelledby="country-tab-references"
              >
                <p
                  v-if="checklistReferences.length"
                  class="text-xs text-base-content/55"
                >
                  {{ checklistReferences.length }} {{ checklistReferences.length === 1 ? 'reference' : 'references' }}<template v-if="higherTaxonFilter || speciesFilter.trim()"> for the taxa shown by the filter</template>, most taxa first. Each shows the taxa it is cited for.
                </p>
                <ol v-if="checklistReferences.length" class="mt-2 max-h-[28rem] space-y-3 overflow-y-auto pr-2 xl:max-h-[calc(100vh-12rem)] xl:min-h-[12rem]">
                  <li
                    v-for="reference in checklistReferences"
                    :key="reference.full"
                    class="border-l-2 border-secondary/60 pl-3 text-sm"
                  >
                    <p class="leading-relaxed">{{ reference.full }}</p>
                    <button
                      :id="`${reference.key}-count`"
                      class="mt-1 text-xs text-secondary hover:underline"
                      type="button"
                      :aria-expanded="expandedReferenceKey === reference.key"
                      :aria-controls="`${reference.key}-taxa`"
                      @click="expandedReferenceKey = expandedReferenceKey === reference.key ? '' : reference.key"
                    >{{ reference.taxa.length }} taxa</button>
                    <ul
                      v-if="expandedReferenceKey === reference.key"
                      :id="`${reference.key}-taxa`"
                      class="mt-2 space-y-1 border-l-2 border-base-border/70 pl-3"
                    >
                      <li
                        v-for="taxon in reference.taxa"
                        :key="taxon.key"
                        class="text-sm"
                      >
                        <RouterLink
                          v-if="taxon.otuId"
                          :to="{ name: 'otus-id-overview', params: { id: taxon.otuId } }"
                          target="_blank"
                          rel="noopener"
                          class="italic text-secondary hover:underline"
                        >{{ taxon.name }}</RouterLink>
                        <span v-else class="italic">{{ taxon.name }}</span>
                        <span v-if="taxon.authorship" class="ml-1 text-base-content/65">{{ taxon.authorship }}</span>
                        <span class="ml-2 text-xs text-base-content/55">{{ taxon.evidenceLabel }}</span>
                      </li>
                    </ul>
                  </li>
                </ol>
                <p v-else class="text-sm text-base-content/65">
                  No cited references are currently indexed for {{ selectionLabel }}.
                </p>
              </section>
        </template>
        <p
          v-else
          class="text-sm text-base-content/65"
        >
          Select a country on the map or from the list to see its checklist and references.
        </p>
      </aside>
    </section>
    <Teleport to="body">
      <VModal
        v-if="activeCitation"
        @close="activeCitation = null"
      >
        <template #header>
          <span class="italic">{{ activeCitation.short }}</span>
          <span v-if="activeCitation.place" class="ml-2 text-sm font-normal text-base-content/60">{{ activeCitation.place }}</span>
        </template>
        <div class="px-4 pb-4 text-sm leading-relaxed">
          <p
            v-for="fullReference in activeCitation.fullReferences"
            :key="fullReference"
            class="mb-3 last:mb-0"
          >{{ fullReference }}</p>
        </div>
      </VModal>
    </Teleport>
  </main>
</template>

<script setup>
// Ported from Fleas of the World (https://github.com/jrpletch/fleasoftheworld,
// pages/checklists.vue at 2afe35c), used with permission. Changes: weevil
// wording, project-name exports, colour steps scaled to the counts, map colours
// as --pp-checklist-* tokens with the original colours (modules/checklists/data/checklist-tokens.css).
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { expandChecklist } from './data/compact.js'
import { prepareCountryMapData, prepareSubdivisionMapData, wrappedCountryBounds } from './data/mapWrapping.js'
import ChecklistMap from './components/ChecklistMap.vue'
import { useCuratorMode } from '../../panels/_shared/curatorMode/curatorMode.js'
import { ADVENTIVE_CHIP_STYLE } from '../../panels/_shared/adventive.js'
import '../../panels/_shared/panel-tokens.css'
import '../../panels/_shared/curatorMode/curator-button.css'
import './data/checklist-tokens.css'

const {
  base_url = '/',
  project_name: projectName = 'Curculionidae of the World Online',
  project_authors: projectAuthors = ''
} = __APP_ENV__

// Curator mode adds a link to the curator page (CuratorPage.vue).
const isCuratorMode = useCuratorMode()

const exportPrefix = projectName.replace(/[^A-Za-z0-9]+/g, '')

// Map colours are --pp-checklist-* tokens (modules/checklists/data/checklist-tokens.css).
// Leaflet needs literal colour strings, so resolve them when styling.
function cssVar(name) {
  if (typeof document === 'undefined') return ''
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

// Colour steps scaled to the highest count on the map under the current
// filter (all taxa, or e.g. Lixini with at most 58 per country). Bin edges at
// about 1/16, 1/4 and 9/16 of the maximum, rounded to a unit that fits their
// size (1, 5, 10, 50, 100 ...): species counts are very skewed, so the steps
// widen as they rise and the few rich countries do not leave the rest in the
// palest green. 0 keeps its own colour; the top step is always the darkest.
function niceNumber(value) {
  if (value < 10) return Math.max(1, Math.round(value))
  const power = 10 ** Math.floor(Math.log10(value))
  const unit = value < 5 * power ? power / 2 : power
  return Math.round(value / unit) * unit
}

const legend = computed(() => {
  const highest = Math.max(0, ...countryCounts.value.values())
  const edges = highest <= 4
    ? Array.from({ length: Math.max(0, highest - 1) }, (_, index) => index + 1)
    : [...new Set([1 / 16, 1 / 4, 9 / 16].map((share) => niceNumber(highest * share)))].filter((edge) => edge < highest)
  const steps = []
  let from = 1
  for (const edge of edges) {
    steps.push({ label: from === edge ? `${edge}` : `${from}–${edge}`, max: edge })
    from = edge + 1
  }
  if (highest >= from) steps.push({ label: from === highest ? `${highest}` : `${from}+`, max: Infinity })
  const tokens = ['--pp-checklist-1', '--pp-checklist-2', '--pp-checklist-3', '--pp-checklist-4'].slice(-steps.length)
  return [
    { label: '0', max: 0, token: '--pp-checklist-0' },
    ...steps.map((step, index) => ({ ...step, token: tokens[index] }))
  ]
})

const countryGeoJson = ref(null)
const countryMapRef = ref(null)
const mapReady = ref(false)
const mapLayers = new Map()
const countriesByKey = ref(new Map())
const checklistFileByKey = ref(new Map()) // country key -> file name in countries/ (index.json `file`)
const checklistUpdated = ref('')
const checklistCountries = ref([])
// Resolves once index.json is in, so a country opened from the URL on load
// can look up its file.
let resolveIndexReady
const indexReady = new Promise((resolve) => { resolveIndexReady = resolve })
const totalCounts = ref(new Map()) // country key -> taxa (index.json)
const countsLoading = ref(true)
const countsError = ref('')
const mapError = ref('')
const selectedCountry = ref('')
const selectedRegion = ref('')
const subdivisionGeoJson = ref(null)
let subdivisionLayer = null
let subdivisionLayerCountryKey = ''
const subdivisionsShown = ref(false)
let subdivisionLayerRequestId = 0
let mapSelectionRequestId = 0
let loadedCountry = null
const REGION_LABELS = {
  'united states': 'State',
  canada: 'Province or territory',
  australia: 'State or territory',
  china: 'Province or region',
  russia: 'Administrative area',
  // Parts from the build (index.json `parts`), drawn from cached outlines.
  france: 'Part'
}
const countryLoading = ref(false)
const countryError = ref('')
const countryRows = ref([])
const citationsByOccurrence = ref(new Map())
const distributionPlacesByOccurrence = ref(new Map())
// TaxonWorks numbers each record type on its own: CollectionObject 5 and
// AssertedDistribution 5 are different records. Both maps above are keyed by
// type and id, so a specimen can never pick up a distribution's place.
function occurrenceKey(record) {
  return `${record.dwc_occurrence_object_type}:${record.dwc_occurrence_object_id}`
}
const speciesFilter = ref('')
const CLASSIFICATION_RANKS = ['family', 'subfamily', 'tribe', 'subtribe', 'genus']
// Sorted by the ranks that get headings: sorting by subtribe too (it has no
// heading) put genera out of order and could split one genus in two.
const TAXONOMIC_ORDER = ['family', 'subfamily', 'tribe', 'genus']
// Suggested from the lowest rank up, so a genus comes before a tribe.
const SUGGESTION_RANKS = ['genus', 'subtribe', 'tribe', 'subfamily', 'family']
const expandedTaxonKey = ref('')
const activeCountryTab = ref('species')
const expandedReferenceKey = ref('')
const activeCitation = ref(null)
const checklistCitationUrl = ref('')
const citationAccessDate = ref('')
let countryRequestId = 0
let pendingCountryScrollY = null

// Name variants mapped to one key. The checklist names come from the build
// (TaxonWorks names, modules/checklists/scripts/build.mjs ALIASES); the associated-area
// lists below use Natural Earth names, so a TaxonWorks name that differs needs
// an entry here to be grouped under its country.
const countryAliases = {
  'virgin islands, u.s.': 'united states virgin islands',
  macao: 'macao s.a.r',
  serbia: 'republic of serbia',
  'faeroe is.': 'faroe islands',
  macedonia: 'north macedonia',
  'french southern territories': 'french southern and antarctic lands',
  'réunion': 'reunion',
  'saint barthélemy': 'saint barthelemy',
  'åland islands': 'aland',
  'timor-leste': 'east timor',
  'vatican city': 'vatican',
  curacao: 'curaçao',
  'hong kong sar': 'hong kong s.a.r.',
  'macao sar': 'macao s.a.r',
  'macao s.a.r.': 'macao s.a.r',
  swaziland: 'eswatini',
  korea: 'south korea',
  'dem. rep. korea': 'north korea',
  'w. sahara': 'western sahara',
  'bosnia and herz.': 'bosnia and herzegovina',
  'côte d\'ivoire': 'ivory coast',
  'eq. guinea': 'equatorial guinea',
  'hong kong': 'hong kong s.a.r.',
  'christmas island': 'indian ocean territories',
  'svalbard and jan mayen': 'svalbard and jan mayen',
  'south georgia and the south sandwich islands': 'south georgia and the islands',
  'cape verde': 'cabo verde',
  'united states of america': 'united states',
  usa: 'united states',
  'russian federation': 'russia',
  'czech republic': 'czechia',
  'korea, republic of': 'south korea',
  'republic of korea': 'south korea',
  'democratic people\'s republic of korea': 'north korea',
  'viet nam': 'vietnam',
  'iran, islamic republic of': 'iran',
  'tanzania, united republic of': 'tanzania',
  'united republic of tanzania': 'tanzania',
  'venezuela, bolivarian republic of': 'venezuela',
  'bolivia, plurinational state of': 'bolivia',
  'moldova, republic of': 'moldova',
  'lao people\'s democratic republic': 'laos',
  'syrian arab republic': 'syria',
  'taiwan, province of china': 'taiwan'
}

function countryKey(name) {
  const normalized = String(name || '').trim().toLocaleLowerCase().replace(/\s+/g, ' ')
  return countryAliases[normalized] || normalized
}

const COUNTRY_DISPLAY_NAMES = {
  'united states': 'United States',
  tanzania: 'Tanzania',
  'republic of serbia': 'Serbia',
  reunion: 'Réunion',
  'saint barthelemy': 'Saint Barthélemy',
  aland: 'Åland Islands',
  'south georgia and the islands': 'South Georgia and the South Sandwich Islands',
  'hong kong s.a.r.': 'Hong Kong',
  'macao s.a.r': 'Macao',
  vatican: 'Vatican City',
  'east timor': 'Timor-Leste',
  eswatini: 'Eswatini'
}

function countryDisplayName(name) {
  return COUNTRY_DISPLAY_NAMES[countryKey(name)] || name
}

const ASSOCIATED_AREAS_BY_SOVEREIGN = {
  'united states': {
    country: 'United States of America',
    areas: [
      'American Samoa', 'Guam', 'Northern Mariana Islands', 'Puerto Rico',
      'United States Minor Outlying Islands', 'United States Virgin Islands'
    ]
  },
  'united kingdom': {
    country: 'United Kingdom',
    areas: [
      'Anguilla', 'Bermuda', 'British Indian Ocean Territory', 'British Virgin Islands',
      'Cayman Islands', 'Falkland Islands', 'Gibraltar', 'Guernsey', 'Isle of Man',
      'Jersey', 'Montserrat', 'Pitcairn Islands', 'Saint Helena',
      'South Georgia and the Islands', 'Turks and Caicos Islands'
    ]
  },
  france: {
    country: 'France',
    areas: [
      'Clipperton Island', 'French Guiana', 'French Polynesia', 'French Southern and Antarctic Lands',
      'Guadeloupe', 'Martinique', 'Mayotte', 'New Caledonia', 'Reunion',
      'Saint Barthelemy', 'Saint Martin', 'Saint Pierre and Miquelon', 'Wallis and Futuna'
    ]
  },
  netherlands: {
    country: 'Netherlands',
    areas: ['Aruba', 'Bonaire', 'Bonaire, Saint Eustatius and Saba', 'Curaçao', 'Saba', 'Sint Eustatius', 'Sint Maarten']
  },
  denmark: {
    country: 'Denmark',
    areas: ['Faroe Islands', 'Greenland']
  },
  australia: {
    country: 'Australia',
    areas: [
      'Ashmore and Cartier Islands', 'Coral Sea Islands', 'Heard Island and McDonald Islands',
      'Indian Ocean Territories', 'Norfolk Island'
    ]
  },
  'new zealand': {
    country: 'New Zealand',
    areas: ['Cook Islands', 'Niue']
  },
  china: {
    country: 'China',
    areas: ['Hong Kong S.A.R.', 'Macao S.A.R']
  },
  norway: {
    country: 'Norway',
    areas: ['Bouvet Island', 'Svalbard and Jan Mayen']
  },
  finland: {
    country: 'Finland',
    areas: ['Aland']
  }
}

// Disputed or uninhabited features shown for context only.
const NON_SELECTABLE_AREAS = new Set([
  'siachen glacier', 'bir tawil', 'spratly islands', 'scarborough reef', 'bajo nuevo bank (petrel is.)',
  'serranilla bank', 'brazilian island', 'southern patagonian ice field'
])

const ASSOCIATED_AREA_PARENT_BY_KEY = new Map(
  Object.entries(ASSOCIATED_AREAS_BY_SOVEREIGN).flatMap(([sovereignKey, group]) => (
    group.areas.map((area) => [countryKey(area), sovereignKey])
  ))
)

function countryCode(name) {
  const feature = countryGeoJson.value?.features.find(
    (item) => countryKey(item.properties?.name) === countryKey(name)
  )
  const code = feature?.properties?.['ISO3166-1-Alpha-2']
  return /^[a-z]{2}$/i.test(code || '') ? code.toLowerCase() : ''
}

// Host plants recorded as field occurrences (nomenclaturalCode "icn") are not
// weevils and stay off the checklist.
function isSpeciesRecord(record) {
  return /species/i.test(String(record.taxonRank || ''))
    && Boolean(record.scientificName)
    && String(record.nomenclaturalCode || '').toLowerCase() !== 'icn'
}

// One entry per name: TaxonWorks can have several OTUs of one taxon name
// (Larinus obtusus twice in Germany), which would list the species twice.
function speciesKey(record) {
  const name = `${String(record.scientificName || '').trim()} ${String(record.scientificNameAuthorship || '').trim()}`.trim().toLocaleLowerCase()
  if (name) return name
  return record.otu_id != null && record.otu_id !== '' ? String(record.otu_id) : ''
}

// Specimens and field occurrences (observations): the records that are not
// literature (asserted distributions).
function isOccurrenceRecord(record) {
  return record.dwc_occurrence_object_type === 'CollectionObject'
    || record.dwc_occurrence_object_type === 'FieldOccurrence'
    || record.basisOfRecord === 'PreservedSpecimen'
}

// Country outlines are the TaxonWorks areas themselves, from the species map's
// shape cache (public/map-shapes/, one file per area). index.json names the
// cached area of each country; a country no record uses directly (Spain: only
// its provinces) is not in that cache and comes from fallback-shapes.geojson.
async function fetchJson(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${response.status} ${url}`)
  return response.json()
}

// The outlines of the checklists filed under a country (index.json `of`:
// French Guiana under France), as boxes to cut out of the country's outline,
// which in TaxonWorks still holds them.
function excludedBoxes(country) {
  return checklistCountries.value
    .filter((other) => other.of === country.name && other.bbox)
    .map((other) => other.bbox)
}

// Drops the parts of a country's outline that lie in one of the boxes
// (overseas parts with a checklist of their own, e.g. French Guiana).
function withoutExcludedParts(geometry, boxes) {
  if (!boxes?.length || geometry?.type !== 'MultiPolygon') return geometry
  const inBox = (polygon) => {
    const ring = polygon[0]
    const lngs = ring.map(([lng]) => lng)
    const lats = ring.map(([, lat]) => lat)
    const lng = (Math.min(...lngs) + Math.max(...lngs)) / 2
    const lat = (Math.min(...lats) + Math.max(...lats)) / 2
    return boxes.some(([west, south, east, north]) => lng >= west && lng <= east && lat >= south && lat <= north)
  }
  return { ...geometry, coordinates: geometry.coordinates.filter((polygon) => !inBox(polygon)) }
}

let shapesRequestId = 0

async function loadCountryShapes() {
  // A Retry can start a second load while the first still runs; only the
  // newest may set the map.
  const requestId = ++shapesRequestId
  try {
    await indexReady
    const features = []
    const drawn = new Set()
    const queue = [...checklistCountries.value]
    await Promise.all(Array.from({ length: 12 }, async () => {
      while (queue.length) {
        const country = queue.shift()
        if (!country.shape) continue
        try {
          const geometry = await fetchJson(`${base_url}map-shapes/${country.shape}.json`)
          if (geometry) {
            drawn.add(country.name)
            features.push({
              type: 'Feature',
              properties: { name: country.name, 'ISO3166-1-Alpha-2': country.iso2 },
              geometry: withoutExcludedParts(geometry, excludedBoxes(country))
            })
          }
        } catch {
          // One missing outline leaves that country off the map, not the map.
        }
      }
    }))
    const fallback = await fetchJson(`${base_url}checklists/fallback-shapes.geojson`)
    // index.json `fallback` names the feature of a checklist without a cached
    // outline; it may be spelled like a synonym (Saint Barthelemy for Saint Barthélemy).
    const byFallback = new Map(checklistCountries.value.filter((country) => country.fallback).map((country) => [country.fallback, country]))
    for (const feature of fallback.features) {
      const country = byFallback.get(feature.properties.name)
      // Only where no cached outline was drawn, so a country is never drawn twice.
      if (!country || drawn.has(country.name)) continue
      features.push({ ...feature, properties: { name: country.name, 'ISO3166-1-Alpha-2': country.iso2 } })
    }
    if (requestId !== shapesRequestId) return
    if (!features.length) throw new Error('No country outlines.')
    countryGeoJson.value = prepareCountryMapData({ type: 'FeatureCollection', features })
  } catch {
    if (requestId === shapesRequestId) mapError.value = 'The world map could not be loaded. Use the country list to browse records.'
  }
}

// The checklist data is built ahead of time by modules/checklists/scripts/build.mjs
// (public/checklists/): index.json lists every checklist with its key, file
// name and taxon count, countries/<key>.json holds one checklist's records
// (after a `checklist` header the page does not need), taxa.json is keyed by
// the checklist key.
// Retry after index.json failed: the index first, then what waited on it
// (the world map and a country opened from the URL).
async function retryLoading() {
  await loadCountryCounts()
  if (countsError.value) return
  if (!countryGeoJson.value) {
    mapError.value = ''
    loadCountryShapes()
  }
  if (countryError.value && loadedCountry) loadCountry(loadedCountry)
}

async function loadCountryCounts() {
  countsLoading.value = true
  countsError.value = ''
  try {
    const response = await fetch(`${base_url}checklists/index.json`)
    if (!response.ok) throw new Error('Could not load the checklist index.')
    const index = await response.json()
    checklistUpdated.value = index.updated || ''
    checklistCountries.value = index.countries
    countriesByKey.value = new Map(index.countries.map((country) => [countryKey(country.name), [country.name]]))
    checklistFileByKey.value = new Map(index.countries.map((country) => [countryKey(country.name), country.file]))
    totalCounts.value = new Map(index.countries.map((country) => [countryKey(country.name), country.taxa]))
  } catch {
    countsError.value = 'Could not load the checklists. Please try again.'
  } finally {
    countsLoading.value = false
    resolveIndexReady()
  }
}

const countries = computed(() => {
  const options = new Map()
  for (const feature of countryGeoJson.value?.features || []) {
    const name = feature.properties?.name
    if (!name) continue
    const key = countryKey(name)
    const count = countryCounts.value.get(key) || 0
    if (!count && key !== countryKey(selectedCountry.value)) continue
    options.set(key, { key, name, count })
  }
  for (const [key, aliases] of countriesByKey.value) {
    const count = countryCounts.value.get(key) || 0
    // Under a taxon filter, countries without the taxon are left out.
    if (!options.has(key) && (count || !higherTaxonFilter.value || key === countryKey(selectedCountry.value))) {
      const name = [...aliases].sort((a, b) => a.localeCompare(b))[0]
      options.set(key, { key, name, count })
    }
  }
  if (selectedCountry.value && !options.has(countryKey(selectedCountry.value))) {
    options.set(countryKey(selectedCountry.value), {
      key: countryKey(selectedCountry.value),
      name: selectedCountry.value,
      count: selectedCountryCount.value
    })
  }
  return [...options.values()].sort((a, b) => (
    countryDisplayName(a.name).localeCompare(countryDisplayName(b.name))
  ))
})

const selectedCountryOption = computed(() => (
  countries.value.find((country) => country.key === countryKey(selectedCountry.value))?.name || ''
))

const associatedAreaParent = computed(() => selectedCountry.value)

const associatedAreaOptions = computed(() => {
  const parentKey = countryKey(associatedAreaParent.value)
  const group = ASSOCIATED_AREAS_BY_SOVEREIGN[parentKey]
  if (!group) return []
  return group.areas
    .map((name) => {
      const feature = countryGeoJson.value?.features.find(
        (item) => countryKey(item.properties?.name) === countryKey(name)
      )
      if (!feature?.properties?.name) return null
      const areaName = feature.properties.name
      const key = countryKey(areaName)
      return { key, name: areaName, count: countryCounts.value.get(key) || 0 }
    })
    .filter(Boolean)
    .sort((a, b) => countryDisplayName(a.name).localeCompare(countryDisplayName(b.name)))
})

const isAssociatedAreaSelection = computed(() => (
  ASSOCIATED_AREA_PARENT_BY_KEY.get(countryKey(selectedRegion.value)) === countryKey(selectedCountry.value)
))

const selectedAssociatedArea = computed(() => (
  isAssociatedAreaSelection.value
    ? associatedAreaOptions.value.find((area) => area.key === countryKey(selectedRegion.value))?.name || ''
    : ''
))

const mapSelectionName = computed(() => (
  isAssociatedAreaSelection.value ? selectedRegion.value : selectedCountry.value
))

// Under a taxon filter, once the country's records are in, from the list
// itself (so it stays right even when taxa.json did not load).
const selectedCountryCount = computed(() => (
  higherTaxonFilter.value && countryRows.value.length && !countryLoading.value
    ? taxonScopedSpecies.value.filter((taxon) => !taxon.reassessed).length
    : countryCounts.value.get(countryKey(selectedCountry.value)) || 0
))

function colorForCount(count) {
  const steps = legend.value
  return cssVar((steps.find((step) => count <= step.max) || steps[steps.length - 1]).token)
}

function countryStyle(feature) {
  const name = feature.properties?.name || ''
  if (NON_SELECTABLE_AREAS.has(countryKey(name))) {
    return { fill: true, fillColor: cssVar('--tp-base-muted'), fillOpacity: 0.35, color: cssVar('--tp-base-foreground'), weight: 0.6, opacity: 1, interactive: false }
  }
  const count = countryCounts.value.get(countryKey(name)) || 0
  const selected = countryKey(name) === countryKey(mapSelectionName.value)
  if (selected && subdivisionsShown.value) {
    if (selectedRegion.value && !isAssociatedAreaSelection.value) return { weight: 0, opacity: 0, fill: false }
    return { color: cssVar('--pp-checklist-selected'), weight: 3.5, opacity: 1, fill: false }
  }
  return {
    fill: true,
    opacity: 1,
    color: selected ? cssVar('--pp-checklist-selected') : cssVar('--tp-base-foreground'),
    weight: selected ? 3.5 : 0.6,
    fillColor: colorForCount(count),
    fillOpacity: count ? 0.88 : 0.48
  }
}

function refreshMapStyles() {
  const selectedKey = countryKey(selectedCountry.value)
  for (const [name, layer] of mapLayers) {
    layer.setStyle(countryStyle({ properties: { name } }))
    const element = layer.getElement?.()
    if (element) {
      // Only the selected country's outline ignores clicks, and only while its subdivisions are shown.
      element.style.pointerEvents = subdivisionsShown.value
        && !isAssociatedAreaSelection.value
        && countryKey(name) === selectedKey ? 'none' : ''
    }
  }
}

// Bounds of the main landmasses only, so far-flung islands and antimeridian
// crossings (Alaska's Aleutians, Chukotka, Chatham Islands) don't zoom out to the whole world.
function mainlandBounds(geometry) {
  if (!geometry) return null
  const polygons = geometry.type === 'Polygon'
    ? [geometry.coordinates]
    : geometry.type === 'MultiPolygon' ? geometry.coordinates : []
  const boxes = polygons.map((polygon) => {
    let south = 90, north = -90, west = 180, east = -180
    for (const [lng, lat] of polygon[0]) {
      south = Math.min(south, lat)
      north = Math.max(north, lat)
      west = Math.min(west, lng)
      east = Math.max(east, lng)
    }
    return { south, north, west, east, area: (north - south) * (east - west) }
  })
  if (!boxes.length) return null
  const largest = Math.max(...boxes.map((box) => box.area))
  const main = boxes.filter((box) => box.area >= largest * 0.05)
  const south = Math.min(...main.map((box) => box.south))
  const north = Math.max(...main.map((box) => box.north))
  const west = Math.min(...main.map((box) => box.west))
  const east = Math.max(...main.map((box) => box.east))
  return [[south, west], [north, east]]
}

// Canada's mainland extent would otherwise include the Arctic archipelago.
const COUNTRY_VIEW_OVERRIDES = {
  canada: [[41.5, -141.5], [70, -52]],
  // Trims the Arctic islands and far-eastern Chukotka so the mainland fills the map.
  russia: [[43, 28], [76, 170]]
}

function focusMapBounds(map, bounds, maxZoom) {
  const options = { padding: [24, 24], maxZoom }
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    map.fitBounds(bounds, { ...options, animate: false })
    return
  }
  map.flyToBounds(bounds, { ...options, duration: 0.55 })
}

function focusMapOnCountry() {
  const map = countryMapRef.value?.getMapObject()
  if (!map) return
  if (!selectedCountry.value) {
    const { center, zoom } = countryMapRef.value?.getWorldView?.() ?? { center: [15, 0], zoom: 2 }
    map.setView(center, zoom, { animate: false })
    return
  }

  const targetName = mapSelectionName.value
  const layer = [...mapLayers.entries()]
    .find(([name]) => countryKey(name) === countryKey(targetName))?.[1]
  const focusGeometry = layer?.feature?.checklistFocusGeometry || layer?.feature?.geometry
  const defaultBounds = COUNTRY_VIEW_OVERRIDES[countryKey(targetName)]
    || mainlandBounds(focusGeometry) || layer?.getBounds?.()
  const bounds = wrappedCountryBounds(layer?.feature, map.getCenter().lng, defaultBounds) || defaultBounds
  if (bounds && (Array.isArray(bounds) || bounds.isValid())) {
    // No layer when the outline failed to load (network, or a shape the weekly
    // map-shapes run removed): still zoom to the country's fixed view.
    layer?.bringToFront()
    focusMapBounds(map, bounds, 8)
  }
}

function onCountryMapReady() {
  mapReady.value = true
  syncMapSelection()
}

function countryTooltip(name) {
  const label = countryDisplayName(name)
  if (countsLoading.value) return `${label}: Loading species counts…`
  if (countsError.value) return `${label}: Counts unavailable`
  return `${label}: ${countryCounts.value.get(countryKey(name)) || 0} reported species`
}

function refreshCountryTooltips() {
  for (const layer of mapLayers.values()) {
    if (layer.isTooltipOpen()) layer.getTooltip().update()
  }
}

const geojsonOptions = () => ({
  style: countryStyle,
  onEachFeature: (feature, layer) => {
    const name = feature.properties?.name
    if (!name || NON_SELECTABLE_AREAS.has(countryKey(name))) return
    mapLayers.set(name, layer)
    layer.bindTooltip(() => countryTooltip(name), { sticky: true })
    layer.on('click', () => {
      const option = countries.value.find((country) => country.key === countryKey(name))
      selectCountry(option?.name || name)
    })
    layer.on('mouseover', (event) => event.target.setStyle({
      weight: countryKey(name) === countryKey(mapSelectionName.value) ? 3.5 : 1.5,
      fillOpacity: 1
    }))
    layer.on('mouseout', () => layer.setStyle(countryStyle(feature)))
  }
})

function selectCountry(name, region = '') {
  const areaParentKey = ASSOCIATED_AREA_PARENT_BY_KEY.get(countryKey(name))
  if (areaParentKey && !region) {
    region = name
    name = ASSOCIATED_AREAS_BY_SOVEREIGN[areaParentKey].country
  }
  const query = {}
  if (name) query.country = name
  if (name && region) query.region = region
  const taxon = higherTaxonFilter.value ? taxonParam(higherTaxonFilter.value) : taxonNotFound.value ? '' : appliedTaxonParam
  if (taxon) query.taxon = taxon
  pendingCountryScrollY = window.scrollY
  // Through the router, so the link works with and without hash mode.
  router.push({ path: CHECKLISTS_PATH, query })
}

function selectRegion(region) {
  selectCountry(selectedCountry.value, region)
}

// The page's state is its route query (?country=, ?region=, ?taxon=), read
// from the router: the same in hash mode (#/checklists?…) and without it.
const CHECKLISTS_PATH = '/checklists'
const route = useRoute()
const router = useRouter()
function queryValue(key) {
  const value = route.query[key]
  return String((Array.isArray(value) ? value[0] : value) ?? '')
}

function syncCountryFromRoute() {
  // Also runs while the router leaves the page: ignore other routes.
  if (route.path.replace(/\/+$/, '') !== CHECKLISTS_PATH) return
  let country = queryValue('country')
  let region = country ? queryValue('region') : ''
  const areaParentKey = ASSOCIATED_AREA_PARENT_BY_KEY.get(countryKey(country))
  if (areaParentKey) {
    region = country
    country = ASSOCIATED_AREAS_BY_SOVEREIGN[areaParentKey].country
  }
  selectedCountry.value = country
  selectedRegion.value = region
  speciesFilter.value = ''
  const taxonValue = queryValue('taxon')
  if (taxonValue !== appliedTaxonParam) {
    appliedTaxonParam = taxonValue
    taxonNotFound.value = ''
    const direct = parseTaxonParam(taxonValue)
    higherTaxonFilter.value = direct
    if (taxonValue && !direct) {
      // An older name-only link: resolved once; a name that is not found is
      // reported next to the Taxon field instead of being dropped silently.
      higherTaxonFromName(taxonValue).then((filter) => {
        if (appliedTaxonParam !== taxonValue) return
        if (filter) setHigherTaxonFilter(filter)
        else taxonNotFound.value = taxonValue
      })
    }
  }
  expandedTaxonKey.value = ''
  expandedReferenceKey.value = ''
  checklistCitationUrl.value = window.location.href
  citationAccessDate.value = new Date().toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  })
  const activeCountry = isAssociatedAreaSelection.value ? selectedRegion.value : country
  if (activeCountry !== loadedCountry) {
    loadedCountry = activeCountry
    loadCountry(activeCountry)
  }
  if (pendingCountryScrollY !== null) {
    const scrollY = pendingCountryScrollY
    pendingCountryScrollY = null
    requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo({ top: scrollY, behavior: 'auto' })))
  }
}

const selectionLabel = computed(() => {
  const country = countryDisplayName(selectedCountry.value)
  if (isAssociatedAreaSelection.value) return countryDisplayName(selectedRegion.value)
  return selectedRegion.value ? `${countryDisplayName(selectedRegion.value)}, ${country}` : country
})

const pageTitle = computed(() => selectionLabel.value)

// Not shown on the page (the site footer carries the citation), only
// written into the CSV / text / RTF exports, which leave the page.
const recommendedCitation = computed(() => {
  if (!selectedCountry.value || !checklistCitationUrl.value || !citationAccessDate.value) return ''
  const authors = projectAuthors || projectName
  // The configured author list may already end with the year ("… (2026).").
  const trimmed = authors.replace(/\s+$/, '')
  const year = /\(\d{4}\)\.$/.test(trimmed) ? '' : /\(\d{4}\)$/.test(trimmed) ? '.' : ` (${new Date().getFullYear()}).`
  return `${trimmed}${year} ${projectName}: ${exportLabel.value} checklist. Accessed ${citationAccessDate.value}. ${checklistCitationUrl.value}`
})

const regionLabel = computed(() => REGION_LABELS[countryKey(selectedCountry.value)] || 'Region')

// A country the build splits into selectable parts (France: Mainland France,
// Corsica). Its records carry `part`; the outlines are cached TaxonWorks areas.
const countryParts = computed(() => (
  checklistCountries.value.find((country) => countryKey(country.name) === countryKey(selectedCountry.value))?.parts || null
))
const partFeatures = ref(new Map()) // country key -> features

// Outlines for the map only: the part list comes from index.json, so a part
// without outline (or whose outline failed to load) stays selectable.
async function loadPartFeatures(key, parts) {
  if (partFeatures.value.has(key)) return
  const features = []
  let failed = false
  for (const part of parts) {
    if (!part.shape) continue
    try {
      const geometry = await fetchJson(`${base_url}map-shapes/${part.shape}.json`)
      features.push({ type: 'Feature', properties: { name: part.name, country: key }, geometry })
    } catch {
      failed = true
    }
  }
  // Kept only when complete, so a network hiccup is retried next time.
  if (!failed) partFeatures.value = new Map(partFeatures.value).set(key, features)
  else if (features.length) partFeatures.value = new Map(partFeatures.value).set(`${key}:partial`, features)
}

const countrySubdivisions = computed(() => {
  const key = countryKey(selectedCountry.value)
  if (countryParts.value) return partFeatures.value.get(key) || partFeatures.value.get(`${key}:partial`) || []
  if (!REGION_LABELS[key] || !subdivisionGeoJson.value) return []
  return subdivisionGeoJson.value.features.filter((feature) => countryKey(feature.properties.country) === key)
})

// The part (France) or state the placement engine decided, written into the
// cache; the page does no name matching of its own. A record without one
// counts for the country only.
function recordRegion(record) {
  return (countryParts.value ? record.part : record.state) || ''
}

const scopedRows = computed(() => (
  isAssociatedAreaSelection.value
    ? countryRows.value
    : selectedRegion.value
      ? countryRows.value.filter((record) => recordRegion(record) === selectedRegion.value)
      : countryRows.value
))

const regionCounts = computed(() => {
  const speciesByRegion = new Map()
  for (const record of countryRows.value) {
    if (!isSpeciesRecord(record) || record.reassessed || !inHigherTaxon(record)) continue
    const region = recordRegion(record)
    if (!region) continue
    if (!speciesByRegion.has(region)) speciesByRegion.set(region, new Set())
    speciesByRegion.get(region).add(speciesKey(record))
  }
  return new Map([...speciesByRegion.entries()].map(([region, set]) => [region, set.size]))
})

const subdivisionNames = computed(() => (
  countryParts.value
    ? countryParts.value.map((part) => part.name)
    : countrySubdivisions.value.map((feature) => feature.properties.name)
))

const subdivisionOptions = computed(() => subdivisionNames.value
  .map((name) => ({
    key: `subdivision-${name}`,
    name,
    count: isAssociatedAreaSelection.value ? null : regionCounts.value.get(name) || 0
  }))
  .filter((region) => isAssociatedAreaSelection.value || region.count || region.name === selectedRegion.value))

const selectedSubdivision = computed(() => (
  !isAssociatedAreaSelection.value
    ? subdivisionOptions.value.find((region) => region.name === selectedRegion.value)?.name || ''
    : ''
))

const displayedSpeciesCount = computed(() => {
  if (!selectedRegion.value) return selectedCountryCount.value
  if (isAssociatedAreaSelection.value) return countryCounts.value.get(countryKey(selectedRegion.value)) || 0
  return regionCounts.value.get(selectedRegion.value) || 0
})

async function loadSubdivisions() {
  if (subdivisionGeoJson.value) return
  try {
    const response = await fetch(`${base_url}checklists/subdivisions.geojson`)
    if (!response.ok) throw new Error('Could not load subdivision boundaries.')
    subdivisionGeoJson.value = prepareSubdivisionMapData(await response.json())
  } catch {
    mapError.value = 'State and province boundaries could not be loaded.'
  }
}

function subdivisionStyle(feature) {
  const name = feature.properties.name
  const count = regionCounts.value.get(name) || 0
  const selected = name === selectedRegion.value
  return {
    color: selected ? cssVar('--pp-checklist-selected') : cssVar('--tp-base-foreground'),
    weight: selected ? 3.5 : 0.8,
    fillColor: colorForCount(count),
    fillOpacity: count ? 0.9 : 0.5
  }
}

async function updateSubdivisionLayer() {
  const requestId = ++subdivisionLayerRequestId
  const country = countryKey(selectedCountry.value)
  if (subdivisionLayer && subdivisionLayerCountryKey === country && !isAssociatedAreaSelection.value) {
    subdivisionsShown.value = true
    return
  }

  subdivisionsShown.value = false
  subdivisionLayer?.remove()
  subdivisionLayer = null
  subdivisionLayerCountryKey = ''
  if (!REGION_LABELS[country]) return

  if (countryParts.value) await loadPartFeatures(country, countryParts.value)
  else await loadSubdivisions()
  if (requestId !== subdivisionLayerRequestId) return
  if (isAssociatedAreaSelection.value) return
  const map = countryMapRef.value?.getMapObject?.()
  if (!map) return
  const { default: L } = await import('leaflet')
  if (requestId !== subdivisionLayerRequestId || !countrySubdivisions.value.length) return

  subdivisionLayer = L.geoJSON(
    { type: 'FeatureCollection', features: countrySubdivisions.value },
    {
      style: subdivisionStyle,
      onEachFeature: (feature, layer) => {
        const name = feature.properties.name
        layer.bindTooltip(() => `${name}: ${regionCounts.value.get(name) || 0} reported species`, { sticky: true })
        layer.on('click', (event) => {
          L.DomEvent.stopPropagation(event)
          selectRegion(name === selectedRegion.value ? '' : name)
        })
        layer.on('mouseover', (event) => event.target.setStyle({
          weight: name === selectedRegion.value ? 3.5 : 1.8,
          fillOpacity: 1
        }))
        layer.on('mouseout', () => layer.setStyle(subdivisionStyle(feature)))
      }
    }
  ).addTo(map)
  subdivisionLayerCountryKey = country
  subdivisionsShown.value = true
}

async function updateMapView(view) {
  const requestId = ++mapSelectionRequestId
  const map = countryMapRef.value?.getMapObject?.()
  if (!map) return
  map.stop()
  await updateSubdivisionLayer()
  if (requestId !== mapSelectionRequestId) return
  refreshMapStyles()
  restyleSubdivisions()
  if (view === 'world') {
    const { center, zoom } = countryMapRef.value?.getWorldView?.() ?? { center: [15, 0], zoom: 2 }
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      map.setView(center, zoom, { animate: false })
    } else {
      map.flyTo(center, zoom, { duration: 0.55 })
    }
  } else {
    focusMapOnSelection()
  }
}

function syncMapSelection() {
  return updateMapView('selection')
}

function showWorldView() {
  return updateMapView('world')
}

// Keep the gold country outline above the subdivisions without intercepting their clicks.
function raiseCountryOutline() {
  if (!subdivisionsShown.value) return
  const layer = [...mapLayers.entries()]
    .find(([name]) => countryKey(name) === countryKey(selectedCountry.value))?.[1]
  if (!layer) return
  layer.bringToFront()
  const element = layer.getElement?.()
  if (element) element.style.pointerEvents = isAssociatedAreaSelection.value ? '' : 'none'
}

function restyleSubdivisions() {
  subdivisionLayer?.setStyle(subdivisionStyle)
}

function focusMapOnSelection() {
  if (selectedRegion.value && !isAssociatedAreaSelection.value && subdivisionLayer) {
    const map = countryMapRef.value?.getMapObject?.()
    const layer = subdivisionLayer.getLayers().find((item) => item.feature.properties.name === selectedRegion.value)
    const focusGeometry = layer?.feature?.checklistFocusGeometry || layer?.feature?.geometry
    const defaultBounds = mainlandBounds(focusGeometry) || layer?.getBounds?.()
    const bounds = wrappedCountryBounds(layer?.feature, map.getCenter().lng, defaultBounds) || defaultBounds
    if (map && bounds && (Array.isArray(bounds) || bounds.isValid())) {
      subdivisionLayer.bringToFront()
      layer.bringToFront()
      focusMapBounds(map, bounds, 6)
      raiseCountryOutline()
      return
    }
  }
  focusMapOnCountry()
  subdivisionLayer?.bringToFront()
  raiseCountryOutline()
}

function bareName(record) {
  const name = String(record.scientificName || '').trim()
  const authorship = String(record.scientificNameAuthorship || '').trim()
  return authorship && name.endsWith(authorship)
    ? name.slice(0, -authorship.length).trim()
    : name
}

const species = computed(() => {
  const byTaxon = new Map()
  for (const record of scopedRows.value) {
    if (!isSpeciesRecord(record)) continue
    const key = speciesKey(record)
    if (!key) continue
    if (!byTaxon.has(key)) {
      byTaxon.set(key, {
        key,
        name: bareName(record),
        authorship: String(record.scientificNameAuthorship || '').trim(),
        rank: String(record.taxonRank || '').trim(),
        ...Object.fromEntries(CLASSIFICATION_RANKS.map((rank) => [rank, String(record[rank] || '').trim()])),
        otuId: Number(record.otu_id) || null,
        counted: 0,
        reassessments: [],
        adventive: false,
        endemic: false
      })
    }
    // Status from the build (project conventions for asserted distributions):
    // a reassessed record (Reassessment or "is absent") does not count; a
    // taxon with only such records stays in its place, marked, uncounted.
    const taxon = byTaxon.get(key)
    if (record.reassessed) {
      for (const reassessment of record.reassessed) {
        const place = plainText(record.place)
        const text = `${place && place !== record.country ? `${place}: ` : ''}${plainText(reassessment.note)}`
        if (!taxon.reassessments.some((item) => item.text === text)) {
          taxon.reassessments.push({ text, sources: reassessment.sources.map((source) => compactCitation('', plainText(source))) })
        }
      }
    } else {
      taxon.counted++
      if (record.adventive) taxon.adventive = true
      if (record.endemic) taxon.endemic = true
    }
  }
  for (const taxon of byTaxon.values()) taxon.reassessed = !taxon.counted
  // In taxonomic order: family, subfamily, tribe, subtribe, genus, then name
  // (taxa without a family last). The list is grouped by family.
  return [...byTaxon.values()].sort((a, b) => (
    (a.family ? 0 : 1) - (b.family ? 0 : 1)
    || TAXONOMIC_ORDER.reduce((order, rank) => order || a[rank].localeCompare(b[rank]), 0)
    || a.name.localeCompare(b.name)
  ))
})

// Higher-taxon filter: a genus, subtribe, tribe, subfamily or family, picked
// in the Taxon field at the top of the right column, before or after a
// country. Unlike the name filter it keeps exactly the members of that taxon;
// the map, the country list and the downloads follow it (the Lixini of the
// world, then the Lixini of Germany). It is kept in the link (?taxon=Lixini).
const higherTaxonFilter = ref(null) // { rank, name }
const taxonQuery = ref('')

// taxa.json (build): every higher taxon with its count per checklist, loaded
// once on first use of the filter.
const taxaIndex = ref(null)
const taxaIndexFailed = ref(false)
let taxaIndexRequest = null
function loadTaxaIndex() {
  taxaIndexRequest ??= fetchJson(`${base_url}checklists/taxa.json`)
    .then((data) => {
      taxaIndex.value = data
      taxaIndexFailed.value = false
    })
    .catch(() => {
      taxaIndexFailed.value = true
      taxaIndexRequest = null
    })
  return taxaIndexRequest
}
const taxaIndexByKey = computed(() => new Map((taxaIndex.value?.taxa || []).map(([rank, name], index) => [`${rank}:${name}`, index])))

// What the map and the country list count: all taxa, or the filter's taxon.
const countryCounts = computed(() => {
  const filter = higherTaxonFilter.value
  if (!filter || !taxaIndex.value) return totalCounts.value
  const index = taxaIndexByKey.value.get(`${filter.rank}:${filter.name}`)
  return new Map(checklistCountries.value.map((country) => [
    countryKey(country.name),
    index === undefined ? 0 : taxaIndex.value.counts[country.key]?.[index] || 0
  ]))
})
watch(higherTaxonFilter, (filter) => { if (filter) loadTaxaIndex() })

// In the link as ?taxon=tribe:Lixini: rank and name, so a shared link needs
// no lookup. Older links with the name only (?taxon=Lixini) are still read.
const taxonParam = (filter) => (filter ? `${filter.rank}:${filter.name}` : '')
function parseTaxonParam(value) {
  const match = String(value || '').match(/^(\w+):(.+)$/)
  return match && SUGGESTION_RANKS.includes(match[1]) ? { rank: match[1], name: match[2] } : null
}
let appliedTaxonParam = '' // the ?taxon= value the filter was last set from
const taxonNotFound = ref('')

// The filter changes the link through the router (a replace: not a new page),
// so it survives picking a country, can be shared, and the router and the
// citation in the downloads see the same address.
async function setHigherTaxonFilter(filter) {
  higherTaxonFilter.value = filter
  taxonNotFound.value = ''
  appliedTaxonParam = taxonParam(filter)
  const { taxon, ...query } = route.query
  if (filter) query.taxon = appliedTaxonParam
  await router.replace({ path: CHECKLISTS_PATH, query })
  checklistCitationUrl.value = window.location.href
}

// Older ?taxon=Lixini links: the rank from the country's taxa or taxa.json.
async function higherTaxonFromName(name) {
  if (!name) return null
  const local = higherTaxa.value.find((taxon) => taxon.name === name)
  if (local) return { rank: local.rank, name }
  await loadTaxaIndex()
  const found = (taxaIndex.value?.taxa || [])
    .filter(([, taxonName]) => taxonName === name)
    .sort(([a], [b]) => SUGGESTION_RANKS.indexOf(a) - SUGGESTION_RANKS.indexOf(b))[0]
  return found ? { rank: found[0], name } : null
}

function inHigherTaxon(item) {
  const filter = higherTaxonFilter.value
  return !filter || String(item[filter.rank] || '').trim() === filter.name
}

const taxonScopedSpecies = computed(() => species.value.filter(inHigherTaxon))

const higherTaxa = computed(() => {
  const taxa = new Map()
  for (const taxon of species.value) {
    if (taxon.reassessed) continue
    for (const rank of SUGGESTION_RANKS) {
      const name = taxon[rank]
      if (!name) continue
      const key = `${rank}:${name}`
      if (!taxa.has(key)) taxa.set(key, { key, rank, name, count: 0 })
      taxa.get(key).count++
    }
  }
  return [...taxa.values()]
})

// The country's own taxa once its records are in, else all of them (taxa.json).
const suggestionsAreLocal = computed(() => Boolean(selectedCountry.value && countryRows.value.length && !countryLoading.value))
const suggestionPool = computed(() => (
  suggestionsAreLocal.value
    ? higherTaxa.value
    : (taxaIndex.value?.taxa || []).map(([rank, name, count]) => ({ key: `${rank}:${name}`, rank, name, count }))
))

const higherTaxonSuggestions = computed(() => {
  const query = taxonQuery.value.trim().toLocaleLowerCase()
  if (!query) return []
  return suggestionPool.value
    .filter((taxon) => taxon.name.toLocaleLowerCase().startsWith(query))
    // Highest rank first (family, subfamily, tribe, subtribe, genus), then by name.
    .sort((a, b) => SUGGESTION_RANKS.indexOf(b.rank) - SUGGESTION_RANKS.indexOf(a.rank) || a.name.localeCompare(b.name))
    .slice(0, 8)
})

const suggestionsOpen = ref(false)
const activeSuggestion = ref(-1)
watch(higherTaxonSuggestions, () => { activeSuggestion.value = -1 })

function chooseHigherTaxon(taxon) {
  setHigherTaxonFilter({ rank: taxon.rank, name: taxon.name })
  taxonQuery.value = ''
  suggestionsOpen.value = false
}

function onTaxonFilterKeydown(event) {
  // Backspace in the empty field removes the taxon chip, as in tag inputs.
  if (event.key === 'Backspace' && !taxonQuery.value && higherTaxonFilter.value) {
    setHigherTaxonFilter(null)
    return
  }
  const count = higherTaxonSuggestions.value.length
  if (event.key === 'Escape') {
    suggestionsOpen.value = false
    return
  }
  if (!count) return
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    suggestionsOpen.value = true
    const step = event.key === 'ArrowDown' ? 1 : -1
    activeSuggestion.value = (activeSuggestion.value + step + count) % count
  } else if (event.key === 'Enter' && suggestionsOpen.value && activeSuggestion.value >= 0) {
    event.preventDefault()
    chooseHigherTaxon(higherTaxonSuggestions.value[activeSuggestion.value])
  }
}

const exportLabel = computed(() => (
  higherTaxonFilter.value ? `${selectionLabel.value}, ${higherTaxonFilter.value.name}` : selectionLabel.value
))

const filteredSpecies = computed(() => {
  const query = speciesFilter.value.trim().toLocaleLowerCase()
  if (!query) return taxonScopedSpecies.value
  return taxonScopedSpecies.value.filter((taxon) => `${taxon.name} ${taxon.authorship}`.toLocaleLowerCase().includes(query))
})

// Headings of the checklist: family, subfamily, tribe, genus. The taxa are
// already in that order (species computed); a heading is emitted where a rank
// changes, with the number of taxa under it. A rank a taxon has no value for
// gets no heading (no "tribe not recorded" lines), except a missing family.
// Shared by the list and the plain-text and RTF downloads.
const HEADING_RANKS = ['family', 'subfamily', 'tribe', 'genus']
const HEADING_LABELS = { family: 'Family', subfamily: 'Subfamily', tribe: 'Tribe', genus: 'Genus' }
const HEADING_INDENT = { subfamily: 'pl-1 pt-3', tribe: 'pl-3 pt-2.5', genus: 'pl-5 pt-2' }

function checklistOutline(items, taxonOf = (item) => item) {
  const rows = []
  const open = {} // rank -> heading row (null when the rank is empty)
  const last = {} // rank -> name at that rank of the previous taxon ('' when empty)
  for (const item of items) {
    const taxon = taxonOf(item)
    let changed = false
    HEADING_RANKS.forEach((rank, depth) => {
      const name = rank === 'family' ? taxon.family || 'Family not recorded' : taxon[rank] || ''
      // Compared as names, so an empty rank equals an empty rank: Sitoninae
      // has no tribes, and every Sitona used to start a new genus heading.
      changed ||= !(rank in last) || name !== last[rank]
      if (!changed) return
      last[rank] = name
      open[rank] = name ? { type: 'heading', rank, name, depth, count: 0, key: `${rank}:${name}:${rows.length}` } : null
      if (open[rank]) rows.push(open[rank])
    })
    if (!taxon.reassessed) for (const rank of HEADING_RANKS) if (open[rank]) open[rank].count++
    rows.push({ type: 'taxon', item, key: taxon.key })
  }
  return rows
}

const filteredSpeciesRows = computed(() => checklistOutline(filteredSpecies.value))


function splitReferences(value) {
  return String(value || '').split(/\s*\|\s*/).map((reference) => reference.trim()).filter(Boolean)
}

function plainText(value) {
  return String(value || '')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .trim()
}

function compactAuthorList(value) {
  const authors = String(value || '')
    .split(/\s*&\s*|\s+and\s+/i)
    .map((author) => author.split(',')[0].trim())
    .filter(Boolean)
  if (authors.length > 2) return `${authors[0]} et al.`
  return authors.join(' & ')
}

function compactCitation(citationBody, fullReference) {
  const body = plainText(citationBody)
  const shortMatch = body.match(/^(.*?),\s*(\d{4}[a-z]?)(?::\s*(.*))?$/i)
  if (shortMatch) {
    const authors = compactAuthorList(shortMatch[1])
    const pages = shortMatch[3]?.trim()
    return `${authors}, ${shortMatch[2]}${pages ? `:${pages}` : ''}`
  }

  const full = plainText(fullReference || citationBody)
  const fullMatch = full.match(/^(.+?)\s*\((\d{4}[a-z]?)\)/)
  if (!fullMatch) return full
  return `${compactAuthorList(fullMatch[1])}, ${fullMatch[2]}`
}

function distributionPlace(record) {
  const country = String(record.country || mapSelectionName.value).trim()
  const shapeName = plainText(distributionPlacesByOccurrence.value.get(occurrenceKey(record)) || '')
  // A distribution asserted for a biological association names it, in the
  // label only:
  // "Greece (egg: Lixus bidens collected from stem: Opopanax)".
  if (record.association) return `${shapeName || country} (${plainText(record.association)})`
  if (shapeName && countryKey(shapeName) !== countryKey(country)) return shapeName

  const details = [...new Set(
    [record.stateProvince, record.county, record.municipality, record.verbatimLocality]
      .map((place) => plainText(place))
      .filter((place) => place && countryKey(place) !== countryKey(country))
  )]
  return details.join(', ')
}

function specimenSourceLabel(record) {
  const selectedCountryKey = countryKey(mapSelectionName.value)
  const locality = [record.verbatimLocality, record.county, record.stateProvince, record.country]
    .map((value) => plainText(value))
    .filter((value) => value && countryKey(value) !== selectedCountryKey)
    .join(', ')
  return [
    record.institutionCode ? `Repository ${record.institutionCode}` : '',
    record.catalogNumber ? `Catalog ${record.catalogNumber}` : '',
    locality
  ].filter(Boolean).join(' · ') || 'Specimen record'
}

function openCitation(citation, place) {
  activeCitation.value = {
    ...citation,
    place
  }
}

function citationsForRecord(record) {
  if (record.dwc_occurrence_object_type !== 'AssertedDistribution') return []
  const linkedCitations = citationsByOccurrence.value.get(occurrenceKey(record))
  if (linkedCitations?.length) return linkedCitations
  return splitReferences(record.associatedReferences).map((full) => ({
    short: compactCitation('', full),
    full: plainText(full)
  }))
}

function countryExportRows() {
  const rows = []
  for (const record of scopedRows.value) {
    if (!isSpeciesRecord(record) || !inHigherTaxon(record)) continue
    const isDistribution = record.dwc_occurrence_object_type === 'AssertedDistribution'
    const isSpecimen = isOccurrenceRecord(record)
    if (!isDistribution && !isSpecimen) continue

    const citations = citationsForRecord(record)
    const citationRows = isDistribution && citations.length ? citations : [{ short: '', full: '' }]
    for (const citation of citationRows) {
      rows.push({
        family: String(record.family || '').trim(),
        scientificName: bareName(record),
        scientificNameAuthorship: String(record.scientificNameAuthorship || '').trim(),
        taxonRank: record.taxonRank || '',
        country: record.country || mapSelectionName.value,
        stateProvince: record.stateProvince || '',
        county: record.county || '',
        municipality: record.municipality || '',
        verbatimLocality: record.verbatimLocality || '',
        evidenceType: isDistribution ? 'Asserted distribution' : record.dwc_occurrence_object_type === 'FieldOccurrence' ? 'Observation' : 'Specimen',
        institutionCode: record.institutionCode || '',
        catalogNumber: record.catalogNumber || '',
        citation: citation.short || '',
        fullReference: citation.full || '',
        otuId: record.otu_id || '',
        status: [record.reassessed && 'reassessed (not counted)', record.adventive && 'adventive', record.endemic && 'endemic'].filter(Boolean).join('; '),
        recommendedCitation: recommendedCitation.value
      })
    }
  }
  return rows
}

function csvCell(value) {
  const text = String(value ?? '')
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function downloadFile(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

function exportSlug(value) {
  return String(value || 'country').toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function downloadCountryCSV() {
  const columns = [
    'family', 'scientificName', 'scientificNameAuthorship', 'taxonRank', 'country', 'stateProvince',
    'county', 'municipality', 'verbatimLocality', 'evidenceType', 'institutionCode',
    'catalogNumber', 'citation', 'fullReference', 'otuId', 'status', 'recommendedCitation'
  ]
  const rows = countryExportRows()
  const csv = [columns, ...rows.map((row) => columns.map((column) => row[column]))]
    .map((row) => row.map(csvCell).join(','))
    .join('\r\n')
  const date = new Date().toISOString().slice(0, 10)
  downloadFile(`${exportPrefix}_${exportSlug(exportLabel.value)}_checklist_${date}.csv`, `\ufeff${csv}`, 'text/csv;charset=utf-8')
}

function checklistExportContent() {
  const taxa = []
  const references = new Set()
  for (const taxon of taxonScopedSpecies.value) {
    const distributions = []
    const specimens = []
    for (const source of sourcesByTaxon.value.get(taxon.key) || []) {
      if (source.type === 'reference') {
        const citations = source.citations.map((citation) => citation.short).filter(Boolean)
        distributions.push({ place: source.place || mapSelectionName.value, citations })
        source.citations.forEach((citation) => citation.fullReferences.forEach((reference) => references.add(reference)))
      } else {
        specimens.push(source.label)
      }
    }
    taxa.push({ taxon, distributions, specimens })
  }
  return { taxa, references: [...references].sort((a, b) => a.localeCompare(b)) }
}

function downloadCountryText() {
  const { taxa, references } = checklistExportContent()
  const lines = [
    `${projectName}: ${exportLabel.value} checklist`,
    `Generated ${new Date().toISOString().slice(0, 10)}.`,
    `Recommended citation: ${recommendedCitation.value}`,
    `${taxa.filter((entry) => !entry.taxon.reassessed).length} species and subspecies with indexed records.`,
    '',
    'CHECKLIST',
    ''
  ]
  for (const row of checklistOutline(taxa, (entry) => entry.taxon)) {
    if (row.type === 'heading') {
      const label = row.rank === 'family' ? row.name.toUpperCase() : `${HEADING_LABELS[row.rank]} ${row.name}`
      lines.push(`${label} (${row.count})`, '')
      continue
    }
    const entry = row.item
    const { taxon } = entry
    lines.push(`${taxon.name}${taxon.authorship ? ` ${taxon.authorship}` : ''}${statusLabels(taxon)}`)
    for (const reassessment of taxon.reassessments) {
      lines.push(`  Reassessed: ${reassessment.text}${reassessment.sources.length ? ` (${reassessment.sources.join('; ')})` : ''}`)
    }
    for (const distribution of entry.distributions) {
      lines.push(`  Distribution: ${distribution.place}${distribution.citations.length ? ` (${distribution.citations.join('; ')})` : ''}`)
    }
    entry.specimens.forEach((specimen) => lines.push(`  Specimen: ${specimen}`))
    lines.push('')
  }

  lines.push('REFERENCES', '', ...references)
  const date = new Date().toISOString().slice(0, 10)
  downloadFile(`${exportPrefix}_${exportSlug(exportLabel.value)}_checklist_${date}.txt`, lines.join('\r\n'), 'text/plain;charset=utf-8')
}

// " [adventive]", " [endemic]", " [reassessed, not counted]" after a name in the downloads.
function statusLabels(taxon) {
  const labels = [taxon.reassessed && 'reassessed, not counted', taxon.adventive && 'adventive', taxon.endemic && 'endemic'].filter(Boolean)
  return labels.map((label) => ` [${label}]`).join('')
}

function escapeRtf(value) {
  let output = ''
  const appendUnicode = (unit) => {
    output += `\\u${unit > 32767 ? unit - 65536 : unit}?`
  }
  for (const character of String(value ?? '')) {
    const codePoint = character.codePointAt(0)
    if (character === '\\' || character === '{' || character === '}') {
      output += `\\${character}`
    } else if (codePoint >= 32 && codePoint <= 126) {
      output += character
    } else if (codePoint <= 0xffff) {
      appendUnicode(codePoint)
    } else {
      const adjusted = codePoint - 0x10000
      appendUnicode(0xd800 + (adjusted >> 10))
      appendUnicode(0xdc00 + (adjusted & 0x3ff))
    }
  }
  return output
}

function downloadCountryRtf() {
  const { taxa, references } = checklistExportContent()
  const date = new Date().toISOString().slice(0, 10)
  const lines = [
    '{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0\\fswiss\\fcharset0 Arial;}}\\viewkind4\\uc1',
    `\\pard\\qc\\sa240\\fs32\\b ${escapeRtf(`${projectName}: ${exportLabel.value} checklist`)}\\b0\\fs24\\par`,
    `\\pard\\qc\\sa200\\fs20         Generated ${date}. ${taxa.filter((entry) => !entry.taxon.reassessed).length} species and subspecies with indexed records.\\fs24\\par`,
        `\\pard\\qc\\sa120\\fs18 Recommended citation: ${escapeRtf(recommendedCitation.value)}\\fs20\\par`,
        '\\pard\\sb240\\sa100\\b CHECKLIST\\b0\\par'
      ]

  // Family 14 pt bold, subfamily and tribe bold, genus bold italic, each
  // indented one step further. Bold and italic go in {groups}: after a
  // control word like \\b0 RTF swallows the next space ("Bagous(0)").
  const RTF_HEADING = {
    family: (name) => `\\pard\\sb240\\sa80{\\fs28\\b ${escapeRtf(name.toUpperCase())}}`,
    subfamily: (name) => `\\pard\\li120\\sb160\\sa60{\\b Subfamily ${escapeRtf(name)}}`,
    tribe: (name) => `\\pard\\li240\\sb120\\sa60{\\b Tribe ${escapeRtf(name)}}`,
    genus: (name) => `\\pard\\li360\\sb100\\sa60{\\b Genus {\\i ${escapeRtf(name)}}}`
  }
  for (const row of checklistOutline(taxa, (entry) => entry.taxon)) {
    if (row.type === 'heading') {
      lines.push(`${RTF_HEADING[row.rank](row.name)} (${row.count})\\par`)
      continue
    }
    const entry = row.item
    const { taxon } = entry
    // A plain space before the authorship: a non-breaking one (\\~) shows as a
    // grey field in LibreOffice.
    lines.push(`\\pard\\li480\\sa60{\\i ${escapeRtf(taxon.name)}}${taxon.authorship ? ` ${escapeRtf(taxon.authorship)}` : ''}${escapeRtf(statusLabels(taxon))}\\par`)
    for (const reassessment of taxon.reassessments) {
      const sources = reassessment.sources.length ? ` (${reassessment.sources.join('; ')})` : ''
      lines.push(`\\pard\\li720\\sa40 Reassessed: ${escapeRtf(reassessment.text + sources)}\\par`)
    }
    for (const distribution of entry.distributions) {
      const citations = distribution.citations.length ? ` (${distribution.citations.join('; ')})` : ''
      lines.push(`\\pard\\li720\\sa40 Distribution: ${escapeRtf(distribution.place + citations)}\\par`)
    }
    for (const specimen of entry.specimens) {
      lines.push(`\\pard\\li720\\sa40 Specimen: ${escapeRtf(specimen)}\\par`)
    }
    lines.push('\\pard\\sa80\\par')
  }

  lines.push('\\pard\\sb240\\sa100\\b REFERENCES\\b0\\par')
  references.forEach((reference) => lines.push(`\\pard\\sa80 ${escapeRtf(reference)}\\par`))
  lines.push('}')

  downloadFile(
    `${exportPrefix}_${exportSlug(exportLabel.value)}_checklist_${date}.rtf`,
    lines.join('\r\n'),
    'application/rtf'
  )
}

const sourcesByTaxon = computed(() => {
  const groups = new Map()
  for (const record of scopedRows.value) {
    // A reassessed record is not evidence: shown as "Reassessed" instead.
    if (!isSpeciesRecord(record) || record.reassessed) continue
    const taxonKey = speciesKey(record)
    if (!groups.has(taxonKey)) groups.set(taxonKey, { references: new Map(), specimens: [] })
    const group = groups.get(taxonKey)

    if (record.dwc_occurrence_object_type === 'AssertedDistribution') {
      const occurrenceId = String(record.dwc_occurrence_object_id || record.id || '')
      const references = citationsForRecord(record)
      const place = distributionPlace(record)
      if (!group.references.has(place)) {
        group.references.set(place, { place, citations: new Map() })
      }
      const placeGroup = group.references.get(place)
      for (const reference of references) {
        const full = plainText(reference.full)
        const short = plainText(reference.short) || compactCitation('', full)
        if (!full && !short) continue
        const citationKey = short || full
        if (!placeGroup.citations.has(citationKey)) {
          placeGroup.citations.set(citationKey, {
            key: citationKey,
            short,
            fullReferences: new Set()
          })
        }
        const citation = placeGroup.citations.get(citationKey)
        if (full) citation.fullReferences.add(full)
      }
    } else if (isOccurrenceRecord(record)) {
      group.specimens.push({
        type: 'specimen',
        key: `specimen-${record.dwc_occurrence_object_id || record.id || group.specimens.length}`,
        label: specimenSourceLabel(record)
      })
    }
  }

  return new Map([...groups.entries()].map(([taxonKey, group]) => [
    taxonKey,
    [
      ...[...group.references.entries()]
        .map(([key, reference]) => ({
          type: 'reference',
          key: `reference-${taxonKey}-${key}`,
          place: reference.place,
          citations: [...reference.citations.values()]
            .map((citation) => ({
              ...citation,
              fullReferences: [...citation.fullReferences]
            }))
            .sort((a, b) => a.short.localeCompare(b.short))
        }))
        .sort((a, b) => a.place.localeCompare(b.place) || a.short.localeCompare(b.short)),
      ...group.specimens
    ]
  ]))
})

const recordEvidenceByTaxon = computed(() => {
  const evidence = new Map()
  for (const record of scopedRows.value) {
    // A reassessed record is not evidence: shown as "Reassessed" instead.
    if (!isSpeciesRecord(record) || record.reassessed) continue
    const taxonKey = speciesKey(record)
    if (!evidence.has(taxonKey)) evidence.set(taxonKey, { citations: new Set(), specimens: new Set() })
    const taxonEvidence = evidence.get(taxonKey)

    if (record.dwc_occurrence_object_type === 'AssertedDistribution') {
      const occurrenceId = String(record.dwc_occurrence_object_id || record.id || '')
      const linkedCitations = citationsByOccurrence.value.get(occurrenceKey(record))
      if (linkedCitations?.length) {
        for (const citation of linkedCitations) {
          const citationId = citation.id || citation.short || citation.full
          if (citationId) taxonEvidence.citations.add(`${occurrenceId}:${citationId}`)
        }
      } else {
        for (const reference of splitReferences(record.associatedReferences)) {
          const citation = compactCitation('', plainText(reference))
          if (citation) taxonEvidence.citations.add(`${occurrenceId}:${citation.toLocaleLowerCase()}`)
        }
      }
    } else if (isOccurrenceRecord(record)) {
      const recordId = `${record.dwc_occurrence_object_type || record.basisOfRecord}:${record.dwc_occurrence_object_id || record.id || taxonKey}`
      taxonEvidence.specimens.add(recordId)
    }
  }
  return new Map([...evidence.entries()].map(([taxonKey, counts]) => [taxonKey, {
    citations: counts.citations.size,
    specimens: counts.specimens.size,
    total: counts.citations.size + counts.specimens.size
  }]))
})

// Every reference cited for the taxa the list currently shows (all of them,
// alphabetical, as in the downloads; following the higher-taxon and name
// filters), each with those of its taxa.
const checklistReferences = computed(() => {
  const references = new Map()
  const shown = new Set(filteredSpecies.value.map((taxon) => taxon.key))
  for (const record of scopedRows.value) {
    const isDistribution = record.dwc_occurrence_object_type === 'AssertedDistribution'
    if (!isDistribution && !isOccurrenceRecord(record)) continue
    if (!shown.has(speciesKey(record)) || record.reassessed) continue

    const citationRefs = isDistribution
      ? citationsByOccurrence.value.get(occurrenceKey(record))
      : null
    const fullReferences = citationRefs?.length
      ? citationRefs.map((citation) => citation.full)
      : splitReferences(record.associatedReferences)
    for (const rawReference of fullReferences) {
      const full = plainText(rawReference)
      if (!full) continue
      if (!references.has(full)) references.set(full, { full, taxa: new Map() })
      const entry = references.get(full)
      const taxonKey = speciesKey(record)
      if (!entry.taxa.has(taxonKey)) {
        entry.taxa.set(taxonKey, {
          key: taxonKey,
          name: bareName(record),
          authorship: String(record.scientificNameAuthorship || '').trim(),
          otuId: Number(record.otu_id) || null
        })
      }
    }
  }
  return [...references.values()]
    .map((reference, index) => {
      const taxa = [...reference.taxa.values()]
        .sort((a, b) => a.name.localeCompare(b.name))
      return { ...reference, key: `reference-${index}`, taxa }
    })
    .sort((a, b) => b.taxa.length - a.taxa.length || a.full.localeCompare(b.full))
})

async function loadCountry(name) {
  const requestId = ++countryRequestId
  countryLoading.value = Boolean(name)
  countryError.value = ''
  countryRows.value = []
  citationsByOccurrence.value = new Map()
  distributionPlacesByOccurrence.value = new Map()
  speciesFilter.value = ''
  expandedTaxonKey.value = ''
  expandedReferenceKey.value = ''
  activeCountryTab.value = 'species'
  if (!name) return

  try {
    await indexReady
    if (requestId !== countryRequestId) return
    const file = checklistFileByKey.value.get(countryKey(name))
    if (!file) throw new Error('No checklist for this country.')
    const response = await fetch(`${base_url}checklists/countries/${file}`)
    if (!response.ok) throw new Error('Could not load the country checklist.')
    const records = expandChecklist(await response.json())
    if (requestId !== countryRequestId) return
    const places = new Map()
    const citations = new Map()
    for (const record of records) {
      if (record.dwc_occurrence_object_type !== 'AssertedDistribution') continue
      const id = occurrenceKey(record)
      if (record.place) places.set(id, record.place)
      if (record.citations?.length) {
        citations.set(id, record.citations.map((citation) => {
          const short = compactCitation('', citation.full)
          return { id: citation.id, full: citation.full, short: citation.pages ? `${short}:${citation.pages}` : short }
        }))
      }
    }
    countryRows.value = records
    distributionPlacesByOccurrence.value = places
    citationsByOccurrence.value = citations
  } catch {
    countryError.value = 'Could not load this country’s records. Please try again.'
  } finally {
    if (requestId === countryRequestId) countryLoading.value = false
  }
}

// Leaflet holds literal colours, so restyle when the dark-mode class flips.
let themeObserver = null

onMounted(() => {
  themeObserver = new MutationObserver(() => {
    refreshMapStyles()
    restyleSubdivisions()
  })
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  syncCountryFromRoute()
  loadCountryShapes()
  loadCountryCounts()
})

onBeforeUnmount(() => {
  themeObserver?.disconnect()
  mapSelectionRequestId += 1
  subdivisionLayerRequestId += 1
  countryMapRef.value?.getMapObject?.()?.stop()
})

watch([selectedCountry, selectedRegion], syncMapSelection, { flush: 'post' })
// Picking a country, back/forward and edited links all change the route.
watch(() => route.fullPath, syncCountryFromRoute)

watch([countryCounts, countsLoading, countsError], refreshCountryTooltips)
// One restyle per change (a taxon pick changes both counts in one tick).
watch([countryCounts, regionCounts], () => {
  refreshMapStyles()
  restyleSubdivisions()
})
</script>
