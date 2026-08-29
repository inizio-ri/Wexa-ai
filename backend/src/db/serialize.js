/**
 * Turn raw neo4j-driver Node / Relationship objects into the plain
 * `{ nodes, edges }` shape the frontend graph component expects.
 *
 * We key everything on `elementId` (a stable string) rather than the numeric
 * identity, and we de-duplicate so the same node appearing on several paths is
 * emitted once.
 */

function isNode(x) {
  return x && Array.isArray(x.labels) && x.properties && x.elementId !== undefined;
}
function isRel(x) {
  return x && typeof x.type === 'string' && x.properties && x.elementId !== undefined;
}

/** A short, human-friendly caption for a node, chosen per label. */
function captionFor(labels, props) {
  const label = labels[0];
  switch (label) {
    case 'Customer':
      return props.name || props.id;
    case 'Device':
      return `${props.kind || 'device'} · ${props.os || ''}`.trim();
    case 'Phone':
      return props.number;
    case 'Email':
      return props.address;
    case 'Address':
      return props.line || props.city || props.id;
    case 'Card':
      return `•••• ${props.last4 || ''}`.trim();
    case 'BankAccount':
      return props.number;
    case 'Ip':
      return props.address;
    case 'Loan':
      return props.id;
    default:
      return props.id || label;
  }
}

function nodeToJson(n) {
  return {
    id: n.elementId,
    kind: n.labels[0],
    labels: n.labels,
    caption: captionFor(n.labels, n.properties),
    properties: n.properties,
  };
}

function relToJson(r) {
  return {
    id: r.elementId,
    source: r.startNodeElementId,
    target: r.endNodeElementId,
    type: r.type,
    properties: r.properties,
  };
}

/**
 * Build a de-duplicated graph from arrays of driver nodes and relationships.
 * Extra nodes/edges can be mixed in from several query columns.
 */
export function toGraph(nodes = [], rels = []) {
  const nodeMap = new Map();
  const edgeMap = new Map();

  for (const n of nodes.flat()) {
    if (isNode(n) && !nodeMap.has(n.elementId)) nodeMap.set(n.elementId, nodeToJson(n));
  }
  for (const r of rels.flat()) {
    if (isRel(r) && !edgeMap.has(r.elementId)) edgeMap.set(r.elementId, relToJson(r));
  }

  // Drop any edge whose endpoints aren't in the node set (defensive).
  const edges = [...edgeMap.values()].filter(
    (e) => nodeMap.has(e.source) && nodeMap.has(e.target)
  );

  return { nodes: [...nodeMap.values()], edges };
}

export { isNode, isRel, nodeToJson, relToJson };
