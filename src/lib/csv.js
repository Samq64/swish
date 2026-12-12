/**
 * CSV export of time entries, for the reports view. Pure (no DOM) so it can be
 * unit-tested; the caller turns the string into a download.
 *
 * One row per completed entry, oldest first. Dates and times are written in
 * the browser's local time (matching what the app shows), as ISO-style
 * `YYYY-MM-DD` / `HH:MM` so spreadsheets parse them regardless of locale.
 * Duration is given both as decimal hours (easy to sum) and as h:mm.
 */
import { entryDurationMin, entryProject, entryTagNames } from './entries.js';

const HEADER = [
  'Date',
  'Start',
  'End',
  'Duration (h)',
  'Duration',
  'Project',
  'Tags',
  'Description',
];

const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/**
 * Quote a field per RFC 4180 when it needs it. Text that a spreadsheet would
 * read as a formula (leading =, +, -, at-sign, tab or CR) gets a leading apostrophe so
 * a user-entered description can't execute on open. Numbers pass through.
 */
export function csvField(value) {
  if (value == null) return '';
  if (typeof value === 'number') return String(value);
  let s = String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * @param {import('../data/repository.js').TimeEntry[]} entries
 * @param {{ projectsById: Map<string, {name: string}>, tagsById: Map<string, {name: string}> }} lookups
 * @returns {string} CSV text (CRLF line endings, no BOM)
 */
export function entriesToCsv(entries, { projectsById, tagsById }) {
  const rows = entries
    .filter((e) => e.end)
    .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime())
    .map((e) => {
      const start = new Date(e.start);
      const end = new Date(/** @type {string} */ (e.end));
      const min = Math.round(entryDurationMin(e));
      return [
        ymd(start),
        hm(start),
        hm(end),
        Math.round((min / 60) * 100) / 100,
        `${Math.floor(min / 60)}:${pad(min % 60)}`,
        entryProject(e, projectsById)?.name ?? '',
        entryTagNames(e, tagsById).join(', '),
        e.description?.trim() ?? '',
      ];
    });
  return [HEADER, ...rows].map((r) => r.map(csvField).join(',')).join('\r\n') + '\r\n';
}
