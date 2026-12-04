# FibreFlow — Biomass Management & Industrial Operations (Admin Web App)

FibreFlow is an administrator web application for a biomass-to-product business. It follows the whole chain
**Farmer → Farm & land → Procurement order → Collection → Inventory lot → Production batch → Finished product lot →
Sales order → Revenue**, with farmer payables, production cost, product economics, maintenance, exceptions,
approvals and a full audit trail.

> **This is a demonstration build.** All data is seeded demo data. The land registry, sensors, telephony and every
> "AI agent" are **simulated** and are labelled that way throughout the UI. No real government, IoT, telephony or
> language-model service is called. See [Simulated vs real](#simulated-vs-real).

Only the administrator website is included — there is no farmer mobile app.

## Quick start

```bash
npm install
npm run dev          # http://localhost:3000 — the database is created and seeded on first request
```

Requirements: Node 20+. SQLite is embedded (`better-sqlite3`); nothing else to install.

| Command | What it does |
| --- | --- |
| `npm run dev` / `npm run build` / `npm start` | Develop, build, serve |
| `npm test` | 35 Vitest tests covering 16 workflows on an in-memory database |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run db:reset` | Delete `data/fibreflow.db` and re-seed (stop the dev server first, then restart it) |

Admins can also reset demo data from **Admin → Demo data** (confirmation required, audited).

### Environment variables (all optional)

| Variable | Default | Purpose |
| --- | --- | --- |
| `SESSION_SECRET` | built-in demo secret | HMAC key for the signed session cookie. **Set this to a long random value for anything other than local demos.** |
| `DATABASE_FILE` | `data/fibreflow.db` | SQLite file location (`:memory:` is used by the tests) |

## Demo logins

Password for every demo user: `fibreflow-demo` (the login page also offers one-click role buttons).

| Role | Email |
| --- | --- |
| Super Administrator | `admin@fibreflow.demo` |
| Operations Manager | `operations@fibreflow.demo` |
| Procurement Manager | `procurement@fibreflow.demo` |
| Field Operations Manager | `field@fibreflow.demo` |
| Production Manager | `production@fibreflow.demo` |
| Finance Manager | `finance@fibreflow.demo` |
| Viewer (read-only) | `viewer@fibreflow.demo` |

Permissions are enforced on the server (pages, server actions and agent answers), and the UI hides what a role cannot do.
Passwords are hashed with scrypt; no secrets are exposed to client code.

## Modules

Command Center · Farmers · Land Intelligence · AI Calls · Orders & Procurement · Contracts & Pricing · Operators & Vehicles ·
Dispatch & Scheduling · Collections · Inventory · Quality & Weighment · Production & Machines (with batches) · Machine Operator Shifts ·
Maintenance & Spares · Products · Product Economics · Buyers & Sales · Finance · Exception Center · Notifications & Approvals ·
Analytics (CSV export) · Admin & Audit · **AI Agent Center**.

Highlights:

* **Traceability** — every batch lists its input lots; farmer attribution to finished product and revenue uses a proportional
  allocation that is always labelled **ESTIMATE**.
* **One calculation library** (`src/lib/calc`) — farmer payable, batch/production cost, cost per unit, depreciation allocation,
  gross profit and margin, price suggestion, and incomplete-cost flags. Confirmed, invoiced and realised revenue are shown separately.
* **Approvals** — price changes, contract rates, procurement orders from agents, dispatch plans, farmer account activation,
  maintenance drafts, financial adjustments and agent-drafted exceptions all wait for an administrator.
* **Exceptions** — workflow from open to closed; serious items need administrator confirmation to close.
* **Audit** — every mutation records actor, entity, before/after and time.

## AI agents (SIMULATED AI)

`/agents` lists twelve agents with status, tasks, activity and an approval queue; `/agents/ask` is **Ask FibreFlow — Chief Operations Agent**.
Agents are deterministic and rule-based over the real demo database — **no language model is called**. They act through the same
domain services as people, are attributed in the audit log as `<Agent> (simulated)`, and can only *propose*: anything consequential is
queued in **Notifications & Approvals → AI agents**, where an administrator approves, rejects (note required) or requests changes.

| Demo | Where | What happens |
| --- | --- | --- |
| Voice registration call | `/agents/voice` | Scripted call (Pudhupalayam 124/2A): duplicate check, MOCK registry match, pending farmer + parcel + call record, approval to activate. Run twice to see duplicate detection. |
| Land agent Q&A | `/agents/land` | Survey lookups, farmer land, discrepancies, verification status |
| Procurement agent | `/agents/procurement` | Ranks farmers by supply and distance, proposes allocations at contract/official rates → approval creates the order |
| Dispatch agent | `/agents/dispatch` | Matches accepted allocations to operators and vehicles without clashes → approval creates assignments |
| Product economics Q&A | `/agents/economics` | Margin and cost-per-unit answers from the shared calculations |
| Maintenance rule agent | `/agents/maintenance` | Service intervals and simulated sensor limits → draft tasks + approvals |
| Exception monitoring agent | `/agents/exceptions` | Eight rule checks → draft exceptions + approvals |
| Ask FibreFlow | `/agents/ask` | Permission-aware answers with sources and follow-ups |

## Simulated vs real

| Area | Status |
| --- | --- |
| Land registry search and records | **MOCK** registry table — no government integration |
| Machine sensors / readings | **SIMULATED** — "simulate breach" button generates readings |
| Telephony / voice calls | **SIMULATED** scripted transcript |
| AI agents and chat | **SIMULATED AI**, rule-based, no LLM |
| Map base tiles | Loaded from OpenStreetMap when online; a list fallback shows when they cannot load |
| Payments, SMS, e-invoicing | Not connected; records only |

Integration points are the domain services in `src/server/services` (swap the registry search, add a telephony webhook that calls
`runVoiceCall`, ingest real readings through `recordReading`, or replace an agent's rule logic with a model that still returns the same
proposal and goes through `requestApproval`). The SQLite schema uses Drizzle, so moving to Postgres means swapping the dialect and driver
(see `docs/ARCHITECTURE.md`).

## Design

Premium industrial SaaS look: dark forest sidebar (collapsible), emerald accents, command palette (⌘K), notification and approval
badges in the top bar, consistent status colours always paired with text, a six-colour validated chart palette, subtle motion
(`prefers-reduced-motion` respected), and responsive layouts. A static review board of early screens is in `docs/review/`.

Design research drew on shadcn/ui and Radix patterns (accessible primitives, composable cards, dialogs and drawers), Tremor/Recharts-style
KPI and chart conventions, and operations-dashboard references for dense tables with filter rows — adapted rather than copied.

## Tests

`npm test` runs 35 tests across 16 workflows on a fresh seeded in-memory database: farmer duplicate detection, land registry matching,
voice call, procurement, contracts and approvals, dispatch clash prevention, inventory adjustments, batches with many input lots, sales and
payments, ledger and calculations, maintenance agent, exception agent, Ask FibreFlow permissions, RBAC, audit trail and data integrity.
