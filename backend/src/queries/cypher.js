/**
 * All Cypher used by the application, in one place.
 *
 * Design notes
 * ------------
 * - Every query takes its inputs as `$parameters`. Nothing is ever built by
 *   string concatenation from user input, so the queries are injection-safe and
 *   the database can cache their plans.
 * - "Strong identifiers" are attributes that a real person should almost never
 *   share with a stranger: the physical device, the payment card, the payout
 *   bank account and the phone number. Fraud rings reuse these across many
 *   synthetic identities to save money and effort — that reuse is exactly what
 *   turns a pile of lookalike accounts into a detectable *ring*.
 * - "Weak identifiers" (email, address, login IP) are shown for context but are
 *   not treated as ring evidence on their own, because legitimate people share
 *   them (households, offices, shared Wi-Fi).
 */

// The relationship types that connect a Customer to a strong identifier.
// Reused across queries so the definition of "linked" stays consistent.
const STRONG = 'USED_DEVICE|PAID_WITH|PAYOUT_TO|HAS_PHONE';
const ALL_LINKS =
  'USED_DEVICE|PAID_WITH|PAYOUT_TO|HAS_PHONE|HAS_EMAIL|LIVES_AT|LOGGED_IN_FROM';

/**
 * Uniqueness constraints (each also creates a backing index). Run once by the
 * seed script. Constraints keep the identifier nodes de-duplicated, which is
 * what lets two customers "meet" at the same Device / Card / etc.
 */
export const CONSTRAINTS = [
  'CREATE CONSTRAINT customer_id IF NOT EXISTS FOR (c:Customer) REQUIRE c.id IS UNIQUE',
  'CREATE CONSTRAINT device_id IF NOT EXISTS FOR (d:Device) REQUIRE d.id IS UNIQUE',
  'CREATE CONSTRAINT phone_number IF NOT EXISTS FOR (p:Phone) REQUIRE p.number IS UNIQUE',
  'CREATE CONSTRAINT email_address IF NOT EXISTS FOR (e:Email) REQUIRE e.address IS UNIQUE',
  'CREATE CONSTRAINT address_id IF NOT EXISTS FOR (a:Address) REQUIRE a.id IS UNIQUE',
  'CREATE CONSTRAINT card_id IF NOT EXISTS FOR (c:Card) REQUIRE c.id IS UNIQUE',
  'CREATE CONSTRAINT bank_id IF NOT EXISTS FOR (b:BankAccount) REQUIRE b.id IS UNIQUE',
  'CREATE CONSTRAINT ip_address IF NOT EXISTS FOR (i:Ip) REQUIRE i.address IS UNIQUE',
  'CREATE CONSTRAINT loan_id IF NOT EXISTS FOR (l:Loan) REQUIRE l.id IS UNIQUE',
];

/** Wipe every node/relationship. Used at the start of a seed run. */
export const WIPE = 'MATCH (n) DETACH DELETE n';

/**
 * Dashboard headline numbers, computed in a single round-trip using
 * independent CALL subqueries (classic Neo4j-5 syntax, broadly compatible).
 */
export const STATS = `
CALL { MATCH (c:Customer) RETURN count(c) AS totalCustomers }
CALL { MATCH (c:Customer) WHERE c.status IN ['flagged','blocked'] RETURN count(c) AS flaggedCustomers }
CALL { MATCH (:Customer)-[:APPLIED_FOR]->(l:Loan) RETURN count(l) AS totalLoans, coalesce(sum(l.amount),0.0) AS totalExposure }
CALL {
  MATCH (x)<-[:${STRONG}]-(c:Customer)
  WITH x, count(DISTINCT c) AS shared
  WHERE shared > 1
  RETURN count(x) AS sharedIdentifiers, coalesce(sum(shared),0) AS accountsOnSharedIds
}
RETURN totalCustomers, flaggedCustomers, totalLoans, totalExposure,
       sharedIdentifiers, accountsOnSharedIds
`;

/**
 * Loan exposure sitting on accounts that share a strong identifier with at
 * least one other account — the money genuinely at risk if a ring defaults.
 * We collect DISTINCT loans first, then sum, so equal amounts aren't merged.
 */
export const EXPOSURE_AT_RISK = `
MATCH (x)<-[:${STRONG}]-(c:Customer)
WITH x, count(DISTINCT c) AS shared
WHERE shared > 1
MATCH (x)<-[:${STRONG}]-(c:Customer)-[:APPLIED_FOR]->(l:Loan)
WHERE l.status IN ['approved','disbursed','pending']
WITH collect(DISTINCT l) AS loans, collect(DISTINCT c) AS custs
RETURN reduce(s = 0.0, l IN loans | s + l.amount) AS exposureAtRisk,
       size(custs) AS customersAtRisk
`;

/**
 * Free-text search over customers by id, name, email or phone.
 * `toLower` + CONTAINS gives a forgiving, case-insensitive match.
 */
export const SEARCH_CUSTOMERS = `
MATCH (c:Customer)
OPTIONAL MATCH (c)-[:HAS_EMAIL]->(e:Email)
OPTIONAL MATCH (c)-[:HAS_PHONE]->(p:Phone)
WITH c, e, p
WHERE toLower(c.name) CONTAINS toLower($q)
   OR toLower(c.id)   CONTAINS toLower($q)
   OR toLower(coalesce(e.address,'')) CONTAINS toLower($q)
   OR toLower(coalesce(p.number,''))  CONTAINS toLower($q)
RETURN DISTINCT c.id AS id, c.name AS name, c.status AS status,
       c.country AS country, c.signupDate AS signupDate
ORDER BY c.status DESC, c.name
LIMIT 25
`;

/** Full profile for one customer, including their attributes and loans. */
export const CUSTOMER_DETAIL = `
MATCH (c:Customer {id: $id})
OPTIONAL MATCH (c)-[:HAS_EMAIL]->(e:Email)
OPTIONAL MATCH (c)-[:HAS_PHONE]->(p:Phone)
OPTIONAL MATCH (c)-[:LIVES_AT]->(a:Address)
OPTIONAL MATCH (c)-[:USED_DEVICE]->(d:Device)
OPTIONAL MATCH (c)-[:PAID_WITH]->(card:Card)
OPTIONAL MATCH (c)-[:PAYOUT_TO]->(bank:BankAccount)
OPTIONAL MATCH (c)-[:APPLIED_FOR]->(l:Loan)
RETURN c AS customer,
       e.address AS email,
       p.number  AS phone,
       a { .line, .city, .country } AS address,
       collect(DISTINCT d { .id, .kind, .os })        AS devices,
       collect(DISTINCT card { .id, .last4, .brand })  AS cards,
       collect(DISTINCT bank { .id, .number })         AS bankAccounts,
       collect(DISTINCT l { .id, .amount, .status, .appliedAt }) AS loans
`;

/**
 * ===== MULTI-HOP TRAVERSAL (2 hops) =====
 * Customers reachable from the seed through a shared STRONG identifier —
 * Customer -> (Device/Card/Bank/Phone) -> Customer. Two relationship hops, and
 * the core "who is this person directly connected to?" question. We also report
 * exactly which identifier they share.
 */
export const DIRECT_ACCOMPLICES = `
MATCH (seed:Customer {id: $id})-[r1:${STRONG}]->(x)<-[r2:${STRONG}]-(other:Customer)
WHERE other.id <> seed.id
RETURN other.id AS id, other.name AS name, other.status AS status,
       labels(x)[0] AS sharedType,
       coalesce(x.number, x.last4, x.id) AS sharedValue,
       type(r1) AS via,
       count(*) AS strength
ORDER BY strength DESC, other.status DESC
`;

/**
 * ===== VARIABLE-LENGTH TRAVERSAL — the query a relational DB hates =====
 * Starting from one customer, walk outward through shared strong identifiers up
 * to `depth` relationship hops and return the whole connected component as a
 * subgraph (nodes + relationships) ready to draw. In SQL this is a recursive
 * self-join of unknown depth across several junction tables at once; in Cypher
 * it is a single MATCH.
 *
 * `depth` is embedded as a literal because Cypher does not allow a parameter
 * inside variable-length bounds. It is coerced to an integer and clamped to a
 * small range by the caller (see routes), so this is not untrusted-string
 * interpolation.
 */
export function ringSubgraph(depth) {
  const d = Math.max(1, Math.min(6, Math.trunc(Number(depth) || 4)));
  return `
MATCH path = (seed:Customer {id: $id})-[:${STRONG}*1..${d}]-(:Customer)
WITH collect(path) AS paths
CALL { WITH paths UNWIND paths AS p UNWIND nodes(p) AS n RETURN collect(DISTINCT n) AS nodes }
CALL { WITH paths UNWIND paths AS p UNWIND relationships(p) AS r RETURN collect(DISTINCT r) AS relationships }
RETURN nodes, relationships
`;
}

/**
 * ===== SHORTEST PATH between two customers =====
 * How is customer A connected to customer B? Returns the shortest chain of
 * shared identifiers linking them, or nothing if they're unrelated.
 */
export const SHORTEST_LINK = `
MATCH (a:Customer {id: $from}), (b:Customer {id: $to})
MATCH path = shortestPath((a)-[:${ALL_LINKS}*..10]-(b))
RETURN nodes(path) AS nodes, relationships(path) AS relationships,
       length(path) AS hops
`;

/**
 * All customer-to-customer edges that go through a shared STRONG identifier.
 * The app runs a tiny union-find over these edges to recover the connected
 * components (the rings). Doing the *linking* in the graph and the trivial
 * clustering in code keeps us independent of the GDS plugin.
 */
export const STRONG_LINKS = `
MATCH (a:Customer)-[:${STRONG}]->(x)<-[:${STRONG}]-(b:Customer)
WHERE a.id < b.id
RETURN a.id AS a, b.id AS b,
       labels(x)[0] AS sharedType,
       coalesce(x.number, x.last4, x.id) AS sharedValue
`;

/** Amounts + status for a set of customers (used to score detected rings). */
export const CUSTOMERS_SUMMARY = `
UNWIND $ids AS cid
MATCH (c:Customer {id: cid})
OPTIONAL MATCH (c)-[:APPLIED_FOR]->(l:Loan)
RETURN c.id AS id, c.name AS name, c.status AS status, c.country AS country,
       coalesce(sum(l.amount),0.0) AS exposure
`;

/**
 * Identifier "hubs": a single device/card/bank/phone used by many accounts.
 * A high count here is a classic smurfing signal.
 */
export const IDENTIFIER_HUBS = `
MATCH (x)<-[r:${STRONG}]-(c:Customer)
WITH x, type(r) AS via, count(DISTINCT c) AS accounts
WHERE accounts >= $minAccounts
RETURN labels(x)[0] AS type, via,
       coalesce(x.number, x.last4, x.id) AS value,
       accounts
ORDER BY accounts DESC
LIMIT 50
`;
