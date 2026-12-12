/**
 * eventDate.js
 *
 * Formats a DwC collecting-event date for display: the verbatim eventDate
 * when present, else whatever of day/month/year is populated, joined
 * "day.month.year" (the "specimen label" convention DwcTable.vue's identity
 * block uses). Never requires all three: a record with only a month and
 * day, or only a year, still shows that partial date rather than nothing.
 * Without a year the month is written out ("May", "16 May"): a bare "5" or
 * "16.5" reads as a number, not a date.
 *
 * Depended on by:
 *   - ./DwcTable.vue (formatEventDate)
 *   - ../PanelSpecimenOccurrences/components/SingleSpeciesOccurrences.vue (eventDatePhrase)
 *
 * If you change this file, sanity-check both call sites.
 *
 * @param {{eventDate?: string, day?: string|number, month?: string|number, year?: string|number}} record
 * @returns {string|null}
 */
export function formatEventDate({ eventDate, day, month, year } = {}) {
  if (eventDate) return eventDate
  const name = !year && monthName(month)
  if (name) return day ? `${Number(day)} ${name}` : name
  const parts = [day, month, year].filter(Boolean)
  return parts.length ? parts.join('.') : null
}

/**
 * The date as it reads in a sentence ("collected …", "leg. N. N., …"):
 * "in May" for a month without year, "on 16 May" for day and month without
 * year, otherwise formatEventDate unchanged ("1973-10", "1990").
 */
export function eventDatePhrase(record = {}) {
  const date = formatEventDate(record)
  if (!date || record.eventDate || record.year || !monthName(record.month)) return date
  return `${record.day ? 'on' : 'in'} ${date}`
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December']

function monthName(month) {
  const n = Number(month)
  return Number.isInteger(n) && n >= 1 && n <= 12 ? MONTHS[n - 1] : null
}
