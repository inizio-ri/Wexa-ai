# Ariadne — screen-recording script (~2.5 minutes)

A short, confident walkthrough. Record at 1280×800 or larger, dark mode. Keep the
mouse deliberate. You don't have to say these words exactly — they're a spine.

**Tools:** Windows `Win + Alt + R` (Xbox Game Bar) or [OBS Studio](https://obsproject.com)
(free). Trim the ends afterwards if you like. Aim for under 3 minutes.

Before you hit record: run `npm run dev`, open `http://localhost:5173`, and have
one ring-member id ready (the seed script prints a few, e.g. `C000001`).

---

### 0:00 — Hook (Dashboard)
> "This is Ariadne, a fraud-ring detection tool for a digital lender, backed by a
> graph database on CognoDB. The idea: individual fraud accounts look normal —
> the fraud only shows up in how accounts are *connected*."

Point at the tiles: total customers, flagged/blocked, **shared identifiers**, and
**exposure at risk**.

> "These headline numbers aren't about any single row — 'exposure at risk' is the
> money sitting on accounts that share a strong identifier with someone else."

### 0:25 — The rings (Dashboard → Rings)
Click **Rings** in the sidebar.
> "Every ring here is a connected component of accounts that reuse a device, card,
> bank account or phone. They're scored worst-first — size, how many identifiers
> they reuse, how much they've borrowed, and how many are already flagged."

Hover the **Signals** column.
> "You can see *how* each ring is linked — nine accounts all paying out to one
> mule bank account, six sharing a device, and so on."

### 0:55 — Investigate a ring member (Rings → Investigate)
Click the top ring's row (it opens the investigator on a member).
> "Click any ring and we jump into the account. Here's the profile — name, email,
> phone, loans — and on the left, the accounts it's directly linked to and exactly
> what they share."

Point at the graph on the right.
> "This graph is the whole ring, pulled with a single variable-length Cypher query.
> The teal-ringed node is who we started from; amber is flagged, red is blocked,
> blue is still active — accounts we *haven't* caught yet. Those are the valuable
> ones."

Click a node in the graph.
> "Clicking a node highlights its neighbourhood and shows its details — and I can
> pivot the investigation to any account in the ring."

Change **Depth** from 4 to 6.
> "I can widen the traversal to pull in more of the network."

### 1:45 — Connection finder (Investigate → Connection finder)
Click **Connection finder**, pick two accounts, press **Find connection**.
> "And this answers 'how are these two accounts related?' — the shortest chain of
> shared identifiers between them. In SQL that's an unbounded number of self-joins;
> in a graph it's one `shortestPath` call."

### 2:10 — Close (say over the graph or the README)
> "Under the hood: an Express API using the official Neo4j driver over Bolt to
> CognoDB, every query parameterised, ring detection with a union-find over the
> shared-identifier edges, and a React front end with a Cytoscape graph. If the
> database goes down, the app stays up and tells you. That's Ariadne."

---

### Optional 20-second bonus: graceful failure
Stop the database (or temporarily break `NEO4J_URI`), reload the app.
> "And if CognoDB is unreachable, we don't white-screen — the health check flips,
> a banner explains exactly what's wrong, and every panel shows a clean error
> state with a retry."
