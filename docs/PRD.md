# ForgeFit OS — Product Requirements Document (PRD)

| Field | Value |
|---|---|
| Document | `docs/PRD.md` |
| Version | 0.1 — Draft for review |
| Date | 16 December 2026 |
| Client | ASYNEX DIGITAL (simulated client discovery) |
| Product owner role | Principal Software Architect / Product Engineer |
| Status | Discovery complete; application source code **not** yet built |
| Delivery mode | **Local-first demo side project.** Build and run locally first. No GitHub remote/push and no Cloudflare deployment until the owner approves a later milestone (see `DEVELOPMENT_ROADMAP.md` Phase 11). |
| Cost constraint | No development budget. No paid APIs, SaaS subscriptions, commercial templates, or services requiring payment. No OpenAI/API-AI dependency and no simulated “AI” features. |

> **How to read assumptions:** Anything the simulated client brief did not specify is labelled `ASSUMPTION A#` or `OPEN QUESTION Q#` and collected in §11. Nothing here silently invents a client requirement.

---

## 1. Product summary

ForgeFit OS is a gym/fitness-centre operations platform covering the whole business lifecycle in one coherent system — not a set of disconnected CRUD screens:

enquiry → lead conversion → member registration → plan sale → payment recording & verification → QR attendance/access → classes & personal training → assessments & progress → retention follow-up → equipment/retail operations → financial & operational reporting — all under role-based access control with audit trails.

The first release is a **runnable local demo** seeded with a realistic single gym: one organisation, one branch, fake members/staff, plans, classes, and transactions. The schema is designed from day one for organisation/branch separation so the demo can grow into a multi-branch product without a rewrite.

## 2. Problem statement

Small and mid-sized gyms typically lose money and members through operational gaps, not through lack of effort:

- Enquiries sit in notebooks/spreadsheets and are followed up inconsistently.
- Cash/card payments are recorded without a verified/pending distinction, so revenue reports cannot be trusted.
- Front-desk access control is manual: frozen, suspended, or expired members may still walk in.
- Popular classes overfill; waiting lists are informal and unfair.
- Trainers either see too much member data or duplicate notes outside the system.
- Members who stop attending are noticed only after they have effectively churned.
- Equipment faults and small retail stock (drinks, accessories) are untracked, causing surprises.
- Sensitive adjustments (extending a membership, voiding a payment) leave no audit trail.

ForgeFit OS exists to close those specific gaps with enforceable workflows, explained automation, and reports computed from actual database records.

## 3. Goals and non-goals

### 3.1 Goals (v1 demo)

1. Run the complete operational lifecycle end-to-end (FR sets below) on a developer machine with `npm run dev`, no paid service, and seeded demo data.
2. Make money and access decisions trustworthy: pending vs verified payments, server-enforced membership-state access at check-in, capacity-safe bookings.
3. Give members a self-service portal showing only their own membership, payments/receipts, bookings, PT credits, and assessments.
4. Flag at-risk members with transparent, rules-based retention alerts that explain *why* each member was flagged.
5. Produce financial/operational reports from real records (verified revenue, occupancy, attendance, expiry pipeline) with the definitions documented in `BUSINESS_WORKFLOWS.md` WF-13.
6. Enforce RBAC and branch scoping on the server, and audit every sensitive adjustment.
7. Keep the codebase modular (presentation / validation / business logic / data access separated) so later phases — including optional Cloudflare deployment — do not require restructuring.

### 3.2 Non-goals (v1 demo)

- No online payment gateway checkout; payments are *recorded* (cash/card/transfer/mobile money as configured reference data) and *verified* manually by authorised staff.
- No native mobile app; the web UI is responsive for desktop, tablet, and mobile browsers. QR check-in works by scanning with a staff device camera/browser.
- No AI/ML features, chatbots, or OpenAI API calls. Automation is deterministic rules with stored explanations.
- No email/SMS/WhatsApp sending (paid/rate-limited channels). v1 notifications are in-app tasks/alerts visible to staff and members in the portal.
- No offline-first operation or offline QR check-in (see A7/Q5).
- No GitHub publication or Cloudflare production deployment during Phases 0–10.
- No real member PII in demo seed data; all seeded people are fictional.

## 4. Users and personas

| Persona | Who | Primary jobs |
|---|---|---|
| **Organisation Owner / Super Admin** | Gym owner | Configure organisation, branches, plans, staff roles; view all-branch reports; approve sensitive adjustments |
| **Branch Manager** | Runs one branch | Staff oversight, payment verification, membership adjustments, class schedule, retention tasks, branch reports, audit review |
| **Front Desk** | Reception | Leads/intake, member registration, record payments, QR check-in, bookings support, equipment fault reports |
| **Trainer** | Coach | Own schedule, assigned PT clients only, deliver PT sessions, record assessments/progress for assigned/permitted clients |
| **Finance Officer / Admin** | Bookkeeping | Verify/reject payments, receipts, refunds/void corrections, revenue reports, exports |
| **Member** | Gym customer | View own membership/payments/receipts, manage own class bookings, view PT credits, view own assessments/progress, renewals prompts in-portal |

Exact permission grants per persona are normative in `ROLE_PERMISSION_MATRIX.md`.

## 5. Scope overview

| # | Capability area | In v1 demo? | Notes |
|---|---|---|---|
| 1 | Enquiries & lead pipeline | Yes | FP: capture, source, follow-up tasks, conversion |
| 2 | Member registration & CRM profile | Yes | Staff-created or invitation-activated accounts (A6) |
| 3 | Membership plans, renewal, freeze, extension, suspension | Yes | Ledger-recorded lifecycle events |
| 4 | Payments, verification, receipts | Yes | Pending ≠ verified; verified-only revenue |
| 5 | QR attendance & access validation | Yes | Server-side membership-state decision per scan |
| 6 | Group classes & scheduling, waitlist | Yes | Capacity-safe, FIFO waitlist |
| 7 | Trainers & PT packages/credits | Yes | Assigned-clients-only access |
| 8 | Assessments & member progress | Yes | Private; photos via local storage interface (R2 later) |
| 9 | Member self-service portal | Yes | Own data only |
| 10 | Retention rules & operational tasks | Yes | Explained flags; in-app only |
| 11 | Equipment maintenance | Yes (Phase 8) | Fault tickets, downtime, service history |
| 12 | Retail inventory | Yes (Phase 8) | Stock movements; sales linked to member/payment optionally |
| 13 | Financial & BI reporting | Yes (Phase 9) | From DB records; documented definitions |
| 14 | Staff RBAC, branch scoping, audit logs | Yes | Server-enforced from Phase 1 |

## 6. Functional requirements

Requirement IDs are stable references for the roadmap and test plan. `MUST` = v1 demo acceptance; `SHOULD` = expected unless deferred explicitly at a phase gate.

### 6.1 Enquiries & leads (FR-LEAD)

- **FR-LEAD-01** Staff MUST be able to create an enquiry/lead: name, phone, email (optional), source, interested plan/class, branch, notes, consent flag for follow-up.
- **FR-LEAD-02** The system MUST show leads in a pipeline by status (e.g. `new, contacted, trial_booked, qualified, converted, lost`) with owner and next-follow-up date.
- **FR-LEAD-03** Duplicate phone/email MUST produce a visible warning (not a silent merge); staff may still proceed, with the choice audited where a conversion occurs.
- **FR-LEAD-04** Follow-up activities (call/visit/trial/note) MUST be recordable against a lead, newest-first.
- **FR-LEAD-05** Conversion MUST create (or link) a member profile and membership record atomically, mark the lead `converted`, and prevent double-conversion of the same lead.
- **FR-LEAD-06** Lost leads MUST require a reason (configurable list + free text).

### 6.2 Members & CRM (FR-MEMB)

- **FR-MEMB-01** A member record MUST hold identity/contact details, date of joining, home branch, emergency contact (optional), lifecycle status, and profile completeness indicators.
- **FR-MEMB-02** Staff MUST be able to search members by name/phone/email/member code and filter by status/branch/expiry window.
- **FR-MEMB-03** A member MUST only ever see their own record in the portal (server-enforced, see permission matrix).
- **FR-MEMB-04** Member codes MUST be unique per organisation and human-readable on receipts/QR screens.
- **FR-MEMB-05** Deactivation MUST be reversible by authorised staff and MUST block new bookings/check-ins while inactive.

### 6.3 Plans & membership lifecycle (FR-PLAN)

- **FR-PLAN-01** Staff MUST be able to define plans (name, duration days, price in integer minor units + currency, freeze allowance, PT/class inclusions flags, branch/organisation availability, active flag). Plan definitions are versioned by creating new rows rather than mutating sold memberships.
- **FR-PLAN-02** Each member membership MUST record: plan snapshot (name/price/duration at sale), `starts_on`, `ends_on`, status, and source payment linkage.
- **FR-PLAN-03** Renewal MUST extend from the current end date when still active (no lost days) or from the renewal/payment date when already lapsed, per WF-03.
- **FR-PLAN-04** Freeze MUST pause the end date by the frozen duration, record a ledger event with reason and approver, and block check-in/booking while frozen. Unfreeze MUST resume correctly (end-date recomputation formula in WF-05).
- **FR-PLAN-05** Extensions, suspensions, and manual end-date adjustments MUST require a reason, be permission-gated, and write an audit log + membership event.
- **FR-PLAN-06** The system MUST surface expiries (e.g. ≤7/≤30 days) in staff lists and the member portal.
- **FR-PLAN-07** Expired/suspended/frozen memberships MUST NOT pass QR access validation and MUST NOT make new payable bookings (rules in WF-06/WF-07).

### 6.4 Payments, verification & receipts (FR-PAY)

- **FR-PAY-01** A payment record MUST distinguish `pending_verification`, `verified`, `rejected`, and `voided/refunded` states (exact enum in `DATABASE_DESIGN.md`).
- **FR-PAY-02** Recording a payment MUST capture: member, membership or charge purpose, method (cash/card/bank transfer/mobile money/other — reference data), amount (integer minor units + currency), recorded-by, recorded-at, and optional reference/proof note.
- **FR-PAY-03** Only `verified` payments MUST (a) count as revenue in reports, (b) activate/extend a membership, and (c) be receiptable. This invariant is also enforced by workflow sequencing (WF-04).
- **FR-PAY-04** Verification/rejection MUST be a separate permission-gated action by a user other than the recorder. **Owner-confirmed (16 Dec 2026): hard block on self-verification; org-owner override with reason + audit only (Q2 resolved, §11.1).**
- **FR-PAY-05** Each verified payment MUST issue a receipt with a per-organisation sequential receipt number, generated once and never reused, even after voiding.
- **FR-PAY-06** Corrections after verification MUST use reversal/void records, never silent edits to amount/status of a verified payment. Every correction is audited.
- **FR-PAY-07** Members MUST be able to view their own payment history and receipts in the portal; staff MUST be able to search by member, status, method, and date range.

### 6.5 QR attendance & access (FR-ATT)

- **FR-ATT-01** Each active member MUST have a QR credential usable in the portal (signed, short-lived token; design in `SOFTWARE_ARCHITECTURE.md` §8 and WF-06). Static, screenshot-shareable codes are a documented anti-pattern to avoid.
- **FR-ATT-02** Every scan MUST be decided server-side: member exists, membership active (not frozen/suspended/expired/cancelled/inactive), branch access allowed → `allowed`; otherwise `denied` with a specific reason shown to staff.
- **FR-ATT-03** Duplicate scans MUST be idempotent: a repeat scan of the same credential within the configured duplicate window MUST NOT create a second check-in (idempotency key + unique constraint).
- **FR-ATT-04** Check-ins MUST record member, branch, scanned-by (or device/station label), timestamp, decision, and denial reason where applicable.
- **FR-ATT-05** Staff MUST be able to view today's attendance, recent denials, and peak-hour counts per branch.

### 6.6 Group classes & bookings (FR-CLASS)

- **FR-CLASS-01** Staff MUST be able to define class types (name, duration, default capacity, trainer) and schedule sessions (date/time, branch, room/station label, capacity override).
- **FR-CLASS-02** Members/staff MUST be able to book only when: membership active, session in future, capacity not reached, and the member has no other active booking for the same session (unique constraint).
- **FR-CLASS-03** When full, booking MUST join a FIFO waitlist; cancellation MUST promote the earliest eligible waitlisted member in the same atomic workflow (WF-07) and notify in-app.
- **FR-CLASS-04** Cancellation and no-show MUST be recordable; late-cancellation policy thresholds are settings, not hard-coded behaviour.
- **FR-CLASS-05** Trainers MUST be able to view rosters for their own sessions only.

### 6.7 Trainers & personal training (FR-PT)

- **FR-PT-01** Trainer profiles MUST hold specialisations, branch availability, and active status, linked to a staff user account.
- **FR-PT-02** A PT package sale MUST create a credit ledger (purchased credits, validity window, allocated trainer or “any trainer” per setting). Credits are never a mutable counter alone — every grant/spend/adjustment is a ledger row.
- **FR-PT-03** Credits MUST be spent only on completing a PT session with an assigned/eligible trainer; expired-package credits MUST NOT be spendable.
- **FR-PT-04** Trainers MUST only access assessment/contact records of clients assigned to them (or with an explicit permission), enforced server-side.
- **FR-PT-05** Session completion/cancellation/no-show MUST update the ledger atomically with the session record.

### 6.8 Assessments & progress (FR-ASS)

- **FR-ASS-01** Authorised staff MUST be able to record assessments (date, trainer, measures such as weight/body-fat/muscle where configured) for permitted members.
- **FR-ASS-02** Members MUST be able to view their own assessment history and progress trend; trainers see only permitted clients.
- **FR-ASS-03** Progress photos (optional) MUST be stored behind the file-storage interface (local folder in demo; private R2 bucket later) with access checks on every read. No public URLs.
- **FR-ASS-04** Assessment edits MUST be audited; clinical/medical interpretation is out of scope — this is operational fitness tracking only.

### 6.9 Member portal (FR-PORT)

- **FR-PORT-01** Members MUST be able to sign in and view: membership status + end date, freeze state, payment history/receipts, upcoming bookings/waitlist position, PT credits remaining/expiry, recent check-ins, own assessments, and renewal prompts.
- **FR-PORT-02** Members MUST be able to book/cancel own class bookings and request freeze/renewal contact (changes requiring approval remain staff actions).
- **FR-PORT-03** The portal MUST be fully responsive and usable on a phone browser (member QR display is the primary mobile use).

### 6.10 Retention intelligence & automation (FR-RET)

- **FR-RET-01** The system MUST evaluate transparent rules (defaults in WF-10): expiring soon, dormant (no check-in ≥ X days), freeze ending soon, overdue/pending payment issues, PT credits expiring unused.
- **FR-RET-02** Every flag MUST store the rule code, threshold, observed facts, and evaluation timestamp so staff can explain it. No unexplained “risk scores” in v1.
- **FR-RET-03** Flags MUST generate staff tasks with owner/status; dismissal/snooze MUST require a reason and be auditable.
- **FR-RET-04** Rules/thresholds MUST be organisation settings editable by authorised admins, with changes audited.

### 6.11 Equipment & retail (FR-OPS)

- **FR-EQUIP-01** Equipment MUST be inventoried by branch (name, category, location label, status, purchase/service dates optional).
- **FR-EQUIP-02** Faults MUST create maintenance tickets (open → in-progress → resolved/out-of-service) with history; out-of-service equipment MUST be visible on branch ops views.
- **FR-RETAIL-01** Retail products MUST have SKU, price, and stock tracked by branch via movement ledger (in/out/adjust/sale). Stock MUST NOT silently go negative; adjustments require permission + reason.
- **FR-RETAIL-02** A retail sale SHOULD link to a member and a payment record where the demo flow requires it; pure stock movements MUST work standalone.

### 6.12 Reporting & BI (FR-REP)

- **FR-REP-01** Reports MUST be computed from database records at query time (no hand-entered totals), with the exact definitions in WF-13.
- **FR-REP-02** Minimum v1 reports: verified revenue by day/month/branch/method; pending-verification ageing; membership expiries pipeline; attendance counts & peak hours; class occupancy & waitlist; PT credit liability/expiry; retention flags open/closed; equipment tickets by status/age.
- **FR-REP-03** Exports (CSV) MUST be permission-gated, branch-scoped, and audited.
- **FR-REP-04** Pending payments MUST be visibly excluded from “revenue” and shown separately as “pending.”

### 6.13 Identity, RBAC & audit (FR-IAM)

- **FR-IAM-01** All staff/member sign-in MUST go through Better Auth; passwords are hashed by the library, sessions are server-validated.
- **FR-IAM-02** Authorisation MUST be enforced in server code/services (`requirePermission`, branch/self/assignment scopes), never only by hiding UI elements.
- **FR-IAM-03** Sensitive operations MUST write append-only audit logs: who, what, before/after (amounts/status/dates), reason, timestamp, branch/org scope (catalogue in `ROLE_PERMISSION_MATRIX.md` §7).
- **FR-IAM-04** Deactivated users MUST lose access immediately (session invalidation on next request).
- **FR-IAM-05** The demo MUST seed documented fictional staff/member accounts for walkthroughs; their credentials live in seed output/local env only and are never committed (see `TECHNICAL_RISKS.md` R-SEC-04).

## 7. Non-functional requirements

| ID | Requirement |
|---|---|
| NFR-01 | **Local runnability:** From a clean clone of the local folder (no accounts, no paid keys): `npm install` + documented migrate/seed + `npm run dev` yields a working demo. This is a Phase 0/10 gate. |
| NFR-02 | **Responsive UI:** Desktop, tablet, mobile layouts; staff check-in and member QR flows are phone-first. |
| NFR-03 | **Accessibility:** Semantic HTML, labelled controls, visible focus, sufficient contrast; no colour-only status meaning. |
| NFR-04 | **Validation:** Every server input validated (Zod schemas at the service boundary); invalid input returns structured errors, never partial writes. |
| NFR-05 | **Integrity over convenience:** Unique constraints, conditional updates, and ledger patterns back the payment/booking/check-in invariants in §6. |
| NFR-06 | **Performance (demo scale):** Lists/reports paginated; indexed queries for the hot paths (member search, today's attendance, session roster, expiry pipeline). Target: interactive pages feel immediate with ~1,000 seeded members. |
| NFR-07 | **No lock-in locally:** Business logic imports no DB-driver or Cloudflare-binding APIs directly (ports/adapters-lite; see architecture doc). |
| NFR-08 | **Testability:** Services are unit-testable without HTTP; critical workflows (WF-03/04/06/07/08) have automated tests by Phase 10. |
| NFR-09 | **Privacy:** Members see only their own data; trainers only assigned clients; health-adjacent assessment data treated as sensitive; demo data is fictional. |

## 8. Information produced for the user (demo walkthrough)

A new user with the seeded accounts should be able to, without reading code:

1. Sign in as Front Desk → capture a lead → follow up → convert to member.
2. Record a membership payment (pending) → sign in as Finance → verify → see receipt number + membership activated.
3. Sign in as Member (phone layout) → display QR → sign in as Front Desk → scan/enter check-in → allowed. Repeat with a frozen membership → denied with reason.
4. Book a nearly-full class as Member A and Member B → B waitlists → A cancels → B is promoted, visibly and in order.
5. Record a PT session completion → credit decrements via ledger → trainer cannot open an unassigned member's profile.
6. View revenue report showing verified total only, with pending listed separately; view a retention flag showing the exact rule/facts that caused it.

## 9. Constraints

- Stack direction (client brief): Next.js + TypeScript, Tailwind CSS, shadcn/ui, Drizzle ORM, Better Auth, SQLite locally now / Cloudflare D1 later, R2 later for files, Cloudflare Workers only in optional Phase 11. (Adapter verification in `TECHNICAL_RISKS.md` §2.)
- shadcn/ui: no `components.json` exists yet; `npx shadcn init` must be proposed/executed before hand-writing UI components (project rule).
- Zero budget: all tooling open-source (Vitest, Playwright, Drizzle Kit, Wrangler later). No SaaS analytics, error tracking, email, or SMS providers.
- GitHub/Cloudflare are deferred by owner decision, not by technical necessity.

## 10. Success criteria (demo acceptance)

- [ ] All six walkthroughs in §8 pass on a clean local run.
- [ ] No demo flow requires deleting/re-editing a verified payment or bypassing a permission.
- [ ] Duplicate booking, duplicate check-in, and double-spend of PT credit are prevented by constraint + workflow tests.
- [ ] Every retention flag shown to staff displays its rule, threshold, and observed facts.
- [ ] Revenue report reconciles exactly to the sum of verified payments in the seeded DB for the selected range.
- [ ] Audit log shows actor/reason/before-after for payment verification, freeze/extension, PT adjustment, stock adjustment, and export actions performed in the walkthrough.

## 11. Assumptions and open questions

### 11.1 Confirmed owner decisions (16 December 2026, "CONFIRM")

The owner confirmed the architect's recommendations below. These replace the corresponding working assumptions/open questions where they overlap. Remaining open questions stay open and are **not** silently decided.

| Topic | Confirmed demo decision |
|---|---|
| Currency | **Nigerian Naira — `NGN`, symbol ₦.** Amounts stored as integer kobo minor units + `currency_code = 'NGN'`; display formatting only at the edge. Seed plan prices are editable Naira examples, never hard-coded. |
| Payment methods (Nigeria demo set) | Cash, Card/POS, Bank Transfer, USSD, Mobile Money/Fintech Transfer, Other — as configurable reference data. Payments are recorded then manually verified; no gateway. |
| Tax/VAT & receipts | Demo prices are the final amount payable; no separate VAT calculation/itemisation in the demo. Receipts are labelled demo payment receipts (number, member, amount, method, date, staff) and make no official tax-invoice claim. Tax treatment for a real deployment remains **Q1**. |
| Freeze allowance (demo defaults, per-plan settings) | Monthly plans 0 days; Quarterly 14 days; Annual 30 days. Freeze pauses the end date; member requests in portal, manager approves/executes (WF-05). |
| Class late cancellation | Free until **4 hours** before start. Inside 4 hours = late, recorded (with no-shows) for staff follow-up; no financial penalty in the demo (WF-07). |
| Accounts & notifications | Staff-created/invitation-activated member accounts only (no public signup in v1, A6 confirmed). In-app notifications/tasks only; no paid email/SMS (A10 confirmed for demo). |
| Offline QR | Not in v1. Staff manual check-in is the controlled fallback (A7 confirmed). |
| Payment segregation of duties | **Hard block:** recorder cannot verify their own payment (**Q2 resolved**). Owner override requires `payments.verify_override`, a reason, and an audit row (WF-04). |
| QR anti-sharing | Short-lived rotating portal QR, duplicate-scan window, staff decision display, revoke/reissue path (WF-06). Residual sharing risk accepted for demo per `TECHNICAL_RISKS.md` R-SEC-02. |
| Privacy (real data) | Demo uses fictional data only. Real Nigerian member data requires a Nigeria Data Protection Act review before live use (**Q8 remains open for production**). |

| ID | Item | Working assumption for the demo | Needs client decision? |
|---|---|---|---|
| A1 | Tenancy rollout | One organisation, one branch seeded; schema fully org/branch-scoped | No (documented client direction) |
| A2 | Payment channels | Recorded & manually verified; methods are configurable reference data; **no gateway** | **Q1:** Which methods/currency/tax treatment for a real deployment? |
| A3 | Freeze rules | Allowance/duration are per-plan settings; freeze shifts end date (WF-05) | Q3: Max freeze days/year per plan? |
| A4 | PT credit spend | Spent on session completion only; expiry per package | — |
| A5 | Booking policy | Hard capacity; FIFO waitlist; late-cancel threshold is a setting | Q4: Late-cancel/no-show policy? |
| A6 | Member account creation | Staff-created, then member activates/signs in; no public self-signup in v1 | **Q6:** Public signup + verification channel (needs a sender service — currently excluded)? |
| A7 | Offline check-in | Not supported in v1 | Q5: Required later? (Would change QR design materially) |
| A8 | Dates/time | Timestamps stored UTC ISO-8601; gym timezone is an org setting; `ends_on` is a calendar date | — |
| A9 | Money | Integer minor units + `currency_code` on every monetary row; display formatting only at the edge | Q1 |
| A10 | Notifications | In-app tasks/alerts only | Q7: Real email/SMS later? Budget/regulatory implications |
| A11 | Receipt numbering | Per-org sequential, gapless-attempts logged, never reused | Q1 (tax invoice legal format?) |
| A12 | Demo data | Fictional people/business data; credentials are local-only | — |

| ID | Open question | Impact if changed |
|---|---|---|
| Q1 | Tax/VAT treatment and legal receipt format for a **live** deployment (demo currency/methods resolved: NGN + §11.1 list; demo receipts are not tax invoices) | FR-PAY fields, reports, Phase 11 readiness |
| Q2 | ~~Must verifier ≠ recorder be a hard block?~~ **RESOLVED 16 Dec 2026: hard block, owner override only (§11.1)** | FR-PAY-04 segregation-of-duties strictness |
| Q3 | Freeze allowance & approval chain | FR-PLAN-04, WF-05 |
| Q4 | Late-cancel / no-show penalties | FR-CLASS-04 |
| Q5 | Offline QR check-in requirement | §FR-ATT design, sync/conflict model |
| Q6 | Public member self-registration + account verification | FR-MEMB/FR-IAM onboarding flow |
| Q7 | Email/SMS/WhatsApp notification channels | FR-RET-03, FR-PORT prompts; paid-service constraint |
| Q8 | Jurisdiction/privacy regime for real member & health-adjacent data | Retention, export, deletion duties (demo unaffected) |

## 12. Related documents

`SOFTWARE_ARCHITECTURE.md` (how it is built) · `DATABASE_DESIGN.md` (data model) · `ROLE_PERMISSION_MATRIX.md` (who may do what) · `BUSINESS_WORKFLOWS.md` (exact flows & edge cases) · `DEVELOPMENT_ROADMAP.md` (phased local build) · `TECHNICAL_RISKS.md` (verified adapter/D1 facts & risk register)
