/**
 * Ring detection.
 *
 * The graph gives us every pair of customers that share a strong identifier
 * (see STRONG_LINKS). Recovering the rings from those pairs is just connected
 * components, which a tiny union-find does in near-linear time — no GDS plugin
 * required. We then score each ring so investigators see the worst first.
 */
import { read } from './db/driver.js';
import { STRONG_LINKS, CUSTOMERS_SUMMARY } from './queries/cypher.js';

class UnionFind {
  constructor() {
    this.parent = new Map();
  }
  find(x) {
    if (!this.parent.has(x)) this.parent.set(x, x);
    let root = x;
    while (this.parent.get(root) !== root) root = this.parent.get(root);
    // Path compression.
    let cur = x;
    while (this.parent.get(cur) !== root) {
      const next = this.parent.get(cur);
      this.parent.set(cur, root);
      cur = next;
    }
    return root;
  }
  union(a, b) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

function riskLevel(score) {
  if (score >= 70) return 'critical';
  if (score >= 45) return 'high';
  if (score >= 25) return 'elevated';
  return 'watch';
}

/**
 * Detect every ring, scored and sorted worst-first.
 * Returns { rings, totalRings }.
 */
export async function detectRings() {
  const links = await read(STRONG_LINKS);

  // 1. Union every linked pair into components.
  const uf = new UnionFind();
  const edgesByRoot = new Map();
  for (const { a, b, sharedType, sharedValue } of links) {
    uf.union(a, b);
    const key = `${a}|${b}|${sharedType}|${sharedValue}`;
    edgesByRoot.set(key, { a, b, sharedType, sharedValue });
  }

  // 2. Bucket customers + their edges by component root.
  const components = new Map(); // root -> { members:Set, edges:[], sharedValues:Set, types:{} }
  const ensure = (root) => {
    if (!components.has(root))
      components.set(root, {
        members: new Set(),
        edges: [],
        sharedValues: new Set(),
        types: {},
      });
    return components.get(root);
  };
  for (const e of edgesByRoot.values()) {
    const root = uf.find(e.a);
    const comp = ensure(root);
    comp.members.add(e.a);
    comp.members.add(e.b);
    comp.edges.push(e);
    comp.sharedValues.add(`${e.sharedType}:${e.sharedValue}`);
    comp.types[e.sharedType] = (comp.types[e.sharedType] || 0) + 1;
  }

  // 3. Pull loan exposure + status for all involved customers in one query.
  const allIds = [...new Set([...components.values()].flatMap((c) => [...c.members]))];
  const summaries = allIds.length
    ? await read(CUSTOMERS_SUMMARY, { ids: allIds })
    : [];
  const byId = new Map(summaries.map((s) => [s.id, s]));

  // 4. Score each component.
  const rings = [];
  let n = 0;
  for (const comp of components.values()) {
    const members = [...comp.members];
    const memberInfo = members.map(
      (id) => byId.get(id) || { id, name: id, status: 'active', exposure: 0 }
    );
    const exposure = memberInfo.reduce((s, m) => s + (m.exposure || 0), 0);
    const flagged = memberInfo.filter((m) => m.status !== 'active').length;
    const sharedIdentifiers = comp.sharedValues.size;

    // Weighted, then clamped to 0..100. Documented in the README.
    const score = Math.min(
      100,
      Math.round(
        members.length * 5 +
          sharedIdentifiers * 9 +
          (flagged / members.length) * 25 +
          exposure / 4000
      )
    );

    rings.push({
      id: `ring-${++n}`,
      size: members.length,
      members,
      sample: memberInfo
        .sort((a, b) => (b.exposure || 0) - (a.exposure || 0))
        .slice(0, 5)
        .map((m) => ({ id: m.id, name: m.name, status: m.status })),
      sharedIdentifiers,
      sharedTypeCounts: comp.types,
      exposure: Math.round(exposure),
      flagged,
      score,
      level: riskLevel(score),
    });
  }

  rings.sort((a, b) => b.score - a.score || b.size - a.size);
  // Re-number after sorting so ids reflect rank.
  rings.forEach((r, i) => (r.id = `ring-${i + 1}`));

  return { rings, totalRings: rings.length };
}
