import { describe, expect, it } from 'vitest';
import { formatMarkdown, MarkdownAction } from '@/shared/lib/markdownFormat';

/** `«` and `»` in a case mark the selection. */
function run(marked: string, action: MarkdownAction) {
  const start = marked.indexOf('«');
  const end = marked.indexOf('»') - 1;
  const value = marked.replace(/[«»]/g, '');
  const edit = formatMarkdown(value, start, end, action);
  const next = value.slice(0, edit.from) + edit.insert + value.slice(edit.to);
  return `${next.slice(0, edit.selectionStart)}«${next.slice(edit.selectionStart, edit.selectionEnd)}»${next.slice(edit.selectionEnd)}`;
}

describe('formatMarkdown', () => {
  it.each([
    [MarkdownAction.Bold, 'a «word» b', 'a **«word»** b'],
    [MarkdownAction.Bold, 'a **«word»** b', 'a «word» b'],
    [MarkdownAction.Bold, 'a «**word**» b', 'a «word» b'],
    [MarkdownAction.Bold, 'a «word » b', 'a **«word»**  b'],
    [MarkdownAction.Bold, '«one\n\ntwo»', '«**one**\n\n**two**»'],
    [MarkdownAction.Bold, 'a «»', 'a **«text»**'],
    [MarkdownAction.Italic, '**«word»**', '***«word»***'],
    [MarkdownAction.Italic, '***«word»***', '**«word»**'],
    [MarkdownAction.Strikethrough, '«old»', '~~«old»~~'],
    [MarkdownAction.Heading, 'one\nt«»wo', 'one\n## t«»wo'],
    [MarkdownAction.Heading, '## t«»wo', 't«»wo'],
    [MarkdownAction.List, 'x\n«one\ntwo»\ny', 'x\n«- one\n- two»\ny'],
    [MarkdownAction.List, '«- one\n- two»', '«one\ntwo»'],
    [MarkdownAction.Link, 'see «docs»', 'see [docs](«https://»)'],
    [MarkdownAction.Link, '«https://a.test/x»', '[«link text»](https://a.test/x)'],
    [MarkdownAction.Image, '«»', '![«description»](https://)'],
    [MarkdownAction.Bold, '«**a** and **b**»', '**«a and b»**'],
    [MarkdownAction.Italic, '«*a* and *b*»', '*«a and b»*'],
    [MarkdownAction.Bold, '«- one\n- two»', '«- **one**\n- **two**»'],
    [MarkdownAction.Bold, '«## Title»', '## **«Title»**'],
    [MarkdownAction.Bold, '«- **one**»', '«- one»'],
    [MarkdownAction.Link, '«word\n»next', '[word](«https://»)\nnext'],
    [MarkdownAction.Heading, '«»\nabc', '## «»\nabc'],
    [MarkdownAction.List, '«- a\n  - b»', '«a\n  b»'],
    [MarkdownAction.List, '«1. a»', '«- a»'],
  ])('%s: %j becomes %j', (action, before, after) => {
    expect(run(before, action)).toBe(after);
  });
});
