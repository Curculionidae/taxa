// Leaflet hands a click only to the topmost polygon, so where shapes overlap
// (Russia over European Russia, a country over one of its states) the popup
// showed just one of them. These helpers let the popup list every polygon
// under the click point instead.

// Ray casting on one ring of [lng, lat] pairs.
function ringContains(ring, x, y) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

// Outer ring minus holes.
function polygonContains(rings, x, y) {
  if (!rings?.length || !ringContains(rings[0], x, y)) return false
  return !rings.slice(1).some((hole) => ringContains(hole, x, y))
}

/**
 * Whether a GeoJSON Polygon/MultiPolygon contains the point (lng, lat).
 * Any other geometry type returns false. Leaflet reports clicks on a repeated
 * world copy with lng beyond ±180, so the point is also tried wrapped into
 * [-180, 180) (a shape stored across the antimeridian keeps the raw value).
 */
export function geometryContains(geometry, lng, lat) {
  const wrapped = ((((lng + 180) % 360) + 360) % 360) - 180
  return containsRaw(geometry, lng, lat) || (wrapped !== lng && containsRaw(geometry, wrapped, lat))
}

function containsRaw(geometry, lng, lat) {
  if (!geometry) return false
  if (geometry.type === 'Polygon') return polygonContains(geometry.coordinates, lng, lat)
  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates.some((rings) => polygonContains(rings, lng, lat))
  }
  if (geometry.type === 'GeometryCollection') {
    return (geometry.geometries || []).some((g) => containsRaw(g, lng, lat))
  }
  return false
}

export function isAreaGeometry(geometry) {
  return ['Polygon', 'MultiPolygon', 'GeometryCollection'].includes(geometry?.type)
}

/**
 * Popup properties for the clicked feature plus the other features under the
 * click. base[i] and target[i] stay paired; a record already listed is skipped.
 * Returns `clicked` itself when there is nothing to add.
 */
export function mergePopupProperties(clicked, others) {
  if (!others.length) return clicked
  const base = [...clicked.base]
  const target = [...clicked.target]
  const seen = new Set(base.map((b) => `${b.type}:${b.id}`))
  for (const props of others) {
    props.base.forEach((b, i) => {
      const key = `${b.type}:${b.id}`
      if (seen.has(key)) return
      seen.add(key)
      base.push(b)
      target.push(props.target[i])
    })
  }
  return { ...clicked, base, target }
}
