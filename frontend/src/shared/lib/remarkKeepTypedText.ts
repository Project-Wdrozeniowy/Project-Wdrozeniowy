interface Node {
  type: string;
  value?: string;
  identifier?: string;
  children?: Node[];
  position?: { start: { offset?: number }; end: { offset?: number } };
}

const FLOW_PARENTS = ['root', 'blockquote', 'listItem', 'footnoteDefinition'];

function referencedFootnotes(node: Node, found = new Set<string>()) {
  if (node.type === 'footnoteReference') found.add(node.identifier!);
  node.children?.forEach((child) => referencedFootnotes(child, found));
  return found;
}

function visit(node: Node, source: string, footnotes: Set<string>) {
  node.children?.forEach((child, index) => {
    // A definition, and a footnote nobody refers to, are never shown by Markdown.
    const hidden =
      child.type === 'definition' ||
      (child.type === 'footnoteDefinition' && !footnotes.has(child.identifier!));
    if (child.type !== 'html' && !hidden) return visit(child, source, footnotes);
    const value = hidden
      ? source.slice(child.position!.start.offset, child.position!.end.offset)
      : child.value;
    const text: Node = { type: 'text', value };
    node.children![index] = FLOW_PARENTS.includes(node.type)
      ? { type: 'paragraph', children: [text] }
      : text;
  });
}

/**
 * Keeps on screen what Markdown would drop: anything written like HTML (shown as characters, never
 * as markup) and lines such as `[Update]: solved`. Comments were plain text before Markdown, so
 * `List<String>` in an old one must stay whole.
 */
export function remarkKeepTypedText() {
  return (tree: Node, file: { toString(): string }) =>
    visit(tree, String(file), referencedFootnotes(tree));
}
