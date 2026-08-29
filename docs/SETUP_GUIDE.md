# Ariadne — Setup Guide (fresh machine)

This guide takes a brand-new computer (Windows, macOS or Linux) from nothing to a
running copy of Ariadne connected to a live CognoDB graph database. No prior
setup is assumed. Total time: about 15 minutes, most of it waiting on downloads.

There are two independent halves:

- **Part A** — create the cloud database (CognoDB). Do this once.
- **Part B** — install the tools and run the app on this machine.

---

## Part A — Create the CognoDB database (once)

1. Open **https://console.cognodb.com/signup** and create an account. The free
   tier needs no credit card.
2. In the console, click **Create instance**, choose the free **c0** tier, pick a
   region close to you, and create it. It provisions in under a minute.
3. When it's ready, open the instance and find its **connection details**. You
   need three things:
   - **Connection URI** — looks like `bolt+s://abc123.databases.cognodb.cloud`
   - **Username** — `cognodb`
   - **Password** — shown **once**, right after the instance is created.
     Copy it immediately. If you lose it, reset it from the console.
4. Keep these three values handy for Part B, step 5.

> Keep the instance running until Wexa has finished reviewing, in case they want
> to try the app against live data.

---

## Part B — Install and run on this machine

### 1. Install Node.js (includes npm)

Ariadne needs **Node.js 18 or newer**. Check whether it's already installed —
open a terminal and run:

```bash
node --version
```

If you see `v18.x` or higher, skip to step 2. Otherwise install it:

- **Windows / macOS:** download the **LTS** installer from
  https://nodejs.org and run it (accept the defaults). On Windows, use the
  `.msi`. After installing, **close and reopen** your terminal.
- **Linux (Debian/Ubuntu):**
  ```bash
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt-get install -y nodejs
  ```

Confirm both tools are available:

```bash
node --version
npm --version
```

### 2. Install Git (only if you're cloning from GitHub)

Check with `git --version`. If missing, get it from https://git-scm.com/downloads.
(If you already have the project folder, you can skip Git entirely.)

### 3. Get the project onto this machine

Either clone it:

```bash
git clone <your-repo-url> ariadne
cd ariadne
```

…or copy the whole `ariadne` folder across (USB, zip, network share) and open a
terminal **inside** it. You should be able to see `package.json` and the
`backend/` and `frontend/` folders when you list the directory.

### 4. Install dependencies

From the project root (the folder with `package.json`):

```bash
npm run install:all
```

This installs the root, backend and frontend packages in one go. It may take a
few minutes the first time. A few `npm warn` lines are normal; a red `npm error`
is not — if you hit one, re-run the command (it's usually a dropped download).

### 5. Add your CognoDB connection details

Copy the example environment file to a real one:

- **macOS / Linux:**
  ```bash
  cp .env.example .env
  ```
- **Windows (PowerShell):**
  ```powershell
  Copy-Item .env.example .env
  ```

Open `.env` in any text editor and fill in the three values from Part A:

```ini
NEO4J_URI=bolt+s://abc123.databases.cognodb.cloud
NEO4J_USER=cognodb
NEO4J_PASSWORD=paste-your-password-here
NEO4J_DATABASE=neo4j
```

> `.env` holds your password and is deliberately **not** tracked by Git. Never
> commit it or paste it into a chat/screenshot.

### 6. Load the data

This creates the schema (constraints/indexes) and generates ~1,800 customers
plus planted fraud rings:

```bash
npm run seed
```

You should see it connect, write each entity type, and finish with a summary that
includes a few example ring-member ids to try (e.g. `C000001, C000002, …`).

If it says it can't reach the database, re-check the three values in `.env` and
that the instance is running in the CognoDB console.

### 7. Run the app

**Development mode** (recommended while exploring) — API on port 4000, UI with
hot-reload on port 5173:

```bash
npm run dev
```

Then open **http://localhost:5173** in your browser.

**Production mode** — build the UI once and serve everything from the API on a
single port:

```bash
npm run build
npm start
```

Then open **http://localhost:4000**.

### 8. Try it

- **Dashboard** — headline numbers and the highest-risk rings.
- **Investigate** — search a name or paste one of the ring-member ids the seed
  script printed, then explore its connection network. Increase the **Depth** to
  pull in more of the ring.
- **Rings** — every detected ring, scored worst-first. Click one to open it.
- **Connection finder** — pick two accounts and see the shortest chain of shared
  identifiers linking them.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `node` / `npm` not recognised | Node isn't installed or the terminal predates the install. Reinstall from nodejs.org, then open a **new** terminal. |
| Red banner "Database unavailable" in the app | The API can't reach CognoDB. Check `.env` values and that the instance is running. The app intentionally stays up so you can tell config from code problems. |
| `npm run seed` fails to connect | Same as above — verify `NEO4J_URI`, `NEO4J_USER`, `NEO4J_PASSWORD`. The URI must start with `bolt+s://`. |
| Port already in use | Something else is on 4000/5173. Change `PORT` in `.env`, or stop the other process. |
| `vite` is not recognised | Dependencies didn't finish installing. Re-run `npm run install:all` from the project root. |

## Capturing screenshots for the README

Once the app is running with data, take four screenshots and save them into
`docs/` with these exact names so the README picks them up:

- `docs/screenshot-dashboard.png`
- `docs/screenshot-investigate.png`
- `docs/screenshot-rings.png`
- `docs/screenshot-path.png`
