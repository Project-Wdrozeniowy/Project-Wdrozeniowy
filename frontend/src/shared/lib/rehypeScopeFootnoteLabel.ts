interface Node {
  properties?: Record<string, unknown>;
  children?: Node[];
}

/** The id the renderer gives every footnote heading, whatever prefix the other ids have. */
const LABEL = 'footnote-label';

function visit(node: Node, id: string) {
  const { properties } = node;
  if (properties?.id === LABEL) properties.id = id;
  const described = properties?.ariaDescribedBy;
  if (Array.isArray(described)) {
    properties!.ariaDescribedBy = described.map((value) => (value === LABEL ? id : value));
  }
  node.children?.forEach((child) => visit(child, id));
}

/** Several texts share a page, so each footnote heading needs an id of its own. */
export function rehypeScopeFootnoteLabel({ prefix }: { prefix: string }) {
  return (tree: Node) => visit(tree, prefix + LABEL);
}
