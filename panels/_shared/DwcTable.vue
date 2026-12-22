<!--
  Shared DWC detail modal for CollectionObject / FieldOccurrence records.
  Exposes show({ id, type }) via defineExpose — type is 'CollectionObject'
  or 'FieldOccurrence' (see @/constants/objectTypes). Fetches
  /collection_objects/:id/dwc or /field_occurrences/:id/dwc and renders it,
  plus a GRSciColl institution-name lookup and associatedMedia thumbnails.
  Also fetches the specimen's own citations from /citations — the DwC record
  itself has no bibliographicCitation (TaxonWorks' DwcOccurrence builder
  doesn't map one for CollectionObjects) — plus, when the record is type
  material, its TypeMaterial citation(s) too (listed first). Each is shown
  short ("Author et al., Year", ./citationText.js) and clickable, opening
  ./ReferenceModal.vue with the full source. A record TaxonWorks imported
  from iNaturalist additionally gets a "Source: iNaturalist observation by …"
  row linking to the observation (./inatObservation.js).

  Depended on by (relative import paths from panels/_shared/):
    - ../PanelMapV2/PanelMapV2.vue                        — marker/list-row "show details"
    - ../PanelMapV2/components/Search/OtuSearch.vue       — search result rows
    - ./ImageLightbox.vue                                 — image viewer overlay;
        wrap the ref's parent in <Teleport to="body"> since ImageLightbox itself
        renders inside a fixed-position overlay
    - ../PanelBiologicalAssociationsV2/PanelBiologicalAssociationsV2.vue
        — subject/object "ⓘ" button
    - ../PanelSpecimenOccurrences/components/SingleSpeciesOccurrences.vue
        — record-row "ⓘ" button

  This component also opens ./ImageLightbox.vue (async) when a media thumbnail
  is clicked — that instance is passed :show-info-button="false" so it cannot
  re-open a DwcTable and recurse.

  If you change this file, sanity-check all call sites — none of them keep
  their own copy anymore.

  Layout: a "specimen label" reading order — identity (name, type status,
  collector/date/locality at a glance) and media up top, the full collecting event (incl.
  elevation, then method etc. last; verbatim date/coordinates in brackets),
  coordinates and biological associations always visible below, then the verbatim label, everything else (catalog provenance,
  identification paperwork, georeference protocol, morphology) folded into
  a single "More details" disclosure. Every DwC field TaxonWorks returns is
  still reachable, just not all competing for attention at once.
-->
<template>
  <VModal
    v-if="isModalVisible"
    container-class="!max-w-xl"
    @close="isModalVisible = false"
  >
    <template #header>
      <div class="flex flex-1 items-start justify-between gap-3">
        <div>
          <div class="text-sm font-medium">{{ typeLabel }}</div>
          <div
            v-if="subtitle"
            class="text-xs mt-0.5"
          >{{ subtitle }}</div>
        </div>
        <!-- Curator mode only (panels/_shared/curatorMode/curatorMode.js) -->
        <TwEditLink
          class="p-1"
          :href="taxonWorksEditUrl"
        />
      </div>
    </template>

    <div class="px-5 pb-5 text-sm">
      <div
        v-if="isLoading"
        class="flex items-center gap-2 opacity-60 py-2"
      >
        <VSpinner class="h-4 w-4" />
        <span>Loading…</span>
      </div>

      <template v-else-if="dwc">
        <!-- ── Identity: the two things a visitor actually came for ── -->
        <div class="pt-1 pb-4 border-b border-base-muted">
          <div class="flex items-baseline flex-wrap gap-x-2 gap-y-1">
            <span class="font-serif text-lg leading-snug">
              <RouterLink
                v-if="otuId"
                :to="{ name: 'otus-id', params: { id: otuId } }"
                class="text-secondary hover:underline"
                @click="isModalVisible = false"
              ><em>{{ scientificNameParts.italic }}</em><span v-html="scientificNameSuffix" /></RouterLink>
              <template v-else><em>{{ scientificNameParts.italic }}</em><span v-html="scientificNameSuffix" /></template>
            </span>
          </div>
          <TypeStatusChip
            v-if="dwc.typeStatus"
            class="mt-1.5"
            :status="dwc.typeStatus"
            link-names
            @navigate="isModalVisible = false"
          />
          <!-- Tagged "Adventive" (introduced) in TaxonWorks: the same purple the
               map draws the specimen in (./adventive.js) -->
          <div
            v-if="isAdventive"
            class="mt-1.5"
            v-html="ADVENTIVE_CHIP_HTML"
          />
          <!-- Citations: the specimen's own (not part of the DwC record itself — TaxonWorks'
               DwcOccurrence cache has no bibliographicCitation builder for CollectionObjects),
               plus, for type material, the TypeMaterial's own citation(s) first. Short form,
               clickable to open the full reference, same as an image citation
               (./ImageLightbox.vue) and PanelAssertedDistributions/MapPopup's citation buttons. -->
          <div
            v-if="citations.length"
            class="mt-1 text-xs"
          ><span class="text-base-soft">{{ citations.length > 1 ? 'Citations:' : 'Citation:' }}</span><button
              v-for="cit in citations"
              :key="cit.id"
              type="button"
              class="ml-1 text-secondary hover:underline cursor-pointer"
              @click="activeCitation = cit"
            >{{ shortCitation(stripHtml(cit.citation_source_body)) }}</button></div>

          <!-- Source, for a specimen TaxonWorks imported from iNaturalist: the
               observation it came from, reading like the citation row above it
               ("Citation: Skuhrovec, 2012" / "Source: iNaturalist observation by
               Jakob Jilg"). Independent of citations — a record can have either,
               both, or neither. An <a> rather than a <button> because this one
               leaves the site instead of opening ReferenceModal. -->
          <div
            v-if="inatObservation"
            class="mt-1 text-xs"
          ><span class="text-base-soft">Source:</span><a
              :href="inatObservation.url"
              target="_blank"
              rel="noopener noreferrer"
              class="ml-1 text-secondary hover:underline"
            >{{ inatSourceText }}</a></div>

          <!-- Determination: who called it this, and when — as important as the name itself.
               "(as …)" is the name the determiner actually used, shown when TaxonWorks has
               since re-pointed the record to a valid name (see identifiedAsNameHtml in ./otuTag.js),
               unless the type-status badge above already states that same name. A type with
               no recorded determination therefore has no row at all. -->
          <div
            v-if="dwc.identifiedBy || dwc.dateIdentified || dwc.identificationQualifier || identifiedAsHtml"
            class="mt-2 text-sm flex flex-wrap items-baseline gap-x-1.5"
          >
            <span class="text-base-soft shrink-0">Identified by</span>
            <span><a v-if="dwc.identifiedBy && dwc.identifiedByID?.startsWith('http')" :href="dwc.identifiedByID" target="_blank" rel="noopener noreferrer" class="hover:text-secondary hover:underline">{{ dwc.identifiedBy }}</a><template v-else>{{ dwc.identifiedBy || 'unknown' }}</template><template v-if="dwc.dateIdentified">,</template></span>
            <span v-if="dwc.dateIdentified">{{ dwc.dateIdentified }}</span>
            <span v-if="dwc.identificationQualifier" class="italic">({{ dwc.identificationQualifier }})</span>
            <span v-if="identifiedAsHtml" v-html="identifiedAsHtml" />
          </div>

          <!-- Repository: where the specimen is physically held -->
          <div
            v-if="heldAt"
            class="mt-1 text-sm flex flex-wrap items-baseline gap-x-1.5"
          >
            <span class="text-base-soft shrink-0">Held at</span>
            <span class="font-semibold">{{ heldAt.name || heldAt.code }}</span>
            <span v-if="heldAt.name && heldAt.code">({{ heldAt.code }})</span>
          </div>

          <!-- Prior determination history — kept with the current determination, not filed away -->
          <div
            v-if="dwc.previousIdentifications"
            class="mt-1 text-sm flex flex-wrap items-baseline gap-x-1.5"
          >
            <span class="text-base-soft shrink-0">Prior det.</span>
            <span>{{ dwc.previousIdentifications }}</span>
          </div>

          <!-- Associated media thumbnails travel with identity, not buried in "Other" -->
          <div
            v-if="mediaImages.length || dwc.associatedMedia"
            class="mt-3"
          >
            <div v-if="mediaImages.length" class="flex flex-wrap gap-1.5">
              <button
                v-for="(img, i) in mediaImages"
                :key="img.id"
                type="button"
                class="block w-24 h-20 rounded border border-base-muted overflow-hidden bg-base-foreground shrink-0 cursor-pointer hover:opacity-80 transition"
                @click="lightboxIndex = i"
              ><img :src="img.thumb" class="w-full h-full object-cover" /></button>
            </div>
            <div v-else class="flex flex-col gap-0.5">
              <a
                v-for="url in dwc.associatedMedia.split(/[\s|,]+/).filter(Boolean)"
                :key="url"
                :href="url"
                target="_blank"
                rel="noopener noreferrer"
                class="text-secondary hover:underline truncate text-xs"
              >{{ url }}</a>
            </div>
          </div>
        </div>

        <!-- ── Primary details: always visible ── -->
        <dl class="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-0.5 pt-4">
          <template v-if="hasAny('recordedBy','eventDate','year','higherGeography','continent','waterBody','islandGroup','island','country','stateProvince','county','municipality','locality','verbatimLocality','habitat','locationRemarks','verbatimEventDate','samplingProtocol','samplingEffort','eventTime','fieldNumber','fieldNotes','eventRemarks','minimumElevationInMeters','verbatimElevation','minimumDepthInMeters','verbatimDepth')">
            <div class="col-span-2 mb-1">
              <h4 class="text-xs font-semibold uppercase tracking-wide opacity-40">Collecting event</h4>
            </div>
            <template v-if="dwc.recordedBy">
              <dt class="opacity-50 whitespace-nowrap">Recorded by</dt>
              <dd>
                <a v-if="dwc.recordedByID?.startsWith('http')" :href="dwc.recordedByID" target="_blank" rel="noopener noreferrer" class="text-secondary hover:underline">{{ dwc.recordedBy }}</a>
                <template v-else>{{ dwc.recordedBy }}</template>
              </dd>
            </template>
            <template v-if="dateDisplay">
              <dt class="opacity-50 whitespace-nowrap">{{ rowLabel.date }}</dt>
              <dd>{{ dateDisplay }}</dd>
            </template>
            <template v-if="dwc.higherGeography">
              <dt class="opacity-50 whitespace-nowrap">Higher geography</dt>
              <dd>{{ dwc.higherGeography }}</dd>
            </template>
            <template v-if="dwc.continent">
              <dt class="opacity-50 whitespace-nowrap">Continent</dt>
              <dd>{{ dwc.continent }}</dd>
            </template>
            <template v-if="dwc.waterBody">
              <dt class="opacity-50 whitespace-nowrap">Water body</dt>
              <dd>{{ dwc.waterBody }}</dd>
            </template>
            <template v-if="dwc.islandGroup">
              <dt class="opacity-50 whitespace-nowrap">Island group</dt>
              <dd>{{ dwc.islandGroup }}</dd>
            </template>
            <template v-if="dwc.island">
              <dt class="opacity-50 whitespace-nowrap">Island</dt>
              <dd>{{ dwc.island }}</dd>
            </template>
            <template v-if="dwc.country">
              <dt class="opacity-50 whitespace-nowrap">Country</dt>
              <dd>{{ dwc.country }}</dd>
            </template>
            <template v-if="dwc.stateProvince">
              <dt class="opacity-50 whitespace-nowrap">State / Province</dt>
              <dd>{{ dwc.stateProvince }}</dd>
            </template>
            <template v-if="dwc.county">
              <dt class="opacity-50 whitespace-nowrap">County</dt>
              <dd>{{ dwc.county }}</dd>
            </template>
            <template v-if="dwc.municipality">
              <dt class="opacity-50 whitespace-nowrap">Municipality</dt>
              <dd>{{ dwc.municipality }}</dd>
            </template>
            <template v-if="localityDisplay">
              <dt class="opacity-50 whitespace-nowrap">{{ rowLabel.locality }}</dt>
              <dd>{{ localityDisplay }}</dd>
            </template>
            <template v-if="dwc.habitat">
              <dt class="opacity-50 whitespace-nowrap">Habitat</dt>
              <dd>{{ dwc.habitat }}</dd>
            </template>
            <template v-if="dwc.locationRemarks">
              <dt class="opacity-50 whitespace-nowrap">Location remarks</dt>
              <dd>{{ dwc.locationRemarks }}</dd>
            </template>
          </template>

          <!-- Elevation / depth: no heading of their own, they continue the collecting event -->
          <template v-if="elevationDisplay">
            <dt class="opacity-50 whitespace-nowrap">{{ rowLabel.elevation }}</dt>
            <dd>{{ elevationDisplay }}</dd>
          </template>
          <template v-if="depthDisplay">
            <dt class="opacity-50 whitespace-nowrap">{{ rowLabel.depth }}</dt>
            <dd>{{ depthDisplay }}</dd>
          </template>

          <!-- Method and other event fields: last rows of the collecting event -->
          <!-- TaxonWorks fills samplingProtocol only from the collecting event's
               verbatim_method (Shared::Dwc::CollectingEventExtensions#dwc_sampling_protocol) -->
          <template v-if="dwc.samplingProtocol">
            <dt class="opacity-50 whitespace-nowrap">Verbatim method</dt>
            <dd>{{ dwc.samplingProtocol }}</dd>
          </template>
          <template v-if="dwc.samplingEffort">
            <dt class="opacity-50 whitespace-nowrap">Sampling effort</dt>
            <dd>{{ dwc.samplingEffort }}</dd>
          </template>
          <template v-if="dwc.eventTime">
            <dt class="opacity-50 whitespace-nowrap">Time</dt>
            <dd>{{ dwc.eventTime }}</dd>
          </template>
          <template v-if="dwc.fieldNumber">
            <dt class="opacity-50 whitespace-nowrap">Field no.</dt>
            <dd>{{ dwc.fieldNumber }}</dd>
          </template>
          <template v-if="dwc.fieldNotes">
            <dt class="opacity-50 whitespace-nowrap">Field notes</dt>
            <dd>{{ dwc.fieldNotes }}</dd>
          </template>
          <template v-if="dwc.eventRemarks">
            <dt class="opacity-50 whitespace-nowrap">Event remarks</dt>
            <dd>{{ dwc.eventRemarks }}</dd>
          </template>

          <template v-if="dwc.decimalLatitude || dwc.verbatimCoordinates">
            <div class="col-span-2 mt-3 mb-1">
              <h4 class="text-xs font-semibold uppercase tracking-wide opacity-40">Coordinates</h4>
            </div>
            <template v-if="coordinatesDisplay">
              <dt class="opacity-50 whitespace-nowrap">{{ rowLabel.coordinates }}</dt>
              <dd>{{ coordinatesDisplay }}</dd>
            </template>
            <template v-if="dwc.coordinateUncertaintyInMeters">
              <dt class="opacity-50 whitespace-nowrap">Uncertainty</dt>
              <dd>{{ dwc.coordinateUncertaintyInMeters }} m</dd>
            </template>
            <template v-if="datumDisplay">
              <dt class="opacity-50 whitespace-nowrap">{{ rowLabel.datum }}</dt>
              <dd>{{ datumDisplay }}</dd>
            </template>
            <template v-if="dwc.decimalLatitude && dwc.decimalLongitude">
              <dt class="opacity-50 whitespace-nowrap">Map</dt>
              <dd>
                <a
                  :href="`https://www.openstreetmap.org/?mlat=${dwc.decimalLatitude}&mlon=${dwc.decimalLongitude}&zoom=10`"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-secondary hover:underline"
                >Open in OpenStreetMap ↗</a>
              </dd>
            </template>
          </template>
        </dl>

        <p
          v-if="!hasAny('recordedBy','eventDate','year','higherGeography','continent','waterBody','islandGroup','island','country','stateProvince','county','municipality','locality','verbatimLocality','habitat','locationRemarks','verbatimEventDate','samplingProtocol','samplingEffort','eventTime','fieldNumber','fieldNotes','eventRemarks','minimumElevationInMeters','verbatimElevation','minimumDepthInMeters','verbatimDepth','decimalLatitude','verbatimCoordinates')"
          class="pt-4 text-xs opacity-50"
        >No location or collection event data recorded.</p>

        <!-- ── Biological associations — including ones only reachable via a wrapping
             AnatomicalPart (a nidus, an egg, ...), not just this record directly ── -->
        <dl
          v-if="bioAssociations.length"
          class="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-0.5 pt-4"
        >
          <div class="col-span-2 mb-1">
            <h4 class="text-xs font-semibold uppercase tracking-wide opacity-40">Biological associations</h4>
          </div>
          <template
            v-for="ba in bioAssociations"
            :key="ba.id"
          >
            <dt class="opacity-50 whitespace-nowrap">{{ ba.relationshipLabel }}</dt>
            <dd>
              <RouterLink
                v-if="ba.otherOtuId"
                :to="{ name: 'otus-id', params: { id: ba.otherOtuId } }"
                class="text-secondary hover:underline"
                @click="isModalVisible = false"
              ><em>{{ ba.otherName.italic }}</em>{{ ba.otherName.plain ? ' ' + ba.otherName.plain : '' }}</RouterLink>
              <template v-else><em v-if="ba.otherName.italic">{{ ba.otherName.italic }}</em>{{ ba.otherName.plain ? ' ' + ba.otherName.plain : '' }}</template>
            </dd>
          </template>
        </dl>
        <div
          v-else-if="isLoadingBioAssociations"
          class="pt-4 flex items-center gap-2 text-xs opacity-60"
        >
          <VSpinner class="h-3 w-3" />
          <span>Loading biological associations…</span>
        </div>

        <!-- ── Verbatim label: always visible, the label text as written ── -->
        <div
          v-if="dwc.verbatimLabel"
          class="pt-4"
        >
          <h4 class="text-xs font-semibold uppercase tracking-wide opacity-40 mb-1">Verbatim label</h4>
          <p class="whitespace-pre-line rounded border border-base-muted bg-base-foreground px-3 py-2">{{ dwc.verbatimLabel }}</p>
        </div>

        <!-- ── Everything else: catalog provenance, ID paperwork, georeference, morphology ── -->
        <details
          v-if="hasMoreDetails"
          class="mt-4 pt-3 border-t border-base-muted group"
        >
          <summary class="cursor-pointer text-xs font-semibold uppercase tracking-wide opacity-50 hover:opacity-80 select-none list-none flex items-center gap-1.5">
            <span class="inline-block motion-safe:transition-transform group-open:rotate-90">›</span>
            More details
          </summary>

          <dl class="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-0.5 mt-3">
            <!-- ── Record ── -->
            <div class="col-span-2 mb-1">
              <h4 class="text-xs font-semibold uppercase tracking-wide opacity-40">Record</h4>
            </div>
            <template v-if="dwc.basisOfRecord">
              <dt class="opacity-50 whitespace-nowrap">Basis of record</dt>
              <dd>{{ dwc.basisOfRecord }}</dd>
            </template>
            <template v-if="dwc.catalogNumber">
              <dt class="opacity-50 whitespace-nowrap">Catalog no.</dt>
              <dd>{{ dwc.catalogNumber }}</dd>
            </template>
            <template v-if="dwc.recordNumber">
              <dt class="opacity-50 whitespace-nowrap">Record no.</dt>
              <dd>{{ dwc.recordNumber }}</dd>
            </template>
            <template v-if="dwc.otherCatalogNumbers">
              <dt class="opacity-50 whitespace-nowrap">Other catalog nos.</dt>
              <dd>{{ dwc.otherCatalogNumbers }}</dd>
            </template>
            <template v-if="dwc.occurrenceID">
              <dt class="opacity-50 whitespace-nowrap">Occurrence ID</dt>
              <dd class="break-all">{{ dwc.occurrenceID }}</dd>
            </template>
            <!-- For database maintainers: the TaxonWorks record itself, not just the DwC export of it.
                 Linked in curator mode only (panels/_shared/curatorMode/curatorMode.js); the public sees the plain id. -->
            <dt class="opacity-50 whitespace-nowrap">TaxonWorks ID</dt>
            <dd>
              <template v-if="!isCuratorMode">{{ currentId }}</template>
              <a
                v-else
                :href="taxonWorksUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="text-secondary hover:underline"
              >{{ currentId }} ↗</a>
            </dd>

            <!-- ── Identification (paperwork not already surfaced as "Identified by" above) ── -->
            <template v-if="hasAny('verbatimIdentification','identificationRemarks')">
              <div class="col-span-2 mt-3 mb-1">
                <h4 class="text-xs font-semibold uppercase tracking-wide opacity-40">Identification</h4>
              </div>
              <template v-if="dwc.verbatimIdentification">
                <dt class="opacity-50 whitespace-nowrap">Verbatim ID</dt>
                <dd>{{ dwc.verbatimIdentification }}</dd>
              </template>
              <template v-if="dwc.identificationRemarks">
                <dt class="opacity-50 whitespace-nowrap">ID remarks</dt>
                <dd>{{ dwc.identificationRemarks }}</dd>
              </template>
            </template>

            <!-- ── Georeference ── -->
            <template v-if="hasAny('georeferencedBy','georeferenceProtocol','georeferenceSources','georeferenceRemarks')">
              <div class="col-span-2 mt-3 mb-1">
                <h4 class="text-xs font-semibold uppercase tracking-wide opacity-40">Georeference</h4>
              </div>
              <template v-if="dwc.georeferencedBy">
                <dt class="opacity-50 whitespace-nowrap">By</dt>
                <dd>{{ dwc.georeferencedBy }}</dd>
              </template>
              <template v-if="dwc.georeferencedDate">
                <dt class="opacity-50 whitespace-nowrap">Date</dt>
                <dd>{{ dwc.georeferencedDate }}</dd>
              </template>
              <template v-if="dwc.georeferenceProtocol">
                <dt class="opacity-50 whitespace-nowrap">Protocol</dt>
                <dd>{{ dwc.georeferenceProtocol }}</dd>
              </template>
              <template v-if="dwc.georeferenceSources">
                <dt class="opacity-50 whitespace-nowrap">Source</dt>
                <dd>{{ dwc.georeferenceSources }}</dd>
              </template>
              <template v-if="dwc.georeferenceRemarks">
                <dt class="opacity-50 whitespace-nowrap">Remarks</dt>
                <dd>{{ dwc.georeferenceRemarks }}</dd>
              </template>
            </template>

            <!-- ── Other ── -->
            <template v-if="hasAny('dynamicProperties','informationWithheld','dataGeneralizations','associatedTaxa','associatedReferences','associatedSequences')">
              <div class="col-span-2 mt-3 mb-1">
                <h4 class="text-xs font-semibold uppercase tracking-wide opacity-40">Other</h4>
              </div>
              <template v-if="dwc.associatedTaxa">
                <dt class="opacity-50 whitespace-nowrap">Associated taxa</dt>
                <dd>{{ dwc.associatedTaxa }}</dd>
              </template>
              <template v-if="dwc.associatedReferences">
                <dt class="opacity-50 whitespace-nowrap">Associated refs.</dt>
                <dd>{{ dwc.associatedReferences }}</dd>
              </template>
              <template v-if="dwc.associatedSequences">
                <dt class="opacity-50 whitespace-nowrap">Associated sequences</dt>
                <dd>{{ dwc.associatedSequences }}</dd>
              </template>
              <template v-if="dwc.dynamicProperties">
                <dt class="opacity-50 whitespace-nowrap">Dynamic properties</dt>
                <dd>{{ dwc.dynamicProperties }}</dd>
              </template>
              <template v-if="dwc.informationWithheld">
                <dt class="opacity-50 whitespace-nowrap">Information withheld</dt>
                <dd>{{ dwc.informationWithheld }}</dd>
              </template>
              <template v-if="dwc.dataGeneralizations">
                <dt class="opacity-50 whitespace-nowrap">Data generalizations</dt>
                <dd>{{ dwc.dataGeneralizations }}</dd>
              </template>
            </template>

            <!-- ── Specimen (least interesting, shown last) ── -->
            <template v-if="hasAny('sex','lifeStage','reproductiveCondition','behavior','preparations','individualCount','organismQuantity','occurrenceStatus','occurrenceRemarks')">
              <div class="col-span-2 mt-3 mb-1">
                <h4 class="text-xs font-semibold uppercase tracking-wide opacity-40">Specimen</h4>
              </div>
              <template v-if="dwc.sex">
                <dt class="opacity-50 whitespace-nowrap">Sex</dt>
                <dd>{{ dwc.sex }}</dd>
              </template>
              <template v-if="dwc.lifeStage">
                <dt class="opacity-50 whitespace-nowrap">Life stage</dt>
                <dd>{{ dwc.lifeStage }}</dd>
              </template>
              <template v-if="dwc.reproductiveCondition">
                <dt class="opacity-50 whitespace-nowrap">Reproductive condition</dt>
                <dd>{{ dwc.reproductiveCondition }}</dd>
              </template>
              <template v-if="dwc.behavior">
                <dt class="opacity-50 whitespace-nowrap">Behavior</dt>
                <dd>{{ dwc.behavior }}</dd>
              </template>
              <template v-if="dwc.preparations">
                <dt class="opacity-50 whitespace-nowrap">Preparations</dt>
                <dd>{{ dwc.preparations }}</dd>
              </template>
              <template v-if="dwc.individualCount">
                <dt class="opacity-50 whitespace-nowrap">Individual count</dt>
                <dd>{{ shownIndividualCount(dwc) }}</dd>
              </template>
              <template v-if="dwc.organismQuantity">
                <dt class="opacity-50 whitespace-nowrap">Quantity</dt>
                <dd>{{ dwc.organismQuantity }}{{ dwc.organismQuantityType ? ' ' + dwc.organismQuantityType : '' }}</dd>
              </template>
              <template v-if="dwc.occurrenceStatus">
                <dt class="opacity-50 whitespace-nowrap">Occurrence status</dt>
                <dd>{{ dwc.occurrenceStatus }}</dd>
              </template>
              <template v-if="dwc.occurrenceRemarks">
                <dt class="opacity-50 whitespace-nowrap">Remarks</dt>
                <dd>{{ dwc.occurrenceRemarks }}</dd>
              </template>
            </template>
          </dl>
        </details>
      </template>

      <p
        v-else-if="!isLoading"
        class="opacity-50"
      >No details available.</p>

    </div>
  </VModal>

  <!-- Reference detail for a clicked type material citation. A direct child
       of this component (not the outer VModal): VModal renders its own
       overlay, so nesting a second one here stacks correctly on close/reopen
       the same way ImageLightbox.vue's does. -->
  <ReferenceModal
    :citation="activeCitation"
    @close="activeCitation = null"
  />

  <!-- Media strip opens the shared lightbox. show-info-button=false: this
       lightbox must not offer its own ⓘ back into a DwcTable (recursion). -->
  <Teleport to="body">
    <ImageLightbox
      v-if="lightboxIndex !== null && mediaImages.length"
      :images="mediaImages"
      :index="lightboxIndex"
      :next="lightboxIndex < mediaImages.length - 1"
      :previous="lightboxIndex > 0"
      :show-info-button="false"
      @select-index="lightboxIndex = $event"
      @next="lightboxIndex++"
      @previous="lightboxIndex--"
      @close="lightboxIndex = null"
    />
  </Teleport>
</template>

<script setup>
import { ref, computed, watch, defineAsyncComponent } from 'vue'
import { makeAPIRequest } from '@/utils'
import { FIELD_OCCURRENCE, COLLECTION_OBJECT } from '@/constants/objectTypes'
import { resolveSpecimenRef, specimenKey } from './specimenRef.js'
import { identifiedAsNameHtml, repeatsTypeStatusName } from './otuTag.js'
import { otuLinkFallback, resolveOtuLinks } from './otuLink.js'
import { fetchInatObservations, inatSourceLabel } from './inatObservation.js'
import { stripHtml, shortCitation } from './citationText.js'
import { escHtml, splitScientificName } from './scientificName.js'
import TypeStatusChip from './TypeStatusChip.vue'
import { ADVENTIVE_CHIP_HTML, fetchAdventiveSpecimenKeys } from './adventive.js'
import { resolveInstitutionName, resolveCollectionName } from './grscicoll.js'
import { formatEventDate } from './eventDate.js'
import { shownIndividualCount } from './typeStatus.js'
import ReferenceModal from './ReferenceModal.vue'
import TwEditLink from './curatorMode/TwEditLink.vue'
import { useCuratorMode, twEditUrl, twRecordUrl } from './curatorMode/curatorMode.js'

const isCuratorMode = useCuratorMode()

// Lets a host that renders this above its own overlay (ImageLightbox's ⓘ button)
// know when the modal has been dismissed — so it can re-take key handling / the
// body scroll lock instead of both overlays reacting to one Escape.
const emit = defineEmits(['close'])

// Async: ImageLightbox statically imports this file (its ⓘ button opens a
// DwcTable), so importing it back statically would be a require cycle. It's
// also only needed once a media thumbnail is clicked.
const ImageLightbox = defineAsyncComponent(() => import('./ImageLightbox.vue'))

const isLoading = ref(false)
const isModalVisible = ref(false)
watch(isModalVisible, (visible) => {
  if (!visible) emit('close')
})
const dwc = ref(null)
const itemType = ref(null)
const currentId = ref(null)
const otuId = ref(null)
const institutionFullName = ref(null)
const collectionFullName = ref(null)
const mediaImages = ref([])
const lightboxIndex = ref(null)  // media-strip lightbox: index of open image, null = closed
const bioAssociations = ref([])
const isLoadingBioAssociations = ref(false)
const citations = ref([])
const activeCitation = ref(null)
const inatObservation = ref(null)  // { uuid, url } when imported from iNaturalist, else null
const isAdventive = ref(false)  // specimen tagged "Adventive"
const identifiedAs = ref(null)  // HTML of the name the specimen was identified as when that name is now a synonym, else null

const ENDPOINTS = {
  [COLLECTION_OBJECT]: (id) => `/collection_objects/${id}/dwc`,
  [FIELD_OCCURRENCE]: (id) => `/field_occurrences/${id}/dwc`
}

const TYPE_LABELS = {
  [COLLECTION_OBJECT]: 'Collection Object',
  [FIELD_OCCURRENCE]: 'Field Occurrence'
}

// The bare model-name route (e.g. /collection_objects/:id) is TaxonWorks' own
// resourceful URL for the record itself — same convention this app already
// relies on for /otus/:id RouterLinks. Requires a TaxonWorks login to view.
const TW_RECORD_PATH = {
  [COLLECTION_OBJECT]: (id) => `/collection_objects/${id}`,
  [FIELD_OCCURRENCE]: (id) => `/field_occurrences/${id}`
}
const TW_EDIT_URL = {
  [COLLECTION_OBJECT]: twEditUrl.collectionObject,
  [FIELD_OCCURRENCE]: twEditUrl.fieldOccurrence
}

const taxonWorksUrl = computed(() => {
  if (!currentId.value || !itemType.value) return null
  return twRecordUrl(TW_RECORD_PATH[itemType.value](currentId.value))
})

const taxonWorksEditUrl = computed(() => {
  if (!currentId.value || !TW_EDIT_URL[itemType.value]) return null
  return TW_EDIT_URL[itemType.value](currentId.value)
})

// Link text for the iNaturalist Source row. recordedBy is the observer on an
// imported record, and is already in the DwC payload — no extra request.
const inatSourceText = computed(() => inatSourceLabel(dwc.value?.recordedBy))

const typeLabel = computed(() => TYPE_LABELS[itemType.value] ?? itemType.value)

// Header subtitle carries provenance (what kind of record, where it's kept)
// so "Record" doesn't need its own always-visible section.
const subtitle = computed(() => {
  if (!dwc.value) return null
  const parts = [dwc.value.basisOfRecord, dwc.value.institutionCode, dwc.value.catalogNumber].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
})

// Repository line under identity: resolved full name(s), raw code(s) as
// fallback while resolving / when GRSciColl has no unambiguous match.
const heldAt = computed(() => {
  if (!dwc.value) return null
  const code = dwc.value.institutionCode
  const collCode = dwc.value.collectionCode
  if (!code && !collCode) return null
  const names = [institutionFullName.value, collectionFullName.value].filter(Boolean)
  const codes = [code, collCode].filter(Boolean)
  return {
    name: names.length ? names.join(' — ') : null,
    code: codes.join(' · ')
  }
})

function hasAny(...keys) {
  return dwc.value && keys.some((k) => dwc.value[k])
}

// The "More details" disclosure always has at least the TaxonWorks ID/link,
// so it's shown whenever a record is loaded.
const hasMoreDetails = computed(() => !!dwc.value)

// Date shown next to the collector's name
const metaDate = computed(() => formatEventDate(dwc.value || {}))

// Verbatim value in brackets after the interpreted one, only when it adds
// something: "1957-09-16 [verbatim: 16.IX.57]". One string, so Vue's
// whitespace condensing can't eat the space before the bracket.
function withVerbatim(value, verbatim, isSame = (a, b) => a === b) {
  const v = String(verbatim ?? '').trim()
  if (!v || (value && isSame(String(value).trim(), v))) return value || ''
  return value ? `${value} [verbatim: ${v}]` : v
}

// "800 – 900 m" from the interpreted min/max in metres
function metresRange(min, max) {
  if (!min && min !== 0) return ''
  return max && max !== min ? `${min} – ${max} m` : `${min} m`
}

// A verbatim elevation/depth like "800 m", "800-900m" or "800" says nothing the
// metres value doesn't: same numbers, and nothing but a metre unit around them.
// "2600 ft" or "ca. 800 m" is different and gets shown.
function sameMetres(min, max) {
  return (_, verbatim) => {
    if (verbatim.replace(/[\d.,\s\-–]|m(eters?|etres?)?\.?/gi, '') !== '') return false
    const nums = (verbatim.match(/\d+(?:[.,]\d+)?/g) || []).map((n) => Number(n.replace(',', '.')))
    const want = [min, max && max !== min ? max : null].filter((n) => n || n === 0).map(Number)
    return nums.length === want.length && nums.every((n, i) => n === want[i])
  }
}

const dateDisplay = computed(() => {
  const d = dwc.value || {}
  const verbatim = d.verbatimEventDate === d.eventDate ? null : d.verbatimEventDate
  return withVerbatim(metaDate.value, verbatim)
})

const localityDisplay = computed(() =>
  withVerbatim(dwc.value?.locality, dwc.value?.verbatimLocality)
)

const elevationDisplay = computed(() => {
  const d = dwc.value || {}
  const min = d.minimumElevationInMeters
  const max = d.maximumElevationInMeters
  return withVerbatim(metresRange(min, max), d.verbatimElevation, sameMetres(min, max))
})

const depthDisplay = computed(() => {
  const d = dwc.value || {}
  const min = d.minimumDepthInMeters
  const max = d.maximumDepthInMeters
  return withVerbatim(metresRange(min, max), d.verbatimDepth, sameMetres(min, max))
})

const datumDisplay = computed(() =>
  withVerbatim(dwc.value?.geodeticDatum, dwc.value?.verbatimSRS)
)

// Row labels: when only the verbatim value exists, the row says so
// ("Verbatim locality") instead of passing it off as the interpreted one.
const rowLabel = computed(() => {
  const d = dwc.value || {}
  const pick = (interpreted, verbatim, label, verbatimLabel) =>
    !interpreted && verbatim ? verbatimLabel : label
  return {
    date: pick(metaDate.value, d.verbatimEventDate, 'Date', 'Verbatim date'),
    locality: pick(d.locality, d.verbatimLocality, 'Locality', 'Verbatim locality'),
    elevation: pick(d.minimumElevationInMeters, d.verbatimElevation, 'Elevation', 'Verbatim elevation'),
    depth: pick(d.minimumDepthInMeters, d.verbatimDepth, 'Depth', 'Verbatim depth'),
    datum: pick(d.geodeticDatum, d.verbatimSRS, 'Datum', 'Verbatim datum'),
    coordinates: pick(d.decimalLatitude, d.verbatimCoordinates, 'Lat / Lon', 'Verbatim coordinates')
  }
})

const coordinatesDisplay = computed(() => {
  const d = dwc.value || {}
  const decimal = d.decimalLatitude ? `${d.decimalLatitude}, ${d.decimalLongitude}` : ''
  return withVerbatim(decimal, d.verbatimCoordinates)
})

const scientificNameParts = computed(() =>
  dwc.value?.scientificName
    ? splitScientificName(dwc.value.scientificName, { rank: dwc.value.taxonRank })
    : { italic: '', plain: '' }
)

const scientificNameSuffix = computed(() => {
  const plain = scientificNameParts.value.plain
  return plain ? ' ' + escHtml(plain) : ''
})

// "(as <i>Genus species</i> Author, Year)", italics as TaxonWorks marked them.
// Empty when the type-status badge already states that very name: a type
// designation is its own identification, so "(as …)" would only repeat it.
const identifiedAsHtml = computed(() => {
  if (!identifiedAs.value || repeatsTypeStatusName(identifiedAs.value, dwc.value?.typeStatus)) return ''
  return `(as ${identifiedAs.value})`
})

// Every loader started by show() checks this before writing, so a slow
// response for a record the user has already moved on from is dropped.
function isShowing(id, type) {
  return currentId.value === id && itemType.value === type
}

// OTU tag per OTU id, kept for the session: many specimens share one OTU and
// almost all of them sit on a valid name.
const otuTagCache = new Map()
function fetchOtuTag(otuIdVal) {
  if (!otuTagCache.has(otuIdVal)) {
    const request = makeAPIRequest
      .get(`/otus/${otuIdVal}`)
      .then(({ data }) => data.object_tag || '')
      .catch((e) => { otuTagCache.delete(otuIdVal); throw e })
    otuTagCache.set(otuIdVal, request)
  }
  return otuTagCache.get(otuIdVal)
}

async function loadMediaImages(associatedMedia, id, type) {
  const links = associatedMedia.split('|').map(l => l.trim()).filter(Boolean)
  const results = await Promise.all(
    links.map(link => {
      const m = link.match(/\/api\/v1(.+)/)
      if (!m) return Promise.resolve(null)
      // extend[] so the shared lightbox shows real attribution / source
      // instead of "attribution missing". Not depictions: these are the
      // specimen's own images, its type status is already in the modal.
      return makeAPIRequest
        .get(m[1], { params: { extend: ['attribution', 'source'] } })
        .then(({ data }) => data)
        .catch(() => null)
    })
  )
  if (!isShowing(id, type)) return
  mediaImages.value = results.filter(Boolean)
}

// The name of an OTU as read off the association itself (its tag and label);
// fetchBioAssociations replaces it with the one from the OTU record. Anything
// else (a CO/FO/AnatomicalPart on the other
// side of the relationship, which is rare in practice) falls back to plain
// text rather than trying to parse its catalog-string label.
function bioPartyLabel(entity) {
  if (!entity) return { italic: '', plain: '' }
  if (entity.base_class === 'Otu') {
    return otuLinkFallback(entity).label
  }
  return { italic: '', plain: (entity.object_label || '').split('\n')[0] }
}

// When OUR side of the association is an AnatomicalPart (e.g. "egg:
// FieldOccurrence 4997; ..."), the part name is the substance of the
// relationship — "egg collected from Corylus avellana", not just "collected
// from Corylus avellana" as if the whole organism were the source.
function anatomicalPartPrefix(entity) {
  if (!entity || entity.base_class !== 'AnatomicalPart') return null
  const label = entity.object_label || ''
  const idx = label.indexOf(': ')
  return idx > 0 ? label.slice(0, idx) : null
}

/**
 * Finds biological associations this specific CO/FO participates in — either
 * directly, or via a wrapping AnatomicalPart (a nidus, an egg, ...). There's
 * no server-side filter for "associations of the specimen an AnatomicalPart
 * wraps", so this fetches every association for the specimen's OTU (usually
 * a handful — this endpoint is a single species' worth of records) and
 * matches client-side with the same resolveSpecimenRef() the BA panel uses
 * to go the other direction (AnatomicalPart → wrapped specimen).
 */
async function fetchBioAssociations(otuIdVal, specimenType, specimenId) {
  if (!otuIdVal) return []
  const { data } = await makeAPIRequest.get('/biological_associations', {
    params: {
      'otu_query[otu_id][]': otuIdVal,
      extend: ['subject', 'object', 'biological_relationship'],
      per: 100
    }
  })

  const matches = []
  const partners = []
  for (const ba of data) {
    const subjRef = resolveSpecimenRef(ba.subject)
    const objRef = resolveSpecimenRef(ba.object)
    const weAreSubject = subjRef?.type === specimenType && subjRef?.id === specimenId
    const weAreObject = objRef?.type === specimenType && objRef?.id === specimenId
    if (!weAreSubject && !weAreObject) continue

    const us = weAreSubject ? ba.subject : ba.object
    const other = weAreSubject ? ba.object : ba.subject
    const rel = ba.biological_relationship || {}
    const partPrefix = anatomicalPartPrefix(us)
    const verb = weAreSubject ? (rel.name || '') : (rel.inverted_name || rel.name || '')
    matches.push({
      id: ba.id,
      relationshipLabel: partPrefix ? `${partPrefix} ${verb}` : verb,
      otherName: bioPartyLabel(other),
      otherOtuId: other?.base_class === 'Otu' ? other.id : null
    })
    if (other?.base_class === 'Otu') partners.push(other)
  }
  // Name and link of each partner OTU from its record, one batched request:
  // "Carex sp." is shown under that name and links to the page of Carex L.,
  // see otuLink.js.
  const links = await resolveOtuLinks(partners)
  for (const m of matches) {
    const link = m.otherOtuId && links.get(String(m.otherOtuId))
    if (link) Object.assign(m, { otherName: link.label, otherOtuId: link.otuId })
  }
  return matches
}

/**
 * CollectionObject and FieldOccurrence both support citations directly
 * (Shared::Citations) — fetched here since the DwC record itself has no
 * bibliographicCitation (TaxonWorks' DwcOccurrence builder doesn't map one
 * for CollectionObjects). When the record is type material, its
 * TypeMaterial's own citation(s) are fetched too and listed first — a
 * TypeMaterial's citations are the ones that actually matter most (they're
 * what designated this specimen as the type), while a plain CollectionObject
 * citation just documents where the specimen itself was reported/cited.
 *
 * extend[]=source so a clicked citation can open ReferenceModal with the
 * full source (source.cached), not just the short citation_source_body —
 * same shape imageCitations.js fetches for image citations.
 */
async function loadCitations(id, type, dwcData) {
  // Own-citation and type-material fetches are independent and fail independently:
  // a broken/unsupported type-material lookup must not also blank out the
  // specimen's own, already-working citations (or vice versa).
  const ownPromise = makeAPIRequest
    .get('/citations', {
      params: { citation_object_type: type, citation_object_id: [id], extend: ['source'] }
    })
    .then(({ data }) => data)
    .catch(() => [])

  const typeMaterialPromise = (type === COLLECTION_OBJECT && dwcData.typeStatus)
    ? loadTypeMaterialCitations(id).catch(() => [])
    : Promise.resolve([])

  const [ownCitations, typeMaterialCitations] = await Promise.all([ownPromise, typeMaterialPromise])

  if (!isShowing(id, type)) return
  const seen = new Set()
  citations.value = [...typeMaterialCitations, ...ownCitations].filter((c) => {
    if (seen.has(c.id)) return false
    seen.add(c.id)
    return true
  })
}

// The TypeMaterial record isn't reachable from the CollectionObject's own
// /dwc payload — look it up via extend[]=type_material, then fetch its
// citations the same way.
async function loadTypeMaterialCitations(collectionObjectId) {
  const { data } = await makeAPIRequest.get(`/collection_objects/${collectionObjectId}`, {
    params: { extend: ['type_material'] }
  })
  const typeMaterialIds = (data.type_material || [])
    .map((t) => t.global_id?.match(/TypeMaterial\/(\d+)/)?.[1])
    .filter(Boolean)
  if (!typeMaterialIds.length) return []

  const { data: citations } = await makeAPIRequest.get('/citations', {
    params: { citation_object_type: 'TypeMaterial', citation_object_id: typeMaterialIds, extend: ['source'] }
  })
  return citations
}

function show({ id, type }) {
  isModalVisible.value = true
  isLoading.value = true
  dwc.value = null
  institutionFullName.value = null
  collectionFullName.value = null
  itemType.value = type
  currentId.value = id
  otuId.value = null
  mediaImages.value = []
  lightboxIndex.value = null
  bioAssociations.value = []
  isLoadingBioAssociations.value = false
  citations.value = []
  activeCitation.value = null
  inatObservation.value = null
  identifiedAs.value = null
  isAdventive.value = false

  // Its tags are not in the DwC payload either; one /tags request.
  fetchAdventiveSpecimenKeys([{ type, id }])
    .then((keys) => {
      if (!isShowing(id, type)) return
      isAdventive.value = keys.has(specimenKey({ type, id }))
    })
    .catch(() => {})

  // Independent of the DwC request: the iNaturalist origin lives in
  // /identifiers, not in the DwC payload. For a CollectionObject this makes no
  // request: fetchInatObservations drops the types that can't carry the
  // identifier. Guarded against a fast reopen of a different record resolving
  // out of order.
  fetchInatObservations([{ type, id }])
    .then((bySpecimen) => {
      if (!isShowing(id, type)) return
      inatObservation.value = bySpecimen.get(specimenKey({ type, id })) || null
    })
    .catch(() => {})

  makeAPIRequest(ENDPOINTS[type](id))
    .then(({ data }) => {
      if (!isShowing(id, type)) return
      dwc.value = data
      otuId.value = data.otu_id ?? null
      if (data.institutionCode) {
        resolveInstitutionName(data.institutionCode, data.institutionID).then((name) => {
          if (!isShowing(id, type)) return
          institutionFullName.value = name
        })
      }
      if (data.collectionCode) {
        resolveCollectionName(data.collectionCode, data.institutionCode).then((name) => {
          if (!isShowing(id, type)) return
          collectionFullName.value = name
        })
      }
      if (data.associatedMedia) loadMediaImages(data.associatedMedia, id, type)
      if (data.otu_id) {
        // The DwC names are already re-pointed to the valid name; only the
        // determination's own OTU still says what it was identified as.
        fetchOtuTag(data.otu_id)
          .then((tag) => {
            if (!isShowing(id, type)) return
            identifiedAs.value = identifiedAsNameHtml(tag)
          })
          .catch(() => {})
        isLoadingBioAssociations.value = true
        fetchBioAssociations(data.otu_id, type, id)
          .then((matches) => { if (isShowing(id, type)) bioAssociations.value = matches })
          .catch(() => {})
          .finally(() => { if (isShowing(id, type)) isLoadingBioAssociations.value = false })
      }
      loadCitations(id, type, data)
    })
    .catch(() => {})
    .finally(() => {
      if (!isShowing(id, type)) return
      isLoading.value = false
    })
}

defineExpose({ show })
</script>
