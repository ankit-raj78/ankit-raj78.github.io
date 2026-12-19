const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/**
 * Bracket label: "[ TEXT ]" with one space inside each bracket.
 * @param {string} text
 * @returns {string}
 */
export function label(text) {
  return `[ ${String(text).toUpperCase()} ]`;
}

/**
 * "2026-03-14" -> "14 MAR 2026".
 * @param {string} iso YYYY-MM-DD
 * @returns {string}
 */
export function formatDate(iso) {
  const [year, month, day] = iso.split('-');
  return `${day.padStart(2, '0')} ${MONTHS[Number(month) - 1]} ${year}`;
}

/**
 * "2026-03" or "2026-03-14" -> "2026.03".
 * @param {string} iso YYYY-MM or YYYY-MM-DD
 * @returns {string}
 */
export function formatMonth(iso) {
  const [year, month] = iso.split('-');
  return `${year}.${month}`;
}

/**
 * Reading time in whole minutes, at 200 words per minute, never below 1.
 * Tags are stripped before counting, so attribute text is not counted.
 * @param {string} html
 * @returns {number}
 */
export function readMinutes(html) {
  const text = String(html).replace(/<[^>]*>/g, ' ');
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

/**
 * Zero-based index -> two-digit section number: the intro is "00", the next section "01".
 * @param {number} index
 * @returns {string}
 */
export function sectionNumber(index) {
  return String(index).padStart(2, '0');
}
