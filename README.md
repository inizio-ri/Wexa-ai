<div align="center">

# Ariadne

**Fraud ring detection on a graph.**

Ariadne follows the shared identifiers — devices, cards, bank accounts, phones —
that fraud rings can't help but reuse, and surfaces the rings that are invisible
one account at a time.

Built on [CognoDB](https://console.cognodb.com) (openCypher over Bolt) · Node.js · React

<!-- Replace with your deployed URL once hosted -->
**Live demo:** _add your hosted link here_ · **Screen recording:** _add your video link here_

</div>

---

## Contents

- [The problem](#the-problem)
- [Why a graph database?](#why-a-graph-database)
- [Data model](#data-model)
- [The main queries](#the-main-queries)
- [How rings are scored](#how-rings-are-scored)
- [Architecture](#architecture)
- [Set up CognoDB](#set-up-cognodb)
- [Run it locally](#run-it-locally)
- [Deploy a hosted demo](#deploy-a-hosted-demo)
- [Screenshots](#screenshots)

---

## The problem

Digital lenders onboard thousands of customers who never walk into a branch. Most
are genuine. A small number are **fraud rings**: one operator spins up dozens of
synthetic identities, takes out loans against each, and disappears when the money
lands.

The catch is that each synthetic identity is *designed* to look normal in
isolation — a plausible name, a clean email, its own loan application. The fraud
only becomes visible in the **connections between accounts**: the same phone used
to sign up twenty "different" people, the same device fingerprint, the same mule
bank account every loan is paid out to, the same flat listed as home.

Ariadne is an investigator's console for exactly that. You look up an account,
follow its links outward, and the ring it belongs to draws itself.

## Why a graph database?

The interesting questions here are all about **relationships of unknown depth**,
which is precisely where a relational schema struggles and a graph shines.

In a relational model, each identifier lives in its own table
(`devices`, `cards`, `bank_accounts`, `phones`, `addresses`) joined to `customers`
through junction tables. Answering *"who is connected to this account, and how?"*
means:

- A **UNION of self-joins**, one branch per identifier type, just to find
  accounts one hop away.
- To go two hops (accounts that share an identifier with accounts that share an
  identifier with you), you join all of that against itself again.
- To find the **whole ring** — a connected component of arbitrary size — you need
  a **recursive CTE** that fans out across five different junction tables at once
  and dedupes as it goes. It's slow, it's hundreds of lines, and the query has to
  know in advance which identifier types to chase.

The same questions in Cypher are one line each, because "follow a relationship"
is the database's native operation rather than a join it reconstructs every time:

```cypher
// The whole ring around an account — any depth, any mix of identifiers.
MATCH path = (seed:Customer {id: $id})-[:USED_DEVICE|PAID_WITH|PAYOUT_TO|HAS_PHONE*1..6]-(:Customer)
RETURN path
```

Concretely, a graph earns its place here on three fronts:

| Question | Relational | Graph |
|---|---|---|
| "Who shares an identifier with this account?" | UNION of self-joins over 4 tables | 1 two-hop `MATCH` |
| "Show the entire ring this account belongs to." | Recursive CTE across 5 junction tables | 1 variable-length `MATCH` |
| "How are these two accounts connected?" | Effectively impractical | `shortestPath(...)` |

Graph traversal cost depends on how connected your neighbourhood is, **not** on
the total size of the table — so pulling one ring stays fast even as the customer
base grows.

## Data model

A deliberately small, focused model. A `Customer` is connected to the identifiers
they use; **identifier nodes are shared** — if two customers use the same device,
there is exactly one `Device` node with an edge from each. That shared node *is*
the fraud signal.

```mermaid
graph LR
  C(("Customer"))
  C -- USED_DEVICE --> D["Device"]
  C -- PAID_WITH --> K["Card"]
  C -- PAYOUT_TO --> B["BankAccount"]
  C -- HAS_PHONE --> P["Phone"]
  C -- HAS_EMAIL --> E["Email"]
  C -- LIVES_AT --> A["Address"]
  C -- LOGGED_IN_FROM --> I["Ip"]
  C -- APPLIED_FOR --> L["Loan"]
```

**Nodes**

| Label | Key | Properties |
|---|---|---|
| `Customer` | `id` | `name`, `status` (`active` / `flagged` / `blocked`), `country`, `signupDate` |
| `Device` | `id` | `kind`, `os` |
| `Card` | `id` | `last4`, `brand` |
| `BankAccount` | `id` | `number` |
| `Phone` | `number` | — |
| `Email` | `address` | — |
| `Address` | `id` | `line`, `city`, `country` |
| `Ip` | `address` | — |
| `Loan` | `id` | `amount`, `status`, `appliedAt` |

**Relationships** — all from `Customer`: `USED_DEVICE`, `PAID_WITH`, `PAYOUT_TO`,
`HAS_PHONE`, `HAS_EMAIL`, `LIVES_AT`, `LOGGED_IN_FROM`, `APPLIED_FOR`.

**Strong vs weak identifiers.** Ariadne treats `Device`, `Card`, `BankAccount` and
`Phone` as **strong** — things a stranger shouldn't share with you — and uses them
to define rings. `Email`, `Address` and `Ip` are **weak** (households, offices and
shared Wi-Fi make sharing legitimate); they're shown for context and used by the
connection finder, but never define a ring on their own. Uniqueness constraints on
every identifier key keep the nodes de-duplicated, which is what lets two customers
"meet" at the same node.

## The main queries

Every query is parameterised (`$id`, `$q`, …) and lives in
[`backend/src/queries/cypher.js`](backend/src/queries/cypher.js). Highlights:

**1 · Two-hop traversal — direct links.** The core "who is this connected to?"
question. `Customer → identifier → Customer` is two relationship hops.

```cypher
MATCH (seed:Customer {id: $id})-[r1:USED_DEVICE|PAID_WITH|PAYOUT_TO|HAS_PHONE]->(x)
      <-[r2:USED_DEVICE|PAID_WITH|PAYOUT_TO|HAS_PHONE]-(other:Customer)
WHERE other.id <> seed.id
RETURN other.id, other.name, other.status,
       labels(x)[0] AS sharedType,
       coalesce(x.number, x.last4, x.id) AS sharedValue
ORDER BY other.status DESC
```

**2 · Variable-length traversal — the whole ring** *(the query SQL hates)*. Walk
outward through shared strong identifiers up to N hops and return the connected
subgraph to draw. The depth is a small, validated integer (Cypher doesn't allow a
parameter inside `*1..N`).

```cypher
MATCH path = (seed:Customer {id: $id})-[:USED_DEVICE|PAID_WITH|PAYOUT_TO|HAS_PHONE*1..4]-(:Customer)
WITH collect(path) AS paths
CALL { WITH paths UNWIND paths AS p UNWIND nodes(p) AS n RETURN collect(DISTINCT n) AS nodes }
CALL { WITH paths UNWIND paths AS p UNWIND relationships(p) AS r RETURN collect(DISTINCT r) AS relationships }
RETURN nodes, relationships
```

**3 · Shortest path — "how are these two related?"**

```cypher
MATCH (a:Customer {id: $from}), (b:Customer {id: $to})
MATCH path = shortestPath((a)-[:USED_DEVICE|PAID_WITH|PAYOUT_TO|HAS_PHONE|HAS_EMAIL|LIVES_AT|LOGGED_IN_FROM*..10]-(b))
RETURN nodes(path), relationships(path), length(path) AS hops
```

**4 · Identifier hubs — smurfing signal.** One identifier used by many accounts.

```cypher
MATCH (x)<-[r:USED_DEVICE|PAID_WITH|PAYOUT_TO|HAS_PHONE]-(c:Customer)
WITH x, type(r) AS via, count(DISTINCT c) AS accounts
WHERE accounts >= $minAccounts
RETURN labels(x)[0] AS type, via, coalesce(x.number, x.last4, x.id) AS value, accounts
ORDER BY accounts DESC
```

**5 · Ring enumeration.** `STRONG_LINKS` returns every pair of customers that share
a strong identifier; the API recovers the rings from those pairs with a tiny
**union-find** ([`backend/src/rings.js`](backend/src/rings.js)). Doing the *linking*
in the graph and the trivial clustering in code keeps the app independent of the
GDS plugin, which the free tier doesn't include.

## How rings are scored

Each detected ring gets a 0–100 risk score so investigators see the worst first:

```
score = 5 × (accounts)
      + 9 × (distinct shared identifiers)
      + 25 × (fraction already flagged/blocked)
      + (total loan exposure) / 4000      → clamped to 100
```

Buckets: **critical** ≥ 70 · **high** ≥ 45 · **elevated** ≥ 25 · **watch** below.
The weights are intentionally simple and live in one place; the point is to
demonstrate ranking, not to ship a production risk model.

## Architecture

```
ariadne/
├── backend/                 Express API + CognoDB access
│   ├── src/
│   │   ├── config.js          env loading + validation (fails loud if unset)
│   │   ├── db/
│   │   │   ├── driver.js       neo4j-driver singleton, read/write helpers, error mapping
│   │   │   └── serialize.js    driver Nodes/Rels → { nodes, edges } for the UI
│   │   ├── queries/cypher.js   ALL Cypher, parameterised, in one documented file
│   │   ├── rings.js            union-find ring detection + scoring
│   │   ├── routes/             health, stats, customers, rings, path
│   │   ├── middleware/         async wrapper + central error handler
│   │   └── index.js            app wiring; serves the built frontend in prod
│   └── scripts/seed.js         deterministic dataset generator + loader
├── frontend/                React (Vite) single-page app
│   └── src/
│       ├── lib/                api client, formatters, useAsync hook
│       ├── components/         GraphView (Cytoscape), shared UI states
│       └── pages/              Dashboard, Investigate, Rings, Connection finder
├── .env.example             copy to .env — never commit the real one
└── package.json             root scripts: install:all, seed, dev, build, start
```

**Layering:** routes never touch the driver directly — they call the `read`/`write`
helpers, which own sessions and the configured database. Nothing reads
`process.env` except `config.js`. **Error handling:** a single Express error
handler maps driver failures (`ServiceUnavailable`, auth, routing) to a clean
`503 { error, message }`; the frontend renders one consistent "Database
unavailable" state and a live health banner that polls `/api/health`.

## Set up CognoDB

1. Sign up at **https://console.cognodb.com/signup** (free tier, no card).
2. Create a free **c0** instance and pick a region — it provisions in under a
   minute.
3. Copy the connection details: the URI (`bolt+s://<id>.databases.cognodb.cloud`),
   the username (`cognodb`) and the **password shown once** — save it now.
4. Put them in your `.env` (next section). The seed script creates all schema
   (constraints/indexes) for you.

## Run it locally

**Prerequisites:** Node.js 18+ and npm (bundled with Node). Check with
`node --version`.

```bash
# 1. from the project root, install everything (root + backend + frontend)
npm run install:all

# 2. configure your connection
cp .env.example .env          # Windows PowerShell: copy .env.example .env
#   then edit .env and paste your CognoDB URI + password

# 3. load the dataset (creates constraints, generates ~1,800 customers + rings)
npm run seed

# 4a. development — API on :4000, hot-reloading UI on :5173
npm run dev
#     open http://localhost:5173

# 4b. or production mode — build the UI and serve everything from the API
npm run build
npm start
#     open http://localhost:4000
```

If the database is unreachable the server still starts and the UI shows a clear
banner instead of failing silently — so you can tell a config problem from a code
problem immediately.

> A step-by-step guide for a **fresh machine** (including installing Node) is in
> [`docs/SETUP_GUIDE.md`](docs/SETUP_GUIDE.md), also provided as a Word/PDF file.

## Deploy a hosted demo

The backend serves the built frontend, so the whole app is a **single web
service**. A [`render.yaml`](render.yaml) blueprint is included — on
[Render](https://render.com), choose **New → Blueprint**, pick this repo, and
paste your CognoDB URI + password when prompted. Or configure a web service
manually:

- **Build command:** `npm run install:all && npm run build`
- **Start command:** `npm start`
- **Environment variables:** `NEO4J_URI`, `NEO4J_USER`, `NEO4J_PASSWORD`,
  `NEO4J_DATABASE` (Render provides `PORT` automatically).

Run `npm run seed` once against your instance (locally, pointing at the same
`.env`) to load data. Set `CORS_ORIGIN` to your deployed URL if you split the
frontend and backend across two services instead.

### More docs

- [`docs/SETUP_GUIDE.md`](docs/SETUP_GUIDE.md) — fresh-machine setup, step by step (also as a Word file).
- [`docs/WALKTHROUGH.md`](docs/WALKTHROUGH.md) — architecture, design rationale, and how every query works.
- [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md) — a ~2.5-minute script for the screen recording.
- [`docs/preview.html`](docs/preview.html) — zero-install visual preview of the UI.

## Screenshots

Want to see the design without installing anything? Open
[`docs/preview.html`](docs/preview.html) in any browser — it's a self-contained
static preview that loads the app's real stylesheet and shows all four views with
sample data.

For live screenshots, run the app (below), then capture the four views and save
them into `docs/` as `screenshot-dashboard.png`, `screenshot-investigate.png`,
`screenshot-rings.png` and `screenshot-path.png`. They'll render here:

<!--
| Dashboard | Investigate |
|---|---|
| ![Dashboard](docs/screenshot-dashboard.png) | ![Investigate](docs/screenshot-investigate.png) |
| Rings | Connection finder |
| ![Rings](docs/screenshot-rings.png) | ![Connection finder](docs/screenshot-path.png) |
-->


---

<div align="center">
<sub>Built for the Wexa AI CognoDB take-home. The name is Ariadne — the thread
that guides you out of the labyrinth.</sub>
</div>
