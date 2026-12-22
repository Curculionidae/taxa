import { DISABLE_LAYER_OPTIONS } from '@/components/Map/constants'
import geojsonDefaultOptions from '@/components/Map/utils/geojsonOptions'
import { computed, ref, unref } from 'vue'
import {
  featureTypeMaterialKind,
  featureIsAdventive,
  featureHasAdventiveSpecimen,
  featureIsAbsent,
  enrichedPolygonStyleDelta,
  enrichedMarkerIconOptions,
  enrichedMarkerZIndex,
  ADVENTIVE_HATCH_CLASS,
  asArray
} from './enrichedStyle.js'
import {
  geometryContains,
  isAreaGeometry,
  mergePopupProperties
} from '../utils/overlappingShapes.js'

const asPopupProps = (p) => ({ ...p, base: asArray(p.base), target: asArray(p.target) })

// Popup properties for a click on an area: this feature plus every other area
// on the map under the click point (Leaflet only delivers the click to the
// topmost one). Markers keep their own popup.
function popupPropertiesAt(feature, layer, latlng) {
  const map = layer._map
  if (!map || !latlng || !isAreaGeometry(feature.geometry)) return feature.properties
  const others = []
  const seen = new Set([feature])
  map.eachLayer((other) => {
    const f = other.feature
    if (!f || seen.has(f) || !isAreaGeometry(f.geometry)) return
    seen.add(f)
    if (!asArray(f.properties?.base).some(({ label }) => Boolean(label))) return
    if (geometryContains(f.geometry, latlng.lng, latlng.lat)) others.push(asPopupProps(f.properties))
  })
  return others.length
    ? mergePopupProperties(asPopupProps(feature.properties), others)
    : feature.properties
}

export function makeGeojsonOptions({
  popupElement,
  popupItem,
  adventiveAdIds,
  adventiveSpecimenKeys,
  typeStatusByCoId
}) {
  return function (args) {
    const { L } = args
    const defaults = geojsonDefaultOptions(args)
    const kindOf = (f) => featureTypeMaterialKind(f, unref(typeStatusByCoId))

    return {
      style: (feature) => {
        const base = defaults.style(feature)
        // Absence wins outright: an adventive tag on the disputed presence
        // record must not repaint a corrected/absent shape back to purple.
        if (featureIsAbsent(feature)) return base
        const kind = kindOf(feature)
        const adventive = !kind && featureIsAdventive(feature, unref(adventiveAdIds))
        const delta = enrichedPolygonStyleDelta(kind, adventive)
        if (!delta) return base

        const next = { ...base, ...delta }
        if (adventive) {
          next.className = `${base.className || ''} ${ADVENTIVE_HATCH_CLASS}`.trim()
        }
        return next
      },

      pointToLayer: (feature, latLng) => {
        const kind = kindOf(feature)
        const adventive =
          !kind && featureHasAdventiveSpecimen(feature, unref(adventiveSpecimenKeys))
        // stamp the resolved kind so the cluster pie (Mixed.js) can colour it
        if (feature.properties) {
          feature.properties.typeMaterialKind = kind || undefined
          feature.properties.adventive = adventive || undefined
        }

        const iconOptions = enrichedMarkerIconOptions(kind, adventive)
        if (!iconOptions) return defaults.pointToLayer(feature, latLng)

        const marker = L.marker(latLng, {
          icon: L.divIcon(iconOptions),
          zIndexOffset: enrichedMarkerZIndex(kind, adventive)
        })
        marker.pm?.setOptions?.(DISABLE_LAYER_OPTIONS)
        return marker
      },

      onEachFeature: (feature, layer) => {
        layer.pm.setOptions(DISABLE_LAYER_OPTIONS)
        layer.pm.disable()

        if (asArray(feature.properties.base).some(({ label }) => Boolean(label))) {
          layer.on('popupopen', (e) => {
            popupItem.value = popupPropertiesAt(feature, layer, e.popup?.getLatLng())
          })
          layer.on('popupclose', () => (popupItem.value = null))

          layer.bindPopup(popupElement.value, {
            minWidth: 400,
            maxWidth: 400
          })
          // A second click on the same polygon only moves its open popup
          // (Leaflet fires no new popupopen), so redo the overlap list there.
          // Registered after bindPopup, so it runs after Leaflet's own handler.
          layer.on('click', (e) => {
            if (layer.isPopupOpen()) {
              popupItem.value = popupPropertiesAt(feature, layer, e.latlng)
            }
          })
        }
      }
    }
  }
}

export function useGeojsonOptions({
  popupElement,
  adventiveAdIds,
  adventiveSpecimenKeys,
  typeStatusByCoId
}) {
  const popupItem = ref(null)

  const geojsonOptions = computed(() =>
    makeGeojsonOptions({
      popupElement,
      popupItem,
      adventiveAdIds,
      adventiveSpecimenKeys,
      typeStatusByCoId
    })
  )

  return {
    geojsonOptions,
    popupItem
  }
}
