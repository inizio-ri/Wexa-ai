# Ariadne — Technical Walkthrough & Interview Prep

Everything you need to explain and defend the project line by line. Read this
once end-to-end, then skim the **Likely questions** section the night before.

---

## 1. The 30-second pitch

> "Ariadne is a fraud-ring detection console for a digital lender. Fraudsters
> create many synthetic identities, but to save effort they reuse the same
> devices, payment cards, mule bank accounts and phones across those identities.
> Each account looks fine on its own — the fraud only appears in the connections.
> I modelled customers and their identifiers as a graph in CognoDB, so 'find the
> whole ring this account belongs to' is a single traversal instead of a pile of
> recursive SQL joins. The UI lets a non-technical investigator search an account
> and watch its ring draw itself."

## 2. Why this use case (and why it earns a graph)

The evaluator explicitly checks whether you picked a problem where a graph
*genuinely* helps. The argument:

- The core questions are about **relationships of unknown depth**: "who is this
  connected to?", "show the whole ring", "how are these two related?".
- In a relational schema, identifiers live in separate tables joined to customers
  through junction tables. One hop = a UNION of self-joins across those tables.
  The *whole ring* is a **recursive CTE** fanning out across five junction tables
  at once — slow, long, and it must know which identifier types to chase.
- In a graph, "follow a relationship" is the native operation. Traversal cost
  depends on how connected the local neighbourhood is, **not** on total table
  size, so pulling one ring stays fast as the customer base grows.

If asked "couldn't you do this in Postgres?": *Yes, technically, with recursive
CTEs — but it's the wrong tool. The query is awkward to write, hard to read, and
gets slower as data grows because every hop is a fresh join against big tables. A
graph makes the natural question the natural query.*

## 3. Architecture at a glance

```
Browser (React SPA)
   │  fetch /api/*
   ▼
Express API  ── config.js (env only here)
   │            middleware/errorHandler.js  (driver errors → clean 503)
   │            routes/*  →  db/driver.js (read/write helpers)
   ▼                              │  parameterised Cypher
CognoDB (openCypher over Bolt) ◄──┘
```

**Request lifecycle** (e.g. open a ring):
1. React calls `GET /api/customers/C000004/network?depth=4` via `lib/api.js`.
2. The route validates/clamps `depth`, builds the query from `queries/cypher.js`,
   and calls `read(cypher, { id })` — **id is a parameter, never concatenated**.
3. `db/driver.js` opens a short-lived READ session on the shared driver, runs the
   query, returns plain records, closes the session.
4. `db/serialize.js` turns driver `Node`/`Relationship` objects into
   `{ nodes, edges }`.
5. React renders it with Cytoscape.

**Layering rule:** routes never touch the driver directly; nothing reads
`process.env` except `config.js`. That separation is what makes the code easy to
test and reason about.

## 4. The data model — and why

**Nodes:** `Customer`, `Device`, `Card`, `BankAccount`, `Phone`, `Email`,
`Address`, `Ip`, `Loan`.
**Relationships (all from Customer):** `USED_DEVICE`, `PAID_WITH`, `PAYOUT_TO`,
`HAS_PHONE`, `HAS_EMAIL`, `LIVES_AT`, `LOGGED_IN_FROM`, `APPLIED_FOR`.

Key modelling decisions to be able to defend:

- **Identifiers are their own nodes, not properties on Customer.** That's the
  whole point: if a device is a shared *node*, two customers using it literally
  meet at that node — the fraud signal is a path. If the device were a string
  property, you'd be back to scanning and joining.
- **Uniqueness constraints on every identifier key** (`Device.id`, `Phone.number`,
  …). The constraint both de-duplicates (so sharing produces one node, not two)
  and creates a backing index so lookups are fast. Defined in `CONSTRAINTS` in
  `cypher.js`, applied by the seed script.
- **Strong vs weak identifiers.** `Device / Card / BankAccount / Phone` are
  *strong* — a stranger shouldn't share them with you — so they define rings.
  `Email / Address / Ip` are *weak* (households, offices, shared Wi-Fi make
  sharing legitimate), so they're shown for context and used by the connection
  finder, but never define a ring alone. This is a deliberate false-positive
  control, and a great thing to raise unprompted.
- **`Loan` is a node, not a number** so exposure can be aggregated per account and
  per ring, and so the model could later carry loan status transitions.

## 5. The queries (all in `backend/src/queries/cypher.js`)

Have these four straight in your head:

1. **Two-hop traversal — direct links** (`DIRECT_ACCOMPLICES`):
   `Customer → identifier → Customer`. The core "who's directly connected?" It
   also returns *which* identifier they share, so the UI can explain the link.

2. **Variable-length traversal — the whole ring** (`ringSubgraph(depth)`): the
   headline query.
   ```cypher
   MATCH path = (seed:Customer {id:$id})-[:USED_DEVICE|PAID_WITH|PAYOUT_TO|HAS_PHONE*1..4]-(:Customer)
   ```
   `*1..4` walks 1–4 relationship hops through any mix of strong identifiers and
   returns the connected subgraph. **Why the depth is inlined, not a `$param`:**
   Cypher does not allow a parameter inside variable-length bounds, so I coerce it
   to an integer and clamp it to 1–6 in code — that's validated integer
   interpolation, not untrusted-string concatenation. Know this; it's the one
   place that *looks* like it breaks the "no string-built Cypher" rule and doesn't.

3. **Shortest path** (`SHORTEST_LINK`): `shortestPath((a)-[...*..10]-(b))` — "how
   are these two related?" The query relational databases effectively can't do.

4. **Identifier hubs** (`IDENTIFIER_HUBS`): one identifier used by ≥ N accounts —
   a smurfing signal. Demonstrates aggregation over the graph.

Supporting: `STATS` (dashboard counts via independent `CALL {}` subqueries in one
round-trip), `EXPOSURE_AT_RISK`, `SEARCH_CUSTOMERS` (case-insensitive `CONTAINS`),
`CUSTOMER_DETAIL` (map projections like `a { .line, .city }`), `STRONG_LINKS`
(feeds ring detection), `CUSTOMERS_SUMMARY`.

## 6. Ring detection — and why not GDS

`STRONG_LINKS` returns every *pair* of customers that share a strong identifier.
Recovering rings from those pairs is just **connected components**, which a tiny
**union-find** does in near-linear time (`backend/src/rings.js`). I deliberately
did the *linking* in the graph (the hard part) and the trivial clustering in
application code, because the free CognoDB tier doesn't include the Graph Data
Science (GDS) plugin — so `gds.wcc` isn't available. This keeps the app portable
and dependency-light. If GDS were available, I'd swap the union-find for a WCC
call; the interface wouldn't change.

**Scoring** (documented, intentionally simple — I can defend it as a heuristic,
not a production model):
```
score = 5×accounts + 9×distinctSharedIds + 25×(fractionFlagged) + exposure/4000  → clamp 0..100
buckets: critical ≥70, high ≥45, elevated ≥25, watch below
```

## 7. Engineering decisions to call out

- **One driver, many sessions.** The `neo4j.driver` is a heavyweight, thread-safe
  connection pool created once (`getDriver()`); each query gets a short-lived
  session. Pool capped at 40, well under the free tier's 200-connection limit.
- **`disableLosslessIntegers: true`** so counts come back as normal JS numbers and
  serialise straight to JSON (Neo4j integers are 64-bit and otherwise arrive as
  objects).
- **Parameterisation everywhere** → injection-safe *and* lets CognoDB cache query
  plans.
- **Graceful DB-down.** `verifyConnectivity()` returns a status object instead of
  throwing; the server starts even if the DB is unreachable and logs a warning.
  A single Express error handler maps driver errors (`ServiceUnavailable`, auth,
  routing) to `503 { error, message }`. The frontend polls `/api/health` and shows
  a banner. This is a requirement ("graceful error handling when the database is
  unreachable") and an easy point to score.
- **Secrets only via env.** `config.js` is the sole reader of `process.env`, and it
  *fails loud* if a required var is missing or still a placeholder. `.env` is
  git-ignored; `.env.example` documents the shape.
- **Single-service hosting.** In production the API serves the built React app and
  falls back to `index.html` for client routes, so the whole thing deploys as one
  free web service.
- **Deterministic seed.** A seeded PRNG (mulberry32) means everyone loads the same
  dataset — reproducible demos and screenshots.

## 8. Free-tier sizing

c0 = 0.5 vCPU burstable, 256 MB RAM, 1 GB disk, ≤200 connections. The seed makes
~1,800 customers and ~14 rings → on the order of ~8k nodes and ~15k relationships.
Comfortably within limits, and enough to make rings visually obvious.

## 9. Honest limitations / what I'd do next

Raising these yourself signals maturity:

- **Detection is structural, not behavioural.** Real fraud scoring would add
  velocity (many applications in a short window), device/geo mismatch, and ML.
  Ariadne shows the graph half of that story.
- **Weak-link handling is coarse.** Address/email/IP are context-only; a real
  system would weight them and model households to cut false positives.
- **Ring detection recomputes on demand** with a short cache. At millions of edges
  I'd precompute components (GDS WCC) on a schedule and store a `ringId`.
- **No auth / multi-tenancy** — it's a demo console, not a product.
- **Tests.** I'd add contract tests on the API and a couple of Cypher fixtures
  against a disposable instance.

## 10. Likely interview questions (with crisp answers)

**Q: Why a graph DB and not Postgres?**
A: The questions are variable-depth traversals. In SQL that's recursive CTEs over
several junction tables that slow down as data grows; in Cypher it's one line and
traversal cost is local to the neighbourhood. Right tool for connected data.

**Q: Show me a query a relational DB would struggle with.**
A: `ringSubgraph` — variable-length `*1..N` across four relationship types
returning the whole connected component; or `shortestPath` between two customers.

**Q: How do you prevent Cypher injection?**
A: Everything is parameterised — inputs go to the driver separately from the query
text. The only inlined value is the traversal depth, which is coerced to an
integer and clamped 1–6 because Cypher forbids a parameter in `*1..N` bounds.

**Q: How do you find the rings — is that GDS?**
A: No. A Cypher query returns the shared-identifier edges; I run a union-find in
Node to get connected components. The free tier has no GDS; this keeps it portable.
With GDS I'd use `gds.wcc` behind the same interface.

**Q: What happens if CognoDB is down?**
A: The server still boots and logs a warning; requests return a clean 503 with a
readable message; the UI polls `/api/health` and shows a banner plus per-panel
error states with retry. Nothing white-screens.

**Q: Why are identifiers separate nodes?**
A: So sharing becomes a path. Two customers using one device literally connect
through that one `Device` node. As a property it'd just be another column to scan
and join.

**Q: How does this scale?**
A: Driver connection pool (capped under the tier limit), indexes via uniqueness
constraints on every identifier key, and traversals whose cost is local. For huge
graphs I'd precompute components on a schedule rather than per request.

**Q: How is the data modelled for de-duplication?**
A: `MERGE` on unique keys plus uniqueness constraints — two customers referencing
the same device id resolve to the same node.

**Q: What would you add with more time?**
A: Behavioural signals + weighting of weak links, precomputed components, auth, and
an API/Cypher test suite. (See §9.)

## 11. File map (for "walk me through the code")

| Area | File |
|---|---|
| Env + validation | `backend/src/config.js` |
| Driver, sessions, error mapping | `backend/src/db/driver.js` |
| Node/Rel → graph JSON | `backend/src/db/serialize.js` |
| **All Cypher** | `backend/src/queries/cypher.js` |
| Ring detection (union-find) | `backend/src/rings.js` |
| API routes | `backend/src/routes/*.js` |
| Error handler | `backend/src/middleware/errorHandler.js` |
| Server + static hosting | `backend/src/index.js` |
| Seed generator | `backend/scripts/seed.js` |
| API client / hooks | `frontend/src/lib/*` |
| Graph component | `frontend/src/components/GraphView.jsx` |
| Pages | `frontend/src/pages/*.jsx` |
