export enum MarkdownAction {
  Bold = 'bold',
  Italic = 'italic',
  Strikethrough = 'strikethrough',
  Heading = 'heading',
  List = 'list',
  Link = 'link',
  Image = 'image',
}

/** Replace `from..to` of the text with `insert`, then select `selectionStart..selectionEnd`. */
export interface MarkdownEdit {
  from: number;
  to: number;
  insert: string;
  selectionStart: number;
  selectionEnd: number;
}

const INLINE_MARKERS = {
  [MarkdownAction.Bold]: '**',
  [MarkdownAction.Italic]: '*',
  [MarkdownAction.Strikethrough]: '~~',
} as const;

const URL_PLACEHOLDER = 'https://';
const LINK_TEXT_PLACEHOLDER = 'link text';
const IMAGE_TEXT_PLACEHOLDER = 'description';
const TEXT_PLACEHOLDER = 'text';
const WEB_ADDRESS = /^https?:\/\/\S+$/i;
const HEADING_PREFIX = /^#{1,6} /;
const HEADING = '## ';
const BULLET_PREFIX = /^[-*+] /;
const LIST_PREFIX = /^(?:[-*+]|\d+[.)]) /;
const LIST = '- ';
/** What opens a line (indent, quote, list or heading mark, task box): a mark goes after it. */
const LINE_OPENING = /^\s*(?:(?:>|[-*+]|\d+[.)]|#{1,6})[ \t]+(?:\[[ xX]\][ \t]+)?)*/;
/** A whole formatted span of each mark; the group is its words. */
const SPANS: Record<string, RegExp> = {
  '**': /\*\*(?=\S)(.+?)(?<=\S)\*\*/g,
  '*': /(?<!\*)\*(?![*\s])(.+?)(?<![\s*])\*(?!\*)/g,
  '~~': /~~(?=\S)(.+?)(?<=\S)~~/g,
};

/** How many times `char` repeats at the start (or the end) of the text. */
function runLength(text: string, char: string, fromEnd: boolean) {
  let count = 0;
  while (count < text.length && text[fromEnd ? text.length - 1 - count : count] === char) count++;
  return count;
}

/**
 * Whether `before` ends and `after` starts with this mark. One `*` is italic, two are bold, three
 * are both, so a run of stars is read by its length and not only by its first characters.
 */
function isWrapped(before: string, after: string, marker: string) {
  const char = marker[0];
  const run = Math.min(runLength(before, char, true), runLength(after, char, false));
  return marker === '*' ? run % 2 === 1 : run >= marker.length;
}

/** Whether the text holds marks of its own, so its outer marks may belong to different spans. */
function hasOwnMark(text: string, marker: string) {
  if (marker !== '*') return text.includes(marker);
  return (text.match(/\*+/g) ?? []).some((run) => run.length % 2 === 1);
}

/** Adds or removes the mark on one line, leaving what opens the line and the outer spaces alone. */
function toggleLine(line: string, marker: string, remove: boolean) {
  const opening = LINE_OPENING.exec(line)![0];
  const rest = line.slice(opening.length);
  const core = rest.trimEnd();
  const tail = rest.slice(core.length);
  if (!core) return line;
  const inner = core.slice(marker.length, -marker.length);
  const wrapped =
    core.length > marker.length * 2 && isWrapped(core, core, marker) && !hasOwnMark(inner, marker);
  if (remove) return wrapped ? opening + inner + tail : line;
  // Spans already inside become part of the one new span.
  return wrapped ? line : opening + marker + core.replace(SPANS[marker], '$1') + marker + tail;
}

function inline(value: string, start: number, end: number, marker: string): MarkdownEdit {
  const size = marker.length;
  const selected = value.slice(start, end);
  // The marks are just outside the selection: take them away.
  if (isWrapped(value.slice(0, start), value.slice(end), marker) && !hasOwnMark(selected, marker)) {
    return {
      from: start - size,
      to: end + size,
      insert: selected,
      selectionStart: start - size,
      selectionEnd: end - size,
    };
  }
  if (!selected.trim()) {
    const insert = selected + marker + TEXT_PLACEHOLDER + marker;
    const at = start + selected.length + size;
    return {
      from: start,
      to: end,
      insert,
      selectionStart: at,
      selectionEnd: at + TEXT_PLACEHOLDER.length,
    };
  }
  // A mark cannot span paragraphs or list items, so every line gets its own.
  const lines = selected.split('\n');
  const remove = lines
    .filter((line) => line.trim())
    .every((line) => toggleLine(line, marker, false) === line);
  const insert = lines.map((line) => toggleLine(line, marker, remove)).join('\n');
  // On one line the words stay selected, without the new marks and what opens the line.
  const added = !remove && lines.length === 1;
  const lead = added ? LINE_OPENING.exec(insert)![0].length + size : 0;
  const length = added ? insert.trimEnd().length - lead - size : insert.length;
  return {
    from: start,
    to: end,
    insert,
    selectionStart: start + lead,
    selectionEnd: start + lead + length,
  };
}

/**
 * Adds or removes a line prefix (heading or list) on every line the selection touches. `own` finds
 * the prefix that is already this one, `replaced` the prefix that gives way to it.
 */
function block(
  value: string,
  start: number,
  end: number,
  prefix: string,
  own: RegExp,
  replaced: RegExp
) {
  const from = start === 0 ? 0 : value.lastIndexOf('\n', start - 1) + 1;
  // A selection that ends right after a line break does not include the next line.
  const last = end > start && value[end - 1] === '\n' ? end - 1 : end;
  const next = value.indexOf('\n', last);
  const to = next === -1 ? value.length : next;
  const lines = value.slice(from, to).split('\n');
  const written = lines.filter((line) => line.trim());
  const remove = written.length > 0 && written.every((line) => own.test(line.trimStart()));
  const insert = lines
    .map((line) => {
      if (lines.length > 1 && !line.trim()) return line;
      // The indent keeps a nested item nested.
      const indent = line.slice(0, line.length - line.trimStart().length);
      const bare = line.slice(indent.length).replace(replaced, '');
      return indent + (remove ? '' : prefix) + bare;
    })
    .join('\n');
  // A bare cursor stays in its place in the line; a selection covers the changed lines.
  const cursor = Math.max(from, start + insert.length - (to - from));
  return {
    from,
    to,
    insert,
    selectionStart: start === end ? cursor : from,
    selectionEnd: start === end ? cursor : from + insert.length,
  };
}

/** `[text](address)` or `![description](address)`, with the part still to be written selected. */
function reference(value: string, from: number, to: number, image: boolean): MarkdownEdit {
  // Spaces and line breaks around the selection stay where they are.
  const raw = value.slice(from, to);
  const start = raw.trim() ? from + raw.length - raw.trimStart().length : from;
  const end = raw.trim() ? to - (raw.length - raw.trimEnd().length) : from;
  const selected = value.slice(start, end);
  const isAddress = WEB_ADDRESS.test(selected.trim());
  const placeholder = image ? IMAGE_TEXT_PLACEHOLDER : LINK_TEXT_PLACEHOLDER;
  const text = isAddress || !selected ? placeholder : selected.replace(/\s*\n\s*/g, ' ');
  const address = isAddress ? selected.trim() : URL_PLACEHOLDER;
  const open = image ? '![' : '[';
  const insert = `${open}${text}](${address})`;
  const selectText = isAddress || !selected;
  const at = start + open.length + (selectText ? 0 : text.length + 2);
  return {
    from: start,
    to: end,
    insert,
    selectionStart: at,
    selectionEnd: at + (selectText ? text.length : address.length),
  };
}

/** The change a toolbar button makes to the selected text. It never touches the rest. */
export function formatMarkdown(
  value: string,
  start: number,
  end: number,
  action: MarkdownAction
): MarkdownEdit {
  switch (action) {
    case MarkdownAction.Heading:
      return block(value, start, end, HEADING, HEADING_PREFIX, HEADING_PREFIX);
    case MarkdownAction.List:
      return block(value, start, end, LIST, BULLET_PREFIX, LIST_PREFIX);
    case MarkdownAction.Link:
      return reference(value, start, end, false);
    case MarkdownAction.Image:
      return reference(value, start, end, true);
    default:
      return inline(value, start, end, INLINE_MARKERS[action]);
  }
}
