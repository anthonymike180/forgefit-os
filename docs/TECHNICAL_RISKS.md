# ForgeFit OS — Technical Risks & Compatibility

| Field | Value |
|---|---|
| Document | `docs/TECHNICAL_RISKS.md` |
| Version | 0.1 — Draft for review |
| Research date | 16 December 2026 (all web facts below were checked on this date; re-verify at Phase 0 pinning and again before Phase 11) |
| Companions | `SOFTWARE_ARCHITECTURE.md` §2/§9/§13, `DATABASE_DESIGN.md` §8, `DEVELOPMENT_ROADMAP.md` |
| Posture | Local-first demo (Phases 0–10) carries the lowest-risk subset this stack allows. Cloudflare-specific risks are documented now so the optional Phase 11 is an informed decision, not a discovery during deployment. |

---

## 1. How to read this document

- §2 records **verified external facts** with sources — things that were true on the research date and could change.
- §3 is the **risk register** (probability/impact are qualitative: H/M/L).
- §4 lists **compatibility constraints** that the design already respects.
- §5 lists **open technical questions** for the Phase 0 spike / Phase 11 parity check.
- A risk marked *Mitigated in design* is handled by an architecture/database/workflow decision cross-referenced in the register.

## 2. Verified facts (16 Dec 2026)

### 2.1 Cloudflare deployment paths for Next.js

| Fact | Source (checked 16 Dec 2026) |
|---|---|
| `@cloudflare/next-on-pages` is **deprecated**; migrations direct users to remove it (and `eslint-plugin-next-on-pages`, `setupDevPlatform()`, `getRequestContext`) in favour of the OpenNext Cloudflare adapter. | OpenNext Cloudflare Get Started — https://opennext.js.org/cloudflare/get-started ; Cloudflare next-on-pages repo commit note |
| OpenNext path: install `@opennextjs/cloudflare@latest` + `wrangler@latest` (≥3.99.0); `wrangler.jsonc` with `main: ".open-next/worker.js"`, assets binding, `compatibility_flags: ["nodejs_compat", "global_fetch_strictly_public"]`, `compatibility_date` ≥ 2024-09-23; remove any `export const runtime = "edge"`; develop with `initOpenNextCloudflareForDev()`; deploy/preview via `opennextjs-cloudflare build && …`. | https://opennext.js.org/cloudflare/get-started |
| npm latest `@opennextjs/cloudflare` was **1.21.1** (published days earlier). | npm registry (`npm view @opennextjs/cloudflare version`), 16 Dec 2026 |
| Cloudflare's current Next.js framework guide now **recommends `vinext`** (a Vite plugin reimplementing the Next.js API surface) as the default Workers path, while also stating **“vinext is in beta”** and advising a compatibility check (`npx vinext check`) before adopting it for existing production apps. OpenNext is retained in the guide for apps that cannot yet migrate due to a compatibility gap. | https://developers.cloudflare.com/workers/framework-guides/web-apps/nextjs/ |
| vinext's own positioning acknowledges known compatibility gaps and that it “has not yet been battle-tested across the full range of production Next.js workloads.” | https://github.com/cloudflare/vinext |
| Supported-feature table for vinext marks App Router, RSC, Server Actions, SSR/SSG/ISR, middleware, `next/*` imports as supported/mostly supported, and **image optimization as only partially supported**. | Cloudflare Next.js guide (above) |

**Decision recorded (owner, 16 Dec 2026):** OpenNext on Workers is the documented Phase 11 path; vinext is a future re-evaluation candidate after a spike. `next-on-pages` must not be introduced.

### 2.2 Cloudflare D1 limits (relevant to Phase 11 only)

From https://developers.cloudflare.com/d1/platform/limits/ (checked 16 Dec 2026):

- Databases per account: **10 (Free)** / up to 1,000,000 (Paid, first 100k included).
- Maximum database size: **500 MB (Free)** / 10 GB (Paid). Maximum storage per account: **5 GB (Free)** / 1 TB (Paid).
- Queries per Worker invocation: **50 (Free)** / 1,000 (Paid). A `db.batch()` call counts as **one** query against this limit regardless of statement count — the single most important D1 optimisation for this design.
- Each database is **single-threaded** (one Durable Object): throughput ≈ 1 ÷ average query duration; queued overload surfaces as errors. No interactive multi-statement transactions — `batch()` atomicity + conditional updates are the tools.
- Time Travel (point-in-time restore): 7 days (Free) / 30 days (Paid).
- Max columns/table 100; max bound parameters/query 100; max SQL statement 100 KB; max query duration 30 s.
- A Sept 2026 changelog entry announced enforcement of free-tier daily row read/write limits (queries fail beyond them) — **re-verify current free allowances at Phase 11**, as this changes the cost calculus for report-heavy pages.

### 2.3 Local environment (verified 16 Dec 2026)

- Empty project folder, no git repo, no `components.json`.
- Node v24.18.0, npm 11.16.0, git 2.54.0, VS Code 1.127.0 present.
- pnpm/yarn/bun/wrangler **not** installed globally ⇒ plan uses npm; wrangler is a Phase 11 devDependency.
- npm latest at research time: `next 16.5.2`, `better-auth 1.7.30`, `drizzle-orm 0.45.4`, `@opennextjs/cloudflare 1.21.1`. **These are pinning inputs, not guarantees of mutual compatibility** — hence the Phase 0 spike gate.

### 2.4 Better Auth on Workers (Phase 11 concern)

Community write-ups and Better Auth discussions consistently show the same integration shape: Drizzle adapter over D1/SQLite with the auth instance constructed **per request** from the Worker env/bindings (factory pattern), sessions via cookies. This matches the architecture doc's env-injected factory required already for local SQLite — but it remains *unproven for this codebase* until the Phase 11 parity spike runs it against the OpenNext runtime. No local-phase decision depends on Worker-specific behaviour.

## 3. Risk register

Probability/impact are for the **local demo (Phases 0–10)** unless marked *(P11)*.

| ID | Risk | P | I | Mitigation (owner) |
|---|---|---:|---:|---|
| R-COMP-01 | **Version skew:** newest Next/Better Auth/Drizzle/shadcn pins prove incompatible (peer deps, Tailwind v4 vs v3 init changes, Server Action behaviour changes). | M | H | Phase 0 spike pins exact versions + lockfile before features; spike exit criteria include auth smoke test. Never float `latest` in `package.json`. *(Builder, Phase 0)* |
| R-COMP-02 *(P11)* | **OpenNext/Next incompatibility at deploy time:** the pinned Next major may outrun the adapter, or the adapter may lag; `vinext` pressure to switch mid-flight. | M | H | Phase 11 parity checklist (Architecture §13) re-verifies pins; vinext adoption requires its own spike + compatibility check, never a rushed swap. Fallback: stay local/self-hosted Node. |
| R-DB-01 | **Local↔D1 divergence:** sync-driver transactions locally vs D1 `batch()` later; driver-specific SQL (`strftime`, FTS5, `RETURNING`, pragma FK enforcement) creeps into repositories. | H | H | Portability rules (Database §8); unit-of-work abstraction; WF race tests re-run on D1 in Phase 11. *Mitigated in design, verified in P11.* |
| R-DB-02 | **Race conditions** locally are hard to trigger in manual QA: last-seat booking oversell, PT double-spend, duplicate check-in. | M | H | Conditional updates + partial-unique indexes (Database §6); concurrent-operation tests are phase exit criteria (Phases 3–5), not optional extras. |
| R-DB-03 *(P11)* | **D1 free-tier ceilings** (50 queries/invocation, 500 MB/db, single-thread throughput, daily row limits) bite report/dashboard pages. | M | M | Batch-friendly repositories; aggregated report queries; re-verify limits at P11; explicit paid-plan decision if needed — never silently degrade reports. |
| R-SEC-01 | **RBAC bypass / IDOR:** a member or trainer reaching another member's records via crafted ids, or UI-only hiding mistaken for control. | M | H | Server-side `requirePermission` + scope-pushed queries + scoped-fetch `NOT_FOUND` semantics (Matrix §6); Phase 1/6/10 IDOR tests per role. |
| R-SEC-02 | **QR sharing/screenshot reuse:** a valid token shown to another person admits them. | H | M | Short-lived signed tokens, rotation/revocation, duplicate-window idempotency, denial visibility (WF-06). Residual risk accepted for demo; offline mode would raise it (**Q5**). |
| R-SEC-03 | **Receipt/payment tampering:** editing verified payments or reusing receipt numbers breaks finance trust. | L | H | Immutable verified rows; reversal-only corrections; unique receipt allocation; audit with before/after (WF-04). |
| R-SEC-04 | **Demo secrets/PII committed:** `.env`, SQLite file, `storage/`, or seeded credentials enter git (if/when a repo is initialised) or a shared folder. | M | H | Gitignore from first commit; fictional seed data only; credentials printed locally; Phase 10/11 gate re-checks `git status`/file list before any push. Demo passwords must rotate before real use. |
| R-SEC-05 | **Audit log tampering** (in-app): a future “convenience” update/delete path destroys accountability. | L | H | No update/delete code paths exist for audit (Matrix §7); FK RESTRICT; review in Phase 10. (DB-file-level tampering is out of demo scope — local file trust.) |
| R-OPS-01 | **Local file loss:** the single SQLite file / `storage/` is the demo's only copy; accidental deletion or failed migration corrupts the demo. | M | M | Append-only migrations; Phase 10 backup runbook (file copy before migrate/seed-reset); seed can rebuild a known-good demo DB. |
| R-OPS-02 | **Retention job inconsistency:** on-demand/local-script evaluation drifts from a future Cron schedule; duplicate flags/tasks accumulate. | M | M | Idempotent evaluation via partial-unique open-flag index (WF-10); same service bound to manual/script/Cron triggers; flags carry facts so duplicates are visible. |
| R-OPS-03 | **Windows/Node native-driver friction** (if the sync SQLite driver builds native code): install failures on this machine. | M | M | Phase 0 driver spike explicitly tests install on this Windows/Node 24 machine; file-client driver is the fallback behind the same boundary (Architecture §9). |
| R-PROD-01 | **Scope creep toward fake completeness:** half-built email/SMS/AI/gateway stubs that pretend to work. | M | M | PRD non-goals are contractual for the demo; new channels require new discovery (Q1/Q6/Q7). In-app notifications are labelled honestly in UI copy. |
| R-PROD-02 | **Requirements guessed as facts:** freeze allowances, late-cancel policy, tax/receipt law, privacy duties invented by the builder. | M | M | Assumptions A1–A12 + open questions Q1–Q8 are the single register; defaults are settings in schema, changeable without migration where designed. |
| R-PERF-01 | **Demo-scale query pain:** unpaginated member lists / N+1 repository calls make the demo feel broken at ~1,000 members. | M | L | Pagination + indexed hot paths (Database §6); Phase 10 performance smoke at 1,000-member seed. |
| R-TEST-01 | **False confidence:** constraint tests pass against the local driver but D1 semantics differ (partial indexes, batch atomicity). | L | H | *(P11)* parity re-runs; locally, tests assert *behaviour* (outcomes), not driver internals, so failures surface as behaviour diffs. |

## 4. Compatibility constraints the design already respects

1. **No `export const runtime = "edge"`** anywhere (OpenNext requirement) — code targets the Node.js runtime shape even locally, keeping the Phase 11 swap boring.
2. **No `@cloudflare/next-on-pages`** imports, `setupDevPlatform()`, eslint plugin, or `getRequestContext` — the deprecated path is excluded by decision, not by unfamiliarity.
3. **No global DB/auth singletons built from Cloudflare context at import time** — env-injected factories locally and (later) per-request on Workers.
4. **Portable SQL subset** per Database §8 (no driver-specific functions in repositories).
5. **R2 used twice, separately** (later): incremental-cache bucket ≠ private file bucket (Architecture §13). Conflating them would make assessment photos publicly cacheable — a security bug, not a style choice.
6. **Image optimisation not depended upon** (vinext/OpenNext support is partial): demo serves appropriately-sized uploads; Phase 11 may adopt Workers Images after evaluation.
7. **Better Auth tables remain library-owned** — ForgeFit extends via profile FK rows, never renames BA columns (adapter compatibility).

## 5. Open technical questions (spike/parity backlog)

| # | Question | Resolved at |
|---|---|---|
| T1 | Which local SQLite driver installs/runs cleanly on Windows + Node 24 with the chosen Drizzle version, and does its transaction API fit the unit-of-work abstraction? | Phase 0 |
| T2 | Exact compatible pins: Next × Better Auth × Drizzle × Tailwind/shadcn-init output. | Phase 0 (lockfile) |
| T3 | `user_roles` NULL-branch uniqueness semantics (sentinel vs service pre-check) — Database §4.1 flags this. | Phase 1 (+ test) |
| T4 | Receipt-number allocation mechanism correct under both local transactions and D1 batch. | Phase 3, re-verified P11 |
| T5 | Does Better Auth session/cookie flow behave identically behind OpenNext preview vs `next dev`? | Phase 11 |
| T6 | Current D1/Workers **free-tier** numbers at deploy time (post-Sept-2026 enforcement) — sufficient for demo-scale production, or is paid required? | Phase 11 gate |
| T7 | Cron Trigger limits/scheduling for retention evaluation on the chosen plan. | Phase 11 |
| T8 | `vinext` maturity/compatibility for this app's feature set (App Router + Server Actions + BA + Drizzle) — re-evaluate, don't assume. | Post-demo review |

## 6. What would change these risks

- **Owner approves Phase 11 items early** (GitHub/Cloudflare): R-DB-03, R-COMP-02, T5–T7 become active and must be retired by the parity checklist before any “live” claim.
- **Real member data introduced:** R-SEC-04/05 and Q8 (privacy jurisdiction) escalate from demo-appropriate to production obligations — backups, access logging, retention/erasure design required before real data.
- **Paid channels approved** (email/SMS/gateway): R-PROD-01 mitigation is satisfied by real integration design, not stubs; budget constraint in the brief would need revisiting by the client.

## 7. Bottom line for the review

The local demo (Phases 0–10) avoids every Cloudflare-specific risk above by not depending on Cloudflare — while the schema, repository boundary, and workflow design keep the later OpenNext/D1 path open without a rewrite. The dominant local risks are version pinning (R-COMP-01), race-condition correctness (R-DB-02), and authorisation discipline (R-SEC-01) — all three are addressed by named phase gates and tests rather than by hope.
