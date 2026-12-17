# ForgeFit OS — Development Roadmap

| Field | Value |
|---|---|
| Document | `docs/DEVELOPMENT_ROADMAP.md` |
| Version | 0.1 — Draft for review |
| Date | 16 December 2026 |
| Delivery | **Local-first demo.** Every phase ends with a runnable local milestone (`npm run dev`). No GitHub remote/push, no Cloudflare account, and no paid service at any point in Phases 0–10. Phase 11 is optional and owner-gated. |
| Companions | `PRD.md`, `SOFTWARE_ARCHITECTURE.md`, `DATABASE_DESIGN.md`, `BUSINESS_WORKFLOWS.md`, `TECHNICAL_RISKS.md` |

---

## 1. Roadmap principles

1. **Spike before structure.** Phase 0 proves the local stack (Next + SQLite driver + Better Auth + shadcn) works together on this machine (Node 24.18, npm 11.16, Windows) before any feature code.
2. **Demoable increments.** Each phase leaves the app runnable with seed data and a short human walkthrough. No “big bang” integration.
3. **Integrity first within each phase:** the day payments land, pending≠verified lands with them; the day bookings land, the race test lands with them.
4. **Free tooling only:** npm, Drizzle Kit, Vitest, Playwright. No SaaS accounts are created by the build.
5. **Nothing leaves the machine** until Phase 11 and only on explicit owner approval: `.env*`, local DB, and `storage/` are gitignored from the first local commit (if/when local git is initialised).

## 2. Phase plan

### Phase 0 — Local spike & pinning *(gate: stack proven, versions recorded)*

**Deliverables**
- `package.json` with pinned Next.js/TypeScript/Tailwind/Better Auth/Drizzle/Zod versions + lockfile.
- Local SQLite driver decision (sync driver vs file client) recorded against `SOFTWARE_ARCHITECTURE.md` §9 criteria; `lib/db.ts` binding behind the repository boundary.
- Better Auth smoke test: sign-in/out, session across refresh, deactivated-user block.
- `npx shadcn init` outcome (components.json + base UI primitives) — proposed to owner if any choice is forced by the tooling; no hand-written UI before this gate.
- Empty app boots with `npm run dev`; `npm run db:migrate` creates an empty DB from the first migration skeleton.

**Exit criteria:** clean-machine checklist passes in a fresh folder copy; spike notes (versions, driver choice, pitfalls) appended to `TECHNICAL_RISKS.md` follow-ups or a spike note file. **No feature code beyond auth/session plumbing.**

### Phase 1 — Foundation: identity, RBAC, audit, org/branch *(gate: wrong-user access impossible in UI tests)*

**Deliverables**
- Full identity schema + migrations (`DATABASE_DESIGN.md` §4.1): organisations, branches, users/BA tables, staff profiles, roles, user_roles, branch_assignments.
- `requirePermission` + scope resolvers; seeded demo staff/member accounts (Matrix §8); staff shell layout + sign-in pages (responsive).
- Audit writer + read-only audit viewer (owner/manager/finance scopes).
- Org settings skeleton (timezone, currency, payment methods, receipt prefix) with owner-only write + audit.
- Seed v1: org, main branch (+ labelled dormant second branch for scoping tests), roles, staff users.

**Exit criteria:** each seeded role signs in and sees only its permitted areas; direct URL/API attempts outside scope return denial/`NOT_FOUND`; settings change is audited. Walkthrough: sign in as each demo user.

### Phase 2 — Leads & members *(gate: enquiry → member without data loss)*

**Deliverables**
- Leads pipeline, activities, follow-up sorting, duplicate warnings, lost reasons (FR-LEAD).
- Member profiles, search/pagination, member codes, lifecycle status, staff create/convert (WF-01/WF-02), deactivation/reactivation.
- Member portal shell (own profile view only).

**Exit criteria:** PRD §8 step 1 walkthrough passes; double-conversion attempt is idempotent; duplicate phone warns but never merges silently.

### Phase 3 — Plans, memberships, payments & receipts *(gate: money invariants test-proven)*

**Deliverables**
- Plans (snapshotting), membership records + lifecycle events (FR-PLAN-01/02/06).
- Payment recording → pending → verify/reject by a different user (Q2 default: block self-verify, owner override) → receipt issuance; reversals/voids (FR-PAY, WF-03/WF-04).
- Freeze/unfreeze/extend/suspend/cancel with allowance + reason + audit (WF-05); expiry queries.
- Automated tests: unverified payment grants nothing; verified-sale/renewal date maths (incl. leap/month boundaries); receipt uniqueness; reversal compensation.

**Exit criteria:** PRD §8 step 2 walkthrough (pending → verify → receipt → membership active) passes; revenue spot-check reconciles to verified sum.

### Phase 4 — QR attendance & access *(gate: frozen member is actually denied)*

**Deliverables**
- QR credential issuance/rotation/revocation; scan endpoint/service with allow/deny reasons + idempotency (WF-06); manual check-in (audited).
- Staff attendance views: today, denials, peak hours (basic).
- Member portal QR display page (phone-first).

**Exit criteria:** PRD §8 step 3 passes for active (allow) and frozen/expired (deny with correct reason); duplicate scan inside window creates exactly one check-in (test).

### Phase 5 — Classes, bookings, waitlist; trainers & PT *(gate: last-seat race test green)*

**Deliverables**
- Class types/sessions; booking/waitlist/promotion/cancel/no-show (WF-07) with invariants of §WF-07 and the concurrent last-seat test.
- Trainer profiles + assignments; PT packages via payments (WF-08); session completion with ledger spends; trainer assigned-only views.
- Roster views per role.

**Exit criteria:** PRD §8 step 4 (waitlist promotion order) and step 5 (credit decrements; unassigned trainer blocked) pass; concurrent-booking test green under the local driver.

### Phase 6 — Assessments & full member portal *(gate: member sees only own progress)*

**Deliverables**
- Assessments CRUD with audits; photo upload via local storage interface (authorised reads) (FR-ASS, WF-09).
- Portal completion: membership status/expiry, payments/receipts, bookings/waitlist position, PT balances, check-in history, assessment trends (FR-PORT).

**Exit criteria:** member portal walkthrough on a phone-sized viewport; cross-member ID tampering returns `NOT_FOUND`; photo URLs require auth.

### Phase 7 — Retention rules & staff tasks *(gate: every flag explains itself)*

**Deliverables**
- Rule engine + thresholds as settings (WF-10 defaults); evaluation triggers: manual button + `npm run retention:evaluate` script (idempotent); flags/tasks/notifications; dismiss/snooze with reason.
- Dashboard widgets: expiries ≤7/≤30d, open flags, overdue tasks.

**Exit criteria:** seeded dormant/expiring members flag with correct rule/threshold/facts; re-running evaluation creates no duplicates; clearing the underlying condition auto-resolves the flag.

### Phase 8 — Equipment & retail operations *(gate: stock never silently negative)*

**Deliverables**
- Equipment register + maintenance tickets (WF-11).
- Retail products + movement ledger; desk sale flow decision implemented & documented (WF-12); stock-by-branch views.

**Exit criteria:** oversell attempt blocked; adjustment requires reason + permission and is audited; ticket lifecycle walkthrough passes.

### Phase 9 — Reports & exports *(gate: numbers reconcile)*

**Deliverables**
- All WF-13 reports (branch + org scopes), pending-vs-verified separation, CSV exports with audit (FR-REP).

**Exit criteria:** each report total is cross-checked against raw seeded records in tests (independent SQL/seed expectations); export by front_desk denied, by finance allowed + audited.

### Phase 10 — Hardening & demo runbook *(gate: clean-room local run)*

**Deliverables**
- Full Vitest suite for WF invariants; Playwright walkthroughs for PRD §8 on a freshly seeded DB.
- Accessibility pass (labels, focus, contrast, status not colour-only); responsive pass at phone/tablet/desktop widths.
- Security pass: scope/IDOR tests per role, `.env`/DB/storage gitignore verification, demo-credential rotation warning, audit-coverage review against Matrix §7.
- Local backup/restore runbook (SQLite file copy + migrate/seed reset), demo script for the owner, “known limitations” list.
- Performance smoke with ~1,000 seeded members (search, today's attendance, expiry pipeline remain interactive).

**Exit criteria:** from a copied clean folder: install → migrate → seed → dev → run automated suite → manual §8 script — all green, recorded with date/outputs. **This is the local demo acceptance gate.**

### Phase 11 — OPTIONAL: GitHub & Cloudflare (owner-gated, not part of the demo promise)

Only on explicit owner approval after Phase 10:
1. Local git initialisation review → create remote → first push (secrets/DB/storage confirmed excluded).
2. OpenNext parity spike per `SOFTWARE_ARCHITECTURE.md` §13: wrangler + `@opennextjs/cloudflare` pin re-verification, D1 migration chain on a fresh database, race tests re-run against D1 batch semantics, R2 buckets (cache vs files separated), Cron retention binding, Better Auth per-request env factory check.
3. Deploy (Workers) *or* record why deferral continues. `vinext` remains a documented re-evaluation candidate, not a silent swap.

**Exit criteria:** parity checklist signed off in `TECHNICAL_RISKS.md` follow-ups before any production URL is called “live.”

## 3. Cross-phase engineering rules

- Migrations are append-only once a phase gate depends on them; schema changes ship as new migrations + seed updates in the same phase.
- Every phase updates seed data so its walkthrough works from a fresh seed.
- Tests for a workflow land in the same phase as the workflow (especially Phases 3–5 invariants).
- No phase introduces a paid service, an AI API, or a new external integration without returning to the owner (PRD constraints).
- Requirement traceability: PRD FR IDs → module in architecture doc → WF in workflows doc → tests. A feature without an FR/WF anchor is scope creep until documented.

## 4. Local runbook (target shape — finalised in Phase 0/10)

```powershell
npm install
npm run db:migrate
npm run db:seed        # prints fictional demo credentials
npm run dev            # http://localhost:3000
npm run retention:evaluate   # from Phase 7
npm test               # from Phase 10 (Vitest + Playwright as configured)
```

Exact script names are pinned in Phase 0 and kept stable thereafter; this roadmap describes intent, the `package.json` scripts are the truth.

## 5. Rough sequencing & dependencies

```text
Phase 0 Spike ─► Phase 1 Foundation ─► Phase 2 Leads/Members ─► Phase 3 Money ─► Phase 4 QR
                                                              │
        Phase 5 Classes/PT ◄──────────────────────────────────┘
            │
        Phase 6 Assessments/Portal ─► Phase 7 Retention ─► Phase 8 Ops ─► Phase 9 Reports ─► Phase 10 Hardening ─► (11 optional)
```

Phases 5 (bookings need members + membership state) and 7 (rules need attendance/payments/PT facts) have hard dependencies as drawn; Phases 8–9 can swap order if the owner prioritises reports over equipment/retail.

## 6. Explicitly deferred (post-demo candidates)

Online payment gateway (Q1), email/SMS/WhatsApp (Q7), public self-signup (Q6), offline check-in (Q5), FTS search, member equipment reporting, native apps, multi-organisation billing. Each requires its own mini-discovery — none is half-built “just in case” during Phases 0–10.
