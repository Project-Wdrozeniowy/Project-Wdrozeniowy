import { CSV_BOM, csvBlob, csvCell, toCsv } from '@/shared/lib/csv';
import { blobBytes, blobText, parseCsv } from '@/test/csvParse';

describe('csvCell', () => {
  it('writes a number as it is, and a missing value as an empty cell', () => {
    expect(csvCell(0)).toBe('0');
    expect(csvCell(12)).toBe('12');
    expect(csvCell(0.125)).toBe('0.125');
    expect(csvCell(null)).toBe('');
  });

  it('quotes every text, so a comma, a quote or a line break can never move a cell', () => {
    expect(csvCell('plain')).toBe('"plain"');
    expect(csvCell('a, b')).toBe('"a, b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('two\nlines')).toBe('"two\nlines"');
    expect(csvCell('two\r\nlines')).toBe('"two\r\nlines"');
    expect(csvCell('')).toBe('""');
  });

  it.each(['=', '+', '-', '@', '\t', '\r'])(
    'protects a text that starts with %j from being run as a formula, with a leading apostrophe',
    (start) => {
      expect(csvCell(`${start}SUM(A1)`)).toBe(`"'${start}SUM(A1)"`);
    }
  );

  it('protects the classic payloads, also behind quotes', () => {
    expect(csvCell('=HYPERLINK("http://x","click")')).toBe(`"'=HYPERLINK(""http://x"",""click"")"`);
    expect(csvCell('@SUM(1+1)')).toBe(`"'@SUM(1+1)"`);
    expect(csvCell('-2+3')).toBe(`"'-2+3"`);
    expect(csvCell('+1')).toBe(`"'+1"`);
  });

  it('leaves a text alone when the dangerous character is not the first one', () => {
    expect(csvCell('a=b')).toBe('"a=b"');
    expect(csvCell('Tech - News')).toBe('"Tech - News"');
    expect(csvCell('x@y')).toBe('"x@y"');
    expect(csvCell(' =1')).toBe('" =1"');
  });

  it('does not touch a number, even a negative one: it is a number, not a text', () => {
    expect(csvCell(-3)).toBe('-3');
    expect(csvCell(-0.5)).toBe('-0.5');
  });

  it('writes a number as a plain decimal, never in the exponent form a spreadsheet reads as text', () => {
    expect(csvCell(0.0001)).toBe('0.0001');
    expect(csvCell(1e-7)).toBe('0.0000001');
    expect(csvCell(1e21)).toBe('1000000000000000000000');
    expect(csvCell(1234567)).toBe('1234567');
  });

  it('leaves a value that is not a finite number empty, instead of writing NaN or Infinity', () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(csvCell(value)).toBe('');
    }
  });

  it('keeps every character of a label: accents, scripts and emoji', () => {
    expect(csvCell('Café — Ünïcode 日本語 😀')).toBe('"Café — Ünïcode 日本語 😀"');
  });
});

describe('toCsv', () => {
  it('writes the header and the rows with CRLF line ends, and a final line end', () => {
    expect(
      toCsv(
        ['A', 'B'],
        [
          ['x', 1],
          ['y', null],
        ]
      )
    ).toBe('"A","B"\r\n"x",1\r\n"y",\r\n');
  });

  it('writes only the header for no rows', () => {
    expect(toCsv(['A'], [])).toBe('"A"\r\n');
  });

  it('is read back as the same cells, whatever they hold (a reader as RFC 4180 describes)', () => {
    const rows = [
      ['AI / Tech', 12, 0.25],
      ['Comma, and "quote"', 0, null],
      ['Two\nlines', 3, 1],
      ['😀 日本語 é', 1, 0.5],
      ['=2+2', 5, 0.1],
    ] as const;

    const parsed = parseCsv(
      toCsv(
        ['Category', 'Posts', 'Share'],
        rows.map((row) => [...row])
      )
    );

    expect(parsed[0]).toEqual(['Category', 'Posts', 'Share']);
    expect(parsed.slice(1)).toEqual([
      ['AI / Tech', '12', '0.25'],
      ['Comma, and "quote"', '0', ''],
      ['Two\nlines', '3', '1'],
      ['😀 日本語 é', '1', '0.5'],
      ["'=2+2", '5', '0.1'],
    ]);
  });
});

describe('csvBlob', () => {
  it('is UTF-8 with a byte order mark, so a spreadsheet reads the accents right', async () => {
    const blob = csvBlob('"é"\r\n');

    expect(blob.type).toBe('text/csv;charset=utf-8');
    expect(CSV_BOM).toBe('﻿');
    const bytes = await blobBytes(blob);
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(await blobText(blob)).toBe('﻿"é"\r\n');
  });
});
