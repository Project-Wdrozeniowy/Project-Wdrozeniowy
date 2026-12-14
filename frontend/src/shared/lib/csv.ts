/** A cell of a CSV file: a number as it is, a text quoted and protected, `null` empty. */
export type CsvCell = string | number | null;

/** The byte order mark that tells a spreadsheet the file is UTF-8, so accents and scripts survive. */
export const CSV_BOM = '﻿';

/**
 * A text that starts with one of these is run as a formula by a spreadsheet (a "CSV injection": a
 * label such as `=HYPERLINK(...)` typed by a user). Tab and carriage return are included because
 * some programs trim them before they look at the first character.
 */
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * A number as a plain decimal: `String` would write a tiny or huge one as `1e-7`, which a
 * spreadsheet reads as text. A value that is not a finite number (`NaN`, `Infinity`) has no honest
 * way to be written, so the cell is left empty.
 */
function csvNumber(value: number): string {
  if (!Number.isFinite(value)) return '';
  return value.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 });
}

/**
 * One cell. A number is written as it is (a negative number is still a number, not a formula). A
 * text is always quoted, with its quotes doubled, so a comma, a quote or a line break can never move
 * a cell, and a text that would start a formula gets a leading apostrophe, which spreadsheets show as
 * plain text and the file keeps visible.
 */
export function csvCell(value: CsvCell): string {
  if (value === null) return '';
  if (typeof value === 'number') return csvNumber(value);
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

/** A header and rows as CSV text: CRLF line ends and a final line end, as RFC 4180 describes. */
export function toCsv(header: string[], rows: CsvCell[][]): string {
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** The file for a download: UTF-8 with a byte order mark. */
export function csvBlob(text: string): Blob {
  return new Blob([CSV_BOM, text], { type: 'text/csv;charset=utf-8' });
}
