// Pure. Match a taxon / a lead's subtree against the selected checklists.
// No Vue, no network.

// `set`: the selected checklists that list the taxon (checklistsOf).
//   'in'      listed in at least one of them
//   'out'     listed in none
//   'unknown' not known: checklists still loading, or a rank they don't carry
export function territoryStatus(set, effectiveKeys) {
  if (!effectiveKeys || effectiveKeys.size === 0) return 'in'
  if (!set) return 'unknown'
  for (const k of set) if (effectiveKeys.has(k)) return 'in'
  return 'out'
}

// Roll a status up a lead: 'in' if ANY reachable terminal is in area; else
// 'unknown' if any reachable terminal is unknown (never dim a branch that might
// still be relevant); else 'out'. No reachable terminals -> 'unknown'.
export function leadGeoStatus(reachableOtuIds, territoriesByOtu, effectiveKeys) {
  if (!effectiveKeys || effectiveKeys.size === 0) return 'in'
  let sawUnknown = false
  let sawAny = false
  for (const id of reachableOtuIds || []) {
    sawAny = true
    const st = territoryStatus(territoriesByOtu.get(Number(id)), effectiveKeys)
    if (st === 'in') return 'in'
    if (st === 'unknown') sawUnknown = true
  }
  return !sawAny || sawUnknown ? 'unknown' : 'out'
}
