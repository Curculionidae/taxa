// Is a taxon of a key in a country checklist? Pure: no Vue, no network.
//
// A checklist file (public/checklists/countries/<key>.json, written by
// modules/checklists) lists species and subspecies under their currently valid
// name, with the family to genus columns of each. A taxon matches by OTU id, or by
// its valid name at its rank (a species can have several OTUs).

import { normRank } from './completeness.js'

const COLUMN_RANKS = ['superfamily', 'family', 'subfamily', 'tribe', 'subtribe', 'genus']
export const NAME_RANKS = ['subspecies', 'variety', 'form']

// 'Aus (Bus) cus dus' -> { words: ['Aus', 'cus', 'dus'], subgenus: 'Aus (Bus)' }
function parseName(name) {
  const clean = String(name || '').replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim()
  const sub = /^(\S+) (\([^)]*\))/.exec(clean)
  return {
    words: (sub ? clean.replace(sub[2], ' ') : clean).split(/\s+/).filter(Boolean),
    subgenus: sub ? `${sub[1]} ${sub[2]}` : ''
  }
}

// records: the expanded records of one checklist -> Set of keys to look taxa up in.
// Reassessed records are no evidence (the checklist page does not count them either).
export function checklistKeys(records) {
  const keys = new Set()
  const seen = new Set()
  for (const r of records || []) {
    if (r.reassessed) continue
    keys.add(`otu:${r.otu_id}`)
    // on every record: those of one OTU can differ in their classification
    for (const rank of COLUMN_RANKS) if (r[rank]) keys.add(`${rank}:${r[rank]}`)

    let name = String(r.scientificName || '')
    if (seen.has(name)) continue
    seen.add(name)
    const author = r.scientificNameAuthorship
    if (author && name.endsWith(author)) name = name.slice(0, -author.length)
    const { words, subgenus } = parseName(name)
    if (subgenus) keys.add(`subgenus:${subgenus}`)
    // a subspecies also puts its species on the list
    if (words.length > 1) keys.add(`species:${words[0]} ${words[1]}`)
    if (words.length > 2) keys.add(`name:${words.join(' ')}`)
    // listed as the species itself: its subspecies can't be ruled out
    if (words.length === 2) keys.add(`undivided:${words.join(' ')}`)
  }
  return keys
}

// taxon: { otuId, rank, name } with the valid name without author. The keys it can be
// found under, or null when the checklists say nothing about its rank (a section, a
// supertribe, a taxon without a name): then its status stays unknown.
export function taxonKeys({ otuId, rank, name } = {}) {
  const r = normRank(rank)
  const { words, subgenus } = parseName(name)
  let key = null
  if (COLUMN_RANKS.includes(r)) key = words.length ? `${r}:${words[0]}` : null
  else if (r === 'subgenus') key = subgenus ? `subgenus:${subgenus}` : null
  else if (r === 'species') key = words.length > 1 ? `species:${words[0]} ${words[1]}` : null
  else if (NAME_RANKS.includes(r)) key = words.length > 2 ? `name:${words.join(' ')}` : null
  if (!key) return null
  return otuId == null ? [key] : [key, `otu:${otuId}`]
}

// Which of the selected checklists list the taxon: Set of checklist keys (empty: none),
// or null when it can't be told: its rank; a subspecies of which a checklist lists only the
// species; or it is in none of the loaded checklists but a selected one is missing. `lists`: Map<checklist key, Set from checklistKeys>.
export function checklistsOf(taxon, lists, selected) {
  const keys = taxonKeys(taxon)
  if (!keys) return null
  const all = [...selected]
  const found = new Set(all.filter((c) => keys.some((k) => lists.get(c)?.has(k))))
  if (found.size) return found
  const species = NAME_RANKS.includes(normRank(taxon.rank))
    ? `undivided:${parseName(taxon.name).words.slice(0, 2).join(' ')}`
    : null
  return all.every((c) => lists.has(c) && !lists.get(c).has(species)) ? found : null
}
