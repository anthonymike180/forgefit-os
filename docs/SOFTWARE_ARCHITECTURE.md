# ForgeFit OS — Software Architecture

| Field | Value |
|---|---|
| Document | `docs/SOFTWARE_ARCHITECTURE.md` |
| Version | 0.1 — Draft for review |
| Date | 16 December 2026 |
| Companion docs | `PRD.md`, `DATABASE_DESIGN.md`, `ROLE_PERMISSION_MATRIX.md`, `BUSINESS_WORKFLOWS.md`, `DEVELOPMENT_ROADMAP.md`, `TECHNICAL_RISKS.md` |
| Run model (v1 demo) | **Local-first:** standard Next.js dev server + local SQLite file. No Cloudflare account, no git remote. Cloudflare Workers via OpenNext is an optional, later phase (Phase 11 in the roadmap). |

---

## 1. Architecture principles

1. **Modular monolith.** One Next.js application, domain modules inside it. No microservices, no event bus — the workflows (payment→membership, booking→waitlist) need local atomicity, which a monolith gives for free.
2. **Thin presentation, enforced services.** Pages/Server Actions/routes parse and validate input, call a service, and render. All business rules, permission checks, transaction boundaries, and audit writes live in services. UI hiding is never authorisation.
3. **Portable SQLite core.** The schema and business SQL target portable SQLite (see `DATABASE_DESIGN.md` §8). Local SQLite now; Cloudflare D1 later via a driver swap behind the repository layer. Business code must not import `better-sqlite3`, `@libsql/client`, `cloudflare:workers`, or D1 APIs directly.
4. **Ledgers over mutable counters** for anything money/credit/stock-like (membership events, PT credits, inventory movements, audit log). Current state is derived/reconciled from append-only facts.
5. **Transparent automation.** Retention/notification logic is plain configurable rules with stored explanations — deterministic, testable, and honest. No external AI service exists in this architecture.
6. **Boring, free, local tooling.** npm (present on this machine: npm 11.16), TypeScript, Drizzle Kit migrations, Vitest, Playwright. Nothing phones home.

## 2. Verified stack direction

Environment verified 16 Dec 2026 on the build machine: Node `v24.18.0`, npm `11.16.0`, git available (repo not yet initialised), VS Code present, **no** pnpm/yarn/bun/wrangler installed globally (irrelevant locally; wrangler becomes a devDependency only in Phase 11).

| Layer | Choice (v1 demo) | Notes / gate |
|---|---|---|
| Framework | Next.js (latest stable at Phase 0 pin time; npm showed `16.5.2` on 16 Dec 2026) + TypeScript, App Router | **Pin exact versions in `package.json`/lockfile at Phase 0; re-verify OpenNext compatibility then.** |
| UI | Tailwind CSS + shadcn/ui | No `components.json` exists yet → run/propose `npx shadcn init` before hand-writing components (project rule). Demo UI must be responsive (PRD NFR-02). |
| Auth | Better Auth (`1.7.30` seen on npm 16 Dec 2026) with Drizzle/SQLite adapter | Factory pattern: construct auth with the injected DB + secret from env, per environment — never a module-global Cloudflare context. |
| ORM / DB (local) | Drizzle ORM (`0.45.4` seen) + **local SQLite file** | Phase 0 spike chooses the local driver (`better-sqlite3`-style sync driver vs `@libsql/client` file) behind the repository interface using explicit criteria (§9). Schema dialect stays portable to D1. |
| Validation | Zod schemas at every service/route boundary | Client-side validation is UX only; server re-validates everything. |
| Tests | Vitest (services/workflows), Playwright-core (browser walkthroughs) | Open-source, no accounts. |
| Files (local) | Local `storage/` directory (gitignored) via a storage interface | Private by default; served only through authorised routes. R2 adapter replaces it in Phase 11 without service-layer changes. |
| Deployment (later) | Cloudflare Workers via `@opennextjs/cloudflare` (1.x; `1.21.1` seen 16 Dec 2026), `wrangler.jsonc`, D1, R2 | **Deferred.** `@cloudflare/next-on-pages` is deprecated; `vinext` is beta. Full verification: `TECHNICAL_RISKS.md` §2. |

Version numbers above are *observations for pinning*, not commitments — Phase 0 records the exact resolved versions and lockfile.

## 3. System context

```mermaid
flowchart LR
  subgraph LocalMachine["Developer machine (v1 demo)"]
    BR[Browser: staff / member / trainer]
    NX[Next.js App Router<br/>pages · Server Actions · route handlers]
    SVC[Domain services<br/>rules · permissions · audit]
    REPO[Repositories<br/>Drizzle queries, org/branch scoped]
    SQLITE[(Local SQLite file<br/>gitignored)]
    FILES[(storage/ folder<br/>gitignored)]
    BR --> NX --> SVC --> REPO --> SQLITE
    SVC --> FILES
  end
  subgraph Later["Optional Phase 11 — only after demo acceptance"]
    GH[GitHub remote]
    CF[Cloudflare Workers + OpenNext<br/>D1 · R2]
    NX -. deploy .-> CF
  end
```

There are no other integrations in v1: no payment gateway, no email/SMS provider, no AI service, no analytics SaaS.

## 4. Layering and request lifecycle

```text
Route layer (app/**)
  page.tsx / route.ts / Server Actions
  → authenticate session (Better Auth)
  → parse + Zod-validate input
  → call ONE service function with a typed command
Service layer (modules/*.service.ts)
  → authorise (permission + org/branch/self/assigned scope)
  → open transaction/batch boundary
  → invoke repositories; enforce invariants & workflow steps
  → write audit/event/ledger rows inside the same boundary
  → commit; return typed result or structured error
Repository layer (modules/*.repository.ts)
  → Drizzle queries only; every query carries organisation_id
    (+ branch_id / member_id / trainer assignment scope as applicable)
Data layer (db/)
  → schema, migrations, seed; driver binding created in lib/db.ts
    from environment (local SQLite now; D1 adapter in Phase 11)
```

Rules:

- A page component must never import the DB or a repository.
- A service must never import a concrete DB driver or `process.env` directly except via injected config.
- Cross-module writes (e.g. payment verification → membership extension → audit) happen in one service-level boundary. Side-effects that cannot be in the same DB transaction (none exist locally in v1) must be modelled as explicit ledger/task rows, not fire-and-forget.
- Errors are typed (`VALIDATION`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `INVALID_STATE`) and mapped to HTTP/UI responses at the route layer.

## 5. Proposed application structure

```text
ForgeFit OS/
  docs/                      The 7 discovery documents (this set)
  public/                    Static assets (incl. _headers only if Phase 11)
  src/
    app/
      (public)/              Landing/sign-in shells as needed for demo
      (auth)/                Sign-in; member activation
      (staff)/               Dashboard, leads, members, payments, check-in,
                             classes, trainers, equipment, retail, reports, admin
      (member)/              Portal: overview, membership, payments/receipts,
                             bookings, PT, assessments, QR display
      api/                   Route handlers only where Server Actions don't fit
                             (e.g. file download, QR scan endpoint)
    modules/
      identity/              Users, roles, branch assignments (services + repos)
      leads/
      members/
      memberships/           Plans, lifecycle events, freeze/extend
      payments/              Recording, verification, receipts, reversals
      attendance/            QR credentials, check-in decisions
      classes/               Class types, sessions, bookings, waitlist
      trainers/              Trainer profiles, PT packages/credits/sessions
      assessments/
      retention/             Rule evaluation, flags, staff tasks
      operations/            Equipment tickets, retail products/movements
      reports/               Aggregations + CSV export (audited)
      audit/                 Append-only audit writer + viewer
      notifications/         In-app notifications/tasks (no external senders)
    db/
      schema/                One file per module group (Drizzle SQLite dialect)
      migrations/            Generated SQL, committed locally
      seed.ts                Fictional demo data (§10), idempotent-ish re-run policy
    lib/
      auth.ts                Better Auth factory (env-injected DB + secret)
      db.ts                  Driver binding from env (portable boundary)
      rbac.ts                requirePermission / scope resolvers
      audit.ts               Audit write helper (used inside service transactions)
      dates.ts money.ts      UTC/calendar-date handling; minor-unit formatting
      storage.ts             File storage interface (+ local implementation)
      errors.ts pagination.ts
    components/
      ui/                    shadcn/ui primitives (after `shadcn init`)
      layout/ forms/         App components; no data access, props-only
  tests/
    unit/                    Service/workflow tests (Vitest)
    e2e/                     Browser walkthroughs (Playwright)
  .env.example               Documented placeholders — never real secrets
  package.json wrangler.jsonc (Phase 11 only)
```

## 6. Module catalogue (responsibility boundaries)

| Module | Owns | Must not do |
|---|---|---|
| identity | Users, profiles, roles, branch assignments, deactivation | Membership/payment rules |
| leads | Pipeline, follow-ups, conversion request | Directly create payments |
| members | Member profiles, search, member codes | Auth/session internals |
| memberships | Plans, membership records, lifecycle ledger, freeze/extend/suspend | Verify money (payments owns verification; memberships reacts) |
| payments | Payment records, verification state machine, receipts, reversals | Extend memberships directly (calls memberships service within one boundary) |
| attendance | QR credential issuance/validation, check-in decisions | Membership state changes |
| classes | Sessions, bookings, waitlist promotion | PT credit spends |
| trainers | Trainer profiles, PT packages/ledger/sessions, client assignment | Access unassigned members (enforced with members/assessments) |
| assessments | Assessment records, progress views, photo metadata | Medical diagnosis |
| retention | Periodic/on-demand rule evaluation, flags, tasks | External message sending |
| operations | Equipment, tickets, retail stock ledger | Payment verification |
| reports | Read-only aggregations, export jobs | Any writes to operational tables |
| audit | Append-only writer + authorised viewer | Updates/deletes (no API surface for either) |

Cross-module orchestration lives in the *initiating* module's service (e.g. payments orchestrates verify → memberships.extend → receipts), which calls other modules' services — repositories are never called cross-module.

## 7. Authentication & authorisation (summary — normative matrix in `ROLE_PERMISSION_MATRIX.md`)

- Better Auth handles credentials, hashing, sessions, and its own `user/session/account/verification` tables (see database doc). ForgeFit adds profile/role rows linked by `userId`.
- Authorisation helpers, called at the top of every service:
  - `requireUser()` — authenticated principal + active account.
  - `requirePermission(resource, action)` — role grant check.
  - Scope resolvers — `requireBranchAccess(branchId)`, `requireSelf(memberId)`, `requireAssignedClient(trainerId, memberId)` — applied in repositories as query constraints, not post-filtering in memory.
- Sessions are validated server-side per request; deactivation blocks the next request (FR-IAM-04).
- Demo accounts are seeded fictional users; real secrets come from a local `.env` (gitignored). The seed script prints demo credentials to the console for the walkthrough.

## 8. Key runtime concerns

### 8.1 QR credentials

- Token payload (member id, org id, expiry, nonce) is signed with a server secret (HMAC) and short-lived (minutes). The QR encodes the token URL/payload only — never member PII.
- A scan endpoint/service re-validates signature+expiry, applies the check-in workflow (WF-06), and returns an explicit allow/deny + reason. Staff “manual check-in by search” is a separate audited path for dead phones, gated by permission.
- Screenshot sharing inside the expiry window is mitigated by short expiry + duplicate-window idempotency + staff visibility of photo-less denials; residual risk is logged in `TECHNICAL_RISKS.md` (R-SEC-02). Offline scanning is out of scope (A7).

### 8.2 Money

- All amounts are integer minor units + `currency_code`; formatting/division happens only in presentation/report exports. Floating point never touches money. **Confirmed currency (owner, 16 Dec 2026): Nigerian Naira (`NGN`, ₦), stored as integer kobo minor units.** Organisation base currency seeds as `NGN`; every monetary row still carries its own `currency_code`.
- Receipt numbers: per-org sequential allocation inside the verification transaction (counter table or `MAX+1` under the write boundary — final mechanism chosen in Phase 3 against the local driver, must remain correct under D1 batch semantics in Phase 11).

### 8.3 Dates/time

- Timestamps: UTC ISO-8601 text. Calendar dates (`starts_on`, `ends_on`, `session_date`): `YYYY-MM-DD` in the organisation's configured timezone. Freeze arithmetic operates on calendar dates (WF-05).
- “Today” for attendance/bookings always derives from the org timezone setting, injected as a clock into services (testable).

### 8.4 Retention evaluation (local phase)

- Locally there is no Workers Cron. Evaluation runs (a) on demand from the staff UI, and (b) opportunistically at sign-in/dashboard load *only if* implemented as an idempotent, permission-safe service call — never as a page-load side-effect that writes inconsistently. A local scheduled script (`npm run retention:evaluate`) is the Phase 7 demo mechanism; the same service is bound to a Cron Trigger in Phase 11.
- Evaluation is idempotent per (member, rule, evaluation window): re-running must not duplicate open flags/tasks (unique partial index + upsert semantics; WF-10).

### 8.5 File storage

- Interface: `put(key, bytes, contentType)`, `getSignedUrl/authorisedRead(key, principal)`, `delete(key)`. Local implementation writes under `storage/` (gitignored) and serves bytes only via an authorised route handler after scope checks. Assessment photos are the only v1 file type. Phase 11 swaps the implementation for a private R2 bucket; services unchanged.

### 8.6 Reporting

- Reports are repository-level aggregate queries over operational tables, parameterised by org/branch/date-range, paginated where row-based. Definitions (especially “revenue = verified payments by `verified_at`”) are normative in WF-13 — the reports module implements, never redefines.
- CSV export is a service action: permission + audit + scope, synchronously generated for demo scale (streamed if row counts grow).

## 9. Phase 0 spike decisions (time-boxed, recorded in lockfile/notes)

1. **Local SQLite driver:** candidate A sync driver (e.g. `better-sqlite3`) vs candidate B file client (`@libsql/client`). Criteria: works with `next dev` on Windows/Node 24 without native-build pain, Drizzle transaction API ergonomics, migration generation, and a credible D1 swap story. Whichever loses must remain substitutable behind `lib/db.ts`.
2. **Exact version pins:** Next.js, Better Auth, Drizzle, Tailwind, shadcn init output — recorded before feature code.
3. **Better Auth smoke test:** sign-up/in/out, session persistence across refresh, deactivated-user block, against the chosen local DB.
4. **shadcn gate:** run `npx shadcn init` (Tailwind v4 vs v3 decided by the init tooling at pin time) and commit `components.json` + base components locally before feature UI.

Go/no-go: if (1)–(3) cannot be made to work together locally with free tooling, stop and revisit stack choices *before* Phase 1 — that is the point of the spike.

## 10. Seed & local environments

- `npm run db:migrate` applies committed migrations to the local file; `npm run db:seed` loads: 1 organisation, 1 branch (+ a second dormant branch row to prove scoping in tests, clearly labelled demo), full role set with fictional staff, ~25 fictional members across lifecycle states (active, frozen, suspended, expired, pending-payment), plans, a week of classes, PT packages, equipment, retail stock, and scripted payment/attendance history aligned to WF-13 report definitions.
- Environments: `local` (default `.env`). No staging/production environments exist in the demo plan. Phase 11 adds `.dev.vars`/preview/production Cloudflare envs separatel​y.

## 11. Security posture (demo-appropriate, production-shaped)

- Server-side validation + authorisation on every mutation (architecture law, §4).
- No secrets in git: `.env*` (except `.env.example` placeholders), DB file, and `storage/` are gitignored from the first commit.
- Passwords hashed by Better Auth; demo passwords are fictional, documented locally, and must be changed/rotated before any real deployment (Phase 11 gate).
- Audit log is append-only at the service layer (no update/delete code paths exist).
- File reads and CSV exports are authorised routes, never static paths.
- Security headers via Next config; CSRF relies on Better Auth/Next defaults for Server Actions — verified in the Phase 0 spike, not assumed.
- This is a demo: threat model covers RBAC bypass, IDOR (own-data violations), duplicate/race abuse of bookings/check-ins/payments, and accidental PII commit. It does not claim penetration-tested production security.

## 12. Testing strategy (summary)

| Layer | Tool | Focus |
|---|---|---|
| Unit/service | Vitest | Freeze date maths, payment state machine, waitlist promotion, retention rules, permission scopes — with in-memory/temp-file SQLite |
| DB constraints | Vitest + migrations | Unique/partial indexes reject duplicate booking/check-in/spend (tested, not trusted) |
| E2E | Playwright | PRD §8 walkthroughs on a seeded local DB |
| Manual demo script | `docs/` runbook in roadmap Phase 10 | Human click-through checklist for the owner |

## 13. Optional Phase 11 — Cloudflare deployment shape (verified, deferred)

From official OpenNext/Cloudflare docs checked 16 Dec 2026 (details + sources in `TECHNICAL_RISKS.md` §2):

- Remove any `@cloudflare/next-on-pages` (deprecated) and any `export const runtime = "edge"`.
- `wrangler.jsonc`: `main: ".open-next/worker.js"`, assets binding, `nodejs_compat` + `global_fetch_strictly_public`, `compatibility_date ≥ 2024-09-23`, `WORKER_SELF_REFERENCE` service binding, `images` binding only if image optimisation is adopted (partial support — avoid depending on it in v1 design).
- `open-next.config.ts` with R2 incremental cache (`NEXT_INC_CACHE_R2_BUCKET`) **separate** from the private R2 file bucket.
- `initOpenNextCloudflareForDev()` in `next.config.ts`; `getCloudflareContext()` for bindings; Better Auth/DB constructed per-request from context env (factory already required locally, so the swap is small).
- Scripts: `preview`/`deploy`/`upload` via `opennextjs-cloudflare`; GitHub-connected builds only if/when the owner approves a remote (Phase 11 gate).
- **Parity checklist before deploy:** re-run WF-03/04/06/07/08 race tests against D1 batch semantics; confirm no portable-SQL violations crept in; confirm Cron retention binding; confirm D1 free-plan limits accepted or paid-plan decision made explicitly.

## 14. Architecture decision records (lite)

| ADR | Decision | Rejected alternative | Why |
|---|---|---|---|
| ADR-01 | Modular monolith, domain modules in one Next app | Microservices / separate API | Atomic cross-domain workflows; demo-scale team of one; zero infra cost |
| ADR-02 | Local SQLite file now; D1 behind repository layer in Phase 11 | D1-from-day-one locally (Wrangler/Miniflare) | Owner chose fastest local demo loop (`next dev`, no CF login); portability rules keep the door open |
| ADR-03 | OpenNext adapter when deploying to Workers | `next-on-pages` (deprecated); `vinext` (beta) | Verified production path today; vinext re-evaluated later (owner pick, 16 Dec 2026) |
| ADR-04 | Ledgers for membership/PT/stock/audit state | Mutable counters/flags only | Explainability, reversals, race safety |
| ADR-05 | Rules-based retention with stored explanations | “AI risk score” / external AI API | Client constraint: no fake AI, no paid APIs; staff must be able to explain flags |
| ADR-06 | In-app notifications/tasks only in v1 | Email/SMS providers | Zero-budget constraint; channels are a later product decision (Q7) |
