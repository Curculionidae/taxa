/**
 * associationExport.js
 *
 * The rows of the panel's download file (ts, 2026-12-08): every biological
 * association of the taxon with everything the panel knows about it,
 * whichever view is open. One row per association; for Subject and Object the
 * name in current use, the name as recorded, the classification, the
 * anatomical part, the record (CollectionObject/FieldOccurrence) with its DwC
 * locality, collector and date; then relationship, citations, asserted
 * distributions, depictions, tags and data attributes.
 *
 * In R terms: this builds the data frame that write.table(sep = "\t") writes;
 * the panel (PanelBiologicalAssociationsV2.vue) loads the data, this file only
 * arranges it. It reuses the Advanced row model (makeAdvancedRows), so names
 * read exactly as in Advanced.
 */
import { makeAdvancedRows } from './advancedAssociations.js'
import { plainText } from './makeBiologicalAssociation.js'

/** Specimen DwC fields per side: [column suffix, DwC term]. */
const DWC_FIELDS = [
  ['catalog number', 'catalogNumber'], ['country', 'country'], ['state/province', 'stateProvince'],
  ['county', 'county'], ['locality', 'locality'], ['latitude', 'decimalLatitude'],
  ['longitude', 'decimalLongitude'], ['date', 'eventDate'], ['collector', 'recordedBy'],
  ['determiner', 'identifiedBy']
]
const NAME_FIELDS = ['name', 'name as recorded', 'family', 'subfamily', 'tribe', 'genus', 'subgenus',
  'species', 'authorship', 'anatomical part', 'record type', 'record ID', 'OTU ID']

/** Annotation kinds the download needs, as loadAdvancedMetadata names them. */
export const EXPORT_METADATA_KINDS = ['citations', 'distributions', 'depictions', 'tags', 'attributes']

export function associationExportHeader() {
  const side = label => [...NAME_FIELDS, ...DWC_FIELDS.map(([name]) => name)].map(field => `${label} ${field}`)
  return ['Association ID', ...side('Subject'), 'Relationship', ...side('Object'),
    'Citations', 'Full references', 'Citation notes', 'Asserted distributions', 'Depictions', 'Tags', 'Data attributes']
}

/** Current name with authorship; a family-level participant is its family. */
function currentName(participant) {
  const name = [participant.genus, participant.subgenus ? `(${participant.subgenus})` : '', participant.species]
    .filter(Boolean).join(' ') || participant.family || ''
  return [name, participant.species ? participant.authorship : ''].filter(Boolean).join(' ')
}

/** The name the record was entered under, if TaxonWorks keeps it as a
 * synonym of the current one ("Show original names" in Advanced); otherwise
 * the current name. */
function recordedName(original, current) {
  const names = original.speciesNames.length ? original.speciesNames : original.genusNames
  return names.length > 1 ? [names[0].name, names[0].authorship].filter(Boolean).join(' ') : current
}

function participantCells(raw, side, current, original) {
  const name = currentName(current)
  const dwc = current.dwc || {}
  return [name, recordedName(original, name), current.family, current.subfamily, current.tribe,
    current.genus, current.subgenus, current.species, current.species ? current.authorship : '',
    current.part, current.specimen?.type || '', current.specimen?.id ?? '',
    raw[`${side}_otu_id`] ?? (raw[side]?.type === 'Otu' ? raw[side].id : ''),
    ...DWC_FIELDS.map(([, term]) => dwc[term] ?? '')]
}

/**
 * rows: the /biological_associations/basic rows (Advanced's index rows);
 * taxa: { otuById, dwcBySpecimen }; metadata: Map per kind from
 * loadAdvancedMetadata. Returns the header row and one row per association,
 * every cell a string.
 */
export function associationExportCells(rows, taxa, metadata = {}, classification = new Map()) {
  const current = makeAdvancedRows(rows, taxa, { original: { subject: false, object: false }, showAuthorship: false },
    metadata, classification, true)
  const original = makeAdvancedRows(rows, taxa, { original: { subject: true, object: true }, showAuthorship: true },
    {}, classification, true)
  const body = rows.map((raw, index) => {
    const row = current[index]
    const distributions = metadata.distributions?.get(String(raw.id)) || []
    return [raw.id,
      ...participantCells(raw, 'subject', row.subject, original[index].subject),
      row.relationship,
      ...participantCells(raw, 'object', row.object, original[index].object),
      row.citationList.map(citation => citation.short).join('; '),
      row.citationList.map(citation => plainText(citation.full)).filter(Boolean).join('; '),
      row.citationNotes.join('; '),
      distributions.map(item => item.isAbsent ? `${item.area} (absent)` : item.area).join('; '),
      metadata.depictions ? row.depictions : '',
      row.tags.join('; '),
      row.attributes.map(item => `${item.name}: ${item.value}`).join('; ')]
  })
  return [associationExportHeader(), ...body].map(cells => cells.map(value => String(value ?? '')))
}

const PLAIN_NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i

/** One cell as a spreadsheet reads it safely:
 * - tabs and line breaks become spaces, so every record stays on one line;
 * - text starting with = + - @ gets a leading ' -- Excel and LibreOffice would
 *   otherwise run it as a formula. Numbers such as -33.5 stay numbers;
 * - a cell holding " is put in quotes with each " doubled, so a quote at the
 *   start of a cell cannot swallow the tabs after it. R's read.delim() and
 *   readr::read_tsv() read such a cell back as the one value it was. */
export function tsvCell(value) {
  let text = String(value ?? '').replace(/[\t\r\n]+/g, ' ').trim()
  if (/^[=+\-@]/.test(text) && !PLAIN_NUMBER.test(text)) text = `'${text}`
  return text.includes('"') ? `"${text.replace(/"/g, '""')}"` : text
}

/** Tab-separated text, one line per row (cells as tsvCell writes them). */
export function associationTsv(cells) {
  return cells.map(row => row.map(tsvCell).join('\t')).join('\n') + '\n'
}
