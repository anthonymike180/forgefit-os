# ForgeFit OS — Database Design

| Field | Value |
|---|---|
| Document | `docs/DATABASE_DESIGN.md` |
| Version | 0.1 — Draft for review |
| Date | 16 December 2026 |
| Engine (v1 demo) | Local SQLite file via Drizzle (driver chosen in Phase 0 spike) |
| Engine (later, optional Phase 11) | Cloudflare D1 — same SQLite dialect, driver swap behind repositories |
| Companions | `PRD.md` (FR IDs), `BUSINESS_WORKFLOWS.md` (WF IDs), `SOFTWARE_ARCHITECTURE.md` |

---

## 1. Design goals

1. **Portable SQLite.** One schema dialect for local SQLite and D1. No engine-specific SQL in repositories (see §8 portability rules).
2. **Tenant-safe by construction.** Every business row carries `organisation_id`; branch-operational rows carry `branch_id`. Repositories filter on these always — isolation is a query convention backed by NOT NULL + FK constraints.
3. **Integrity enforced by the database where possible:** unique and partial-unique indexes, `CHECK` constraints, and FKs back the PRD invariants (no double booking, no double check-in, no duplicate receipt, no negative PT balance). Services add workflow logic; the DB is the last line, not an afterthought.
4. **Ledgers for auditable quantities** (membership time, PT credits, stock, money corrections, audit). Current balances/states are reconciled from events, and every source row explains itself.
5. **Small and boring at demo scale** (~10²–10⁴ members): indexed point queries and modest aggregations, no external analytics store.

## 2. Conventions

| Topic | Convention |
|---|---|
| Primary keys | `id TEXT` — UUID generated in the service layer (portable across drivers; no autoincrement dependence). Better Auth tables keep the library's own id scheme. |
| Timestamps | `created_at`, `updated_at`, `*_at` = **TEXT ISO-8601 UTC** (`2026-12-16T09:30:00.000Z`). Set by services via an injected clock. |
| Calendar dates | `starts_on`, `ends_on`, `session_date`, `date_of_birth` = **TEXT `YYYY-MM-DD`** (interpreted in the organisation timezone setting). |
| Money | `*_minor INTEGER` (integer minor units, e.g. cents) + `currency_code TEXT` (ISO code) on the same row. Never REAL/float for money. |
| Enums | TEXT + `CHECK (col IN (...))`. No native SQLite enums exist. |
| Booleans | `INTEGER 0/1` with CHECK, or explicit status columns preferred for lifecycle fields. |
| Soft state | Lifecycle columns (`status`) preferred over hard deletes. Hard delete is restricted to genuine admin purge paths (none in v1 UI) — FKs default `ON DELETE RESTRICT` unless a table notes otherwise. |
| JSON | Avoided in v1 schema. Rule facts/thresholds are columns or a small `details` TEXT JSON snapshot only where §5 notes it (audit before/after, retention facts) — queried fields are never JSON. |
| Naming | `snake_case` tables/columns; FK columns `{entity}_id`; indexes `idx_{table}_{cols}`, uniques `uq_{table}_{cols}`. |
| `organisation_id` | Present on every business table, `NOT NULL`, FK→`organisations.id`. Branch tables also have `branch_id NOT NULL`. |
| Member→user link | `members.user_id` nullable-unique → `user.id` (Better Auth). A staff user may also be a member, but a user has at most one member profile per organisation. |

## 3. Entity map

```mermaid
erDiagram
  organisations ||--o{ branches : has
  organisations ||--o{ users : has
  organisations ||--o{ membership_plans : defines
  organisations ||--o{ members : has
  organisations ||--o{ audit_logs : scopes
  branches ||--o{ branch_assignments : scopes
  users ||--o{ branch_assignments : assigned
  users ||--o{ user_roles : holds
  roles ||--o{ user_roles : granted
  members ||--o{ member_memberships : holds
  membership_plans ||--o{ member_memberships : sold_as
  member_memberships ||--o{ membership_events : ledger
  members ||--o{ payment_records : pays
  payment_records ||--o{ receipts : issues
  members ||--o{ qr_credentials : presents
  members ||--o{ attendance_checkins : checks_in
  branches ||--o{ attendance_checkins : hosts
  class_types ||--o{ class_sessions : schedules
  trainers ||--o{ class_sessions : leads
  class_sessions ||--o{ class_bookings : accepts
  members ||--o{ class_bookings : books
  trainers ||--o{ trainer_profiles : profile_of
  members ||--o{ pt_packages : buys
  pt_packages ||--o{ pt_credit_ledger : ledger
  pt_packages ||--o{ pt_sessions : funds
  trainers ||--o{ pt_sessions : delivers
  members ||--o{ assessments : assessed_in
  trainers ||--o{ assessments : records
  members ||--o{ retention_flags : flagged_by
  equipment ||--o{ maintenance_tickets : fails_in
  branches ||--o{ retail_products : stocks
  retail_products ||--o{ inventory_movements : moves
  leads ||--o{ lead_activities : followups
  leads o|--o| members : converts_to
```

## 4. Table catalogue

Type shorthand: `PK` primary key, `FK→table.col`, `UQ` unique, `NN` NOT NULL, `IDX` indexed. All timestamps/dates/money per §2. Columns marked *(BA)* belong to Better Auth's expected schema and are finalised by the library's Drizzle adapter at Phase 0/1 — listed here so FKs can reference them.

### 4.1 Identity & organisation

| Table | Columns (key ones) | Keys / constraints / indexes |
|---|---|---|
| `organisations` | `id PK`, `name NN`, `timezone NN` (IANA, e.g. `Africa/Accra` — setting, A8), `base_currency NN`, `created_at/updated_at` | Demo seeds exactly 1 row with `base_currency = 'NGN'` (Nigerian Naira; owner-confirmed 16 Dec 2026). `base_currency` is a default only; transactions always carry their own `currency_code`. |
| `branches` | `id PK`, `organisation_id FK NN`, `name NN`, `code NN`, `address`, `status NN CHECK(active,inactive)` | `UQ(organisation_id, code)`; `IDX(organisation_id, status)` |
| `user` *(BA)* | `id PK`, `name`, `email UQ`, `emailVerified`, `image`, `createdAt`, `updatedAt` | Better Auth-owned; do not rename. FK target for profiles/roles/sessions. |
| `session` *(BA)* | `id PK`, `expiresAt`, `token UQ`, `createdAt`, `updatedAt`, `userId FK→user.id NN`, `ipAddress`, `userAgent` | BA-owned. |
| `account` *(BA)* | `id PK`, `accountId`, `providerId`, `userId FK NN`, password hash fields per BA | BA-owned. |
| `verification` *(BA)* | `id PK`, `identifier`, `value`, `expiresAt`, `createdAt`, `updatedAt` | BA-owned (reset/verification flows if enabled). |
| `staff_profiles` | `id PK`, `organisation_id FK NN`, `user_id FK→user.id UQ NN`, `phone`, `job_title`, `is_active NN CHECK(0,1) default 1`, timestamps | `UQ(user_id)`; `IDX(organisation_id, is_active)` |
| `roles` | `id PK`, `organisation_id FK NN`, `code NN` (`org_owner, branch_manager, front_desk, trainer, finance, member`), `name NN` | `UQ(organisation_id, code)` |
| `user_roles` | `id PK`, `organisation_id FK NN`, `user_id FK NN`, `role_id FK NN`, `branch_id FK→branches NULL` (NULL = org-wide grant), `granted_by FK→user.id`, `created_at` | `UQ(user_id, role_id, branch_id)` (SQLite treats NULLs distinctly — service must pre-check duplicates; or use a `-1`/sentinel convention fixed at Phase 1. Documented here as an implementation decision with a test.) `IDX(branch_id)`, `IDX(user_id)` |
| `branch_assignments` | `id PK`, `organisation_id FK NN`, `user_id FK NN`, `branch_id FK NN`, `created_at` | `UQ(user_id, branch_id)`; `IDX(branch_id)` — determines which branches staff can operate in (separate from org-wide roles). |

> Effective permission = role grant (optionally branch-scoped) **AND** branch assignment (for branch-operational actions). Member role grants are enforced additionally by own-record scope. Normative rules: `ROLE_PERMISSION_MATRIX.md`.

### 4.2 CRM — leads & members

| Table | Columns | Keys / constraints / indexes |
|---|---|---|
| `leads` | `id PK`, `organisation_id FK NN`, `branch_id FK NN`, `full_name NN`, `phone NN`, `email NULL`, `source NN` (setting list: walk_in/referral/social/other), `interested_in` (plan/class free text or FK later), `status NN CHECK(new,contacted,trial_booked,qualified,converted,lost)`, `owner_user_id FK→user.id NULL`, `next_follow_up_at NULL`, `lost_reason`, `converted_member_id FK→members.id NULL (UQ)`, `consent_follow_up NN 0/1`, timestamps | `IDX(org, branch, status)`, `IDX(org, next_follow_up_at)`, `IDX(org, phone)` (**not** unique — duplicates warn, FR-LEAD-03), `UQ(converted_member_id) WHERE NOT NULL` partial |
| `lead_activities` | `id PK`, `organisation_id FK NN`, `lead_id FK NN`, `type NN CHECK(call,visit,trial,note,message)`, `outcome`, `notes`, `performed_by FK→user.id NN`, `occurred_at NN` | `IDX(lead_id, occurred_at)` |
| `members` | `id PK`, `organisation_id FK NN`, `home_branch_id FK→branches.id NN`, `user_id FK→user.id NULL UQ`, `member_code NN`, `full_name NN`, `phone NN`, `email`, `date_of_birth`, `gender` *(optional, setting)*, `emergency_contact_name/phone`, `joined_on DATE NN`, `status NN CHECK(active,inactive,suspended)` default active, `photo_file_id FK NULL` (Phase 6 optional), timestamps | `UQ(organisation_id, member_code)`, `UQ(user_id) WHERE NOT NULL` partial, `IDX(org, status)`, `IDX(org, phone)`, `IDX(org, email)`, `IDX(home_branch_id, status)`; full-name search via indexed `LIKE` prefix + service pagination (SQLite FTS deferred) |

### 4.3 Plans, memberships & lifecycle ledger

| Table | Columns | Keys / constraints / indexes |
|---|---|---|
| `membership_plans` | `id PK`, `organisation_id FK NN`, `branch_id FK NULL` (NULL = all branches), `name NN`, `duration_days NN CHECK(>0)`, `price_minor NN CHECK(>=0)`, `currency_code NN`, `freeze_allowance_days NN default 0`, `includes_classes NN 0/1 default 1`, `is_active NN 0/1`, timestamps | `IDX(org, is_active)`, `IDX(branch_id)`; sold plans are **snapshotted** into `member_memberships` — later plan edits never mutate history |
| `member_memberships` | `id PK`, `organisation_id FK NN`, `member_id FK NN`, `plan_id FK→membership_plans.id NN`, `branch_id FK NN` (selling branch), `plan_name_snapshot NN`, `duration_days_snapshot NN`, `price_minor_snapshot NN`, `currency_code NN`, `starts_on DATE NN`, `ends_on DATE NN`, `lifecycle_status NN CHECK(pending_payment,active,frozen,suspended,expired,cancelled)`, `freeze_days_used NN default 0`, `source_payment_id FK→payment_records.id NULL`, timestamps | `IDX(member_id, lifecycle_status)`, `IDX(org, branch_id, lifecycle_status)`, `IDX(ends_on)` (expiry pipeline), `CHECK(ends_on >= starts_on)`; **one active membership per member enforced by partial unique** `UQ(member_id) WHERE lifecycle_status IN ('active','frozen','suspended')` |
| `membership_events` | `id PK`, `organisation_id FK NN`, `member_membership_id FK NN`, `member_id FK NN` (denormalised for history queries), `type NN CHECK(purchased,renewed,frozen,unfrozen,extended,suspended,reinstated,expired,cancelled,adjusted)`, `delta_days NN default 0`, `before_ends_on DATE`, `after_ends_on DATE`, `reason NN`, `performed_by FK→user.id NN`, `related_payment_id FK NULL`, `occurred_at NN` | `IDX(member_membership_id, occurred_at)`, `IDX(member_id, occurred_at)`; append-only in app code (no update/delete paths) |

### 4.4 Payments & receipts

| Table | Columns | Keys / constraints / indexes |
|---|---|---|
| `payment_records` | `id PK`, `organisation_id FK NN`, `branch_id FK NN`, `member_id FK NN`, `member_membership_id FK NULL`, `purpose NN CHECK(membership,renewal,pt_package,retail,other)`, `method NN` (reference values: cash/card/bank_transfer/mobile_money/other — validated against settings, CHECK kept loose for portability), `amount_minor NN CHECK(>0)`, `currency_code NN`, `status NN CHECK(pending_verification,verified,rejected,voided)`, `recorded_by FK→user.id NN`, `recorded_at NN`, `verified_by FK→user.id NULL`, `verified_at NULL`, `rejected_reason`, `external_reference` (bank/MoMo ref), `proof_note`, timestamps | `IDX(org, branch, status, recorded_at)`, `IDX(member_id, status)`, `IDX(verified_at)` (revenue reports); `CHECK(status<>'verified' OR verified_at IS NOT NULL)` and mirror for `verified_by`; partial unique on `(org, external_reference)` when reference present is a Phase 3 decision (references are format-variable) |
| `receipts` | `id PK`, `organisation_id FK NN`, `payment_id FK→payment_records.id UQ NN`, `receipt_number NN`, `issued_by FK→user.id NN`, `issued_at NN`, `is_void NN 0/1 default 0` | `UQ(organisation_id, receipt_number)`, `UQ(payment_id)` (exactly one receipt per verified payment); numbers allocated once, never reused (FR-PAY-05) |
| `payment_reversals` | `id PK`, `organisation_id FK NN`, `payment_id FK NN`, `type NN CHECK(void,refund,correction)`, `amount_minor NN CHECK(>=0)` (0 = full), `reason NN`, `performed_by FK NN`, `occurred_at NN` | `IDX(payment_id, occurred_at)`; reports subtract reversals per WF-13 |

### 4.5 Access — QR & attendance

| Table | Columns | Keys / constraints / indexes |
|---|---|---|
| `qr_credentials` | `id PK`, `organisation_id FK NN`, `member_id FK NN`, `token_hash NN` (hash of issued token; raw token never stored), `issued_at NN`, `expires_at NN`, `revoked_at NULL`, `last_used_at NULL` | `UQ(token_hash)`, `IDX(member_id, expires_at)`; rotation issues a new row and revokes the old (WF-06) |
| `attendance_checkins` | `id PK`, `organisation_id FK NN`, `branch_id FK NN`, `member_id FK NN`, `membership_id FK→member_memberships.id NULL`, `credential_id FK→qr_credentials.id NULL`, `decision NN CHECK(allowed,denied)`, `denial_reason` (enum text: not_active/frozen/suspended/expired/wrong_branch/unknown_token/duplicate…), `scanned_by FK→user.id NULL` (NULL = member self-scan station), `idempotency_key NN` (hash of token+minute-window or client UUID), `checked_in_at NN` | `UQ(organisation_id, idempotency_key)` (X2 duplicate protection), `IDX(branch_id, checked_in_at)`, `IDX(member_id, checked_in_at)` |

### 4.6 Classes & bookings

| Table | Columns | Keys / constraints / indexes |
|---|---|---|
| `class_types` | `id PK`, `organisation_id FK NN`, `name NN`, `duration_minutes NN CHECK(>0)`, `description`, `is_active NN 0/1` | `UQ(org, name)` |
| `class_sessions` | `id PK`, `organisation_id FK NN`, `branch_id FK NN`, `class_type_id FK NN`, `trainer_id FK→trainer_profiles.id NULL`, `session_date DATE NN`, `starts_at NN`, `ends_at NN`, `room_label`, `capacity NN CHECK(>0)`, `status NN CHECK(scheduled,completed,cancelled)`, `booked_count_cache NN default 0` *(cache only — authoritative count derived from bookings; cache updated inside the booking transaction and reconciled in tests)* | `IDX(branch_id, session_date, starts_at)`, `IDX(trainer_id, session_date)`, `CHECK(ends_at > starts_at)` |
| `class_bookings` | `id PK`, `organisation_id FK NN`, `session_id FK NN`, `member_id FK NN`, `branch_id FK NN` (denormalised from session), `status NN CHECK(confirmed,waitlisted,cancelled,attended,no_show)`, `waitlist_position NULL` (derived ordering aid, see WF-07), `booked_by FK→user.id NN` (self or staff), `created_at NN`, `status_changed_at NN` | **Partial unique** `UQ(session_id, member_id) WHERE status IN ('confirmed','waitlisted')` (one live booking); `IDX(session_id, status, created_at)` (FIFO waitlist), `IDX(member_id, status)`; capacity enforced transactionally (WF-07), not by constraint alone |

### 4.7 Trainers & personal training

| Table | Columns | Keys / constraints / indexes |
|---|---|---|
| `trainer_profiles` | `id PK`, `organisation_id FK NN`, `user_id FK→user.id UQ NN`, `staff_profile_id FK NULL`, `display_name NN`, `specialisations` (comma list or child table — child table `trainer_specialisations` if filtering needed; v1: TEXT list), `is_active NN 0/1`, timestamps | `UQ(user_id)`; `IDX(org, is_active)` |
| `pt_packages` | `id PK`, `organisation_id FK NN`, `member_id FK NN`, `branch_id FK NN`, `name NN` (snapshot), `total_credits NN CHECK(>0)`, `price_minor NN`, `currency_code NN`, `purchased_payment_id FK NULL`, `trainer_id FK NULL` (NULL = any eligible trainer), `valid_from DATE NN`, `valid_until DATE NN`, `status NN CHECK(pending_payment,active,completed,expired,cancelled)`, timestamps | `IDX(member_id, status)`, `IDX(org, valid_until)`; balance **never stored as truth** — derived from ledger |
| `pt_credit_ledger` | `id PK`, `organisation_id FK NN`, `pt_package_id FK NN`, `delta NN CHECK(delta<>0)` (+grant / −spend / ±adjust), `type NN CHECK(grant,session_spend,adjustment,expiry,reversal)`, `pt_session_id FK NULL`, `reason NN`, `performed_by FK NN`, `occurred_at NN` | `IDX(package, occurred_at)`; spend validity (balance ≥ cost, package active & in-window) checked inside the session-completion transaction (WF-08); a `CHECK` cannot express running balance in SQLite — documented, tested |
| `pt_sessions` | `id PK`, `organisation_id FK NN`, `member_id FK NN`, `trainer_id FK NN`, `pt_package_id FK NN`, `scheduled_at NULL`, `completed_at NULL`, `status NN CHECK(scheduled,completed,cancelled,no_show)`, `credits_charged NN default 0`, `notes` | `IDX(trainer_id, scheduled_at)`, `IDX(member_id, status)`; completion + ledger spend in one boundary |
| `trainer_assignments` | `id PK`, `organisation_id FK NN`, `trainer_id FK NN`, `member_id FK NN`, `assigned_by FK NN`, `starts_at NN`, `ends_at NULL` | `UQ(trainer_id, member_id) WHERE ends_at IS NULL` partial (one open assignment); `IDX(member_id)` — gates trainer access to member/assessment records |

### 4.8 Assessments

| Table | Columns | Keys / constraints / indexes |
|---|---|---|
| `assessments` | `id PK`, `organisation_id FK NN`, `member_id FK NN`, `trainer_id FK→trainer_profiles.id NULL`, `recorded_by FK→user.id NN`, `assessed_on DATE NN`, `weight_kg REAL` *(operational measure; REAL acceptable — not money)*, `body_fat_pct REAL`, `muscle_mass_kg REAL`, `notes`, `created_at/updated_at` | `IDX(member_id, assessed_on)`; edits audited, original `recorded_by` immutable |
| `assessment_files` | `id PK`, `organisation_id FK NN`, `assessment_id FK NULL`, `member_id FK NN`, `storage_key NN`, `content_type NN`, `size_bytes NN`, `uploaded_by FK NN`, `created_at NN` | `UQ(storage_key)`; bytes live behind storage interface, never in DB |

### 4.9 Retention, tasks & notifications

| Table | Columns | Keys / constraints / indexes |
|---|---|---|
| `retention_flags` | `id PK`, `organisation_id FK NN`, `member_id FK NN`, `rule_code NN` (`expiring_soon`, `dormant`, `freeze_ending`, `pt_expiring_unused`, `payment_pending_stale`), `threshold_value NN`, `observed_facts TEXT` (JSON snapshot: e.g. days silent, ends_on) — *snapshot only, never queried as JSON*, `status NN CHECK(open,acknowledged,dismissed,resolved)`, `assigned_to FK→user.id NULL`, `reason` (required on dismiss/resolve), `evaluated_at NN`, `resolved_at NULL` | **Partial unique** `UQ(member_id, rule_code) WHERE status IN ('open','acknowledged')` (one live flag per rule/member → idempotent evaluation), `IDX(org, status, evaluated_at)` |
| `staff_tasks` | `id PK`, `organisation_id FK NN`, `branch_id FK NULL`, `member_id FK NULL`, `lead_id FK NULL`, `retention_flag_id FK NULL`, `title NN`, `details`, `status NN CHECK(open,done,cancelled)`, `assigned_to FK NULL`, `due_at NULL`, timestamps | `IDX(org, status, due_at)` |
| `notifications` | `id PK`, `organisation_id FK NN`, `user_id FK NN` (recipient staff/member user), `type NN`, `title NN`, `body`, `entity_ref` (table:id text), `read_at NULL`, `created_at NN` | `IDX(user_id, read_at, created_at)`; in-app only (A10) |

### 4.10 Equipment & retail

| Table | Columns | Keys / constraints / indexes |
|---|---|---|
| `equipment` | `id PK`, `organisation_id FK NN`, `branch_id FK NN`, `name NN`, `category`, `location_label`, `status NN CHECK(in_service,out_of_service,retired)`, `purchased_on DATE`, `notes` | `IDX(branch_id, status)` |
| `maintenance_tickets` | `id PK`, `organisation_id FK NN`, `branch_id FK NN`, `equipment_id FK NN`, `reported_by FK→user.id NN`, `issue NN`, `status NN CHECK(open,in_progress,resolved,cancelled)`, `priority NN CHECK(low,normal,high) default normal`, `resolved_at NULL`, timestamps | `IDX(branch, status, created_at)` |
| `retail_products` | `id PK`, `organisation_id FK NN`, `branch_id FK NN`, `sku NN`, `name NN`, `price_minor NN CHECK(>=0)`, `currency_code NN`, `is_active NN 0/1` | `UQ(branch_id, sku)`; stock derived from movements |
| `inventory_movements` | `id PK`, `organisation_id FK NN`, `branch_id FK NN`, `product_id FK NN`, `delta NN CHECK(<>0)`, `type NN CHECK(opening,restock,sale,adjustment,damage)`, `reason NN` (required for adjustments), `related_payment_id FK NULL`, `performed_by FK NN`, `occurred_at NN` | `IDX(product_id, occurred_at)`; resulting balance ≥ 0 checked in transaction (WF-12) |

### 4.11 System

| Table | Columns | Keys / constraints / indexes |
|---|---|---|
| `audit_logs` | `id PK`, `organisation_id FK NN`, `branch_id FK NULL`, `actor_user_id FK→user.id NN`, `action NN` (e.g. `payment.verified`), `entity_type NN`, `entity_id NN`, `member_id FK NULL` (convenience filter), `before_json TEXT`, `after_json TEXT`, `reason`, `created_at NN` | `IDX(org, created_at)`, `IDX(entity_type, entity_id)`, `IDX(actor_user_id, created_at)`, `IDX(member_id, created_at)`; **append-only**: no UPDATE/DELETE in services; FK to user is `RESTRICT` so history survives |
| `org_settings` | `organisation_id PK/FK`, `key NN`, `value TEXT NN`, `updated_by FK`, `updated_at` | `UQ(organisation_id, key)` — retention thresholds, duplicate-scan window, late-cancel window, receipt prefix, payment methods list (JSON value allowed *here only* as configuration, parsed by services) |
| `file_objects` | `id PK`, `organisation_id FK NN`, `storage_key UQ NN`, `content_type NN`, `size_bytes NN`, `uploaded_by FK NN`, `created_at NN` | Generic registry if files outgrow assessments; `assessment_files` may fold into this at Phase 6 |

**Settings vs columns:** business-critical thresholds used in queries (freeze allowance) are columns on plans; operational tunables (windows, prefixes, method lists) live in `org_settings`. Changing a setting is audited.

## 5. Derived values (computed, never trusted as stored truth)

| Value | Derivation |
|---|---|
| Membership display/access state | `lifecycle_status` reconciled by services + expiry evaluation; QR/booking checks also compare `ends_on` to org-today so a stale `active` row past `ends_on` still denies (WF-06) |
| PT credit balance | `SUM(pt_credit_ledger.delta)` per package |
| Retail stock | `SUM(inventory_movements.delta)` per (product, branch) |
| Session booked count | `COUNT(class_bookings WHERE status='confirmed')`; `booked_count_cache` is an optimisation corrected inside booking transactions and asserted in tests |
| Member arrears/pending | Sums over `payment_records` by status |
| Retention facts | Computed at evaluation, snapshotted into `retention_flags.observed_facts` |

## 6. Constraint & index rationale (the load-bearing few)

- One live membership per member, one live booking per member/session, one open retention flag per member/rule, one receipt per payment, unique receipt numbers, unique idempotency keys, one open trainer assignment — all **partial unique indexes** (SQLite supports them; D1 too). These are the database-level backstops for the PRD invariants; services must still produce clean errors instead of leaking constraint failures.
- `CHECK` constraints guard money ≥ 0 (payments > 0), date orderings, enum domains, and “verified ⇒ verified_at/by present.”
- FKs with `RESTRICT` on money/ledger/audit references prevent history destruction; cascades are used nowhere in v1 except optionally BA-owned tables.
- Name/city search on `members.full_name` uses indexed prefix `LIKE` + pagination at demo scale; FTS5 is a documented later optimisation (FTS5 exists in SQLite/D1 but complicates portability of the search code path — revisit only if member counts demand it).

## 7. Migrations & seed

- Drizzle Kit generates SQL migrations under `db/migrations/`; they are applied in order (`npm run db:migrate`) to the local file. Migrations are append-only once a demo milestone depends on them; schema fixes ship as new migrations.
- Local and D1 migrations share the same generated SQL (modulo driver dialect emitted by Drizzle) — Phase 11 verifies by applying the full chain to a fresh local D1 before any deploy.
- Seed (`db/seed.ts`): fictional organisation/branch(es), roles, staff + members in every lifecycle state, plans, payments in each state with matching receipts, attendance history, a class week with a waitlist scenario, PT packages mid-flight, assessments, equipment/tickets, retail stock, and open retention examples. Seed refuses to run against a non-demo database name as a safety valve; re-seed policy (wipe-local-file vs upsert) is fixed in Phase 1 and documented in the runbook.

## 8. Portability rules (local SQLite → D1)

1. Portable types only: TEXT ids/timestamps/dates, INTEGER money/counts, REAL only for body measures. No BLOBs in tables (files are external), no `AUTOINCREMENT` dependence, no `RETURNING` tricks without a Phase 11 check.
2. Transactions: services use the repository/unit-of-work abstraction — `transaction(fn)` locally, `batch()`-equivalent semantics on D1. Conditional-update patterns (`… WHERE status = ?`) are the preferred atomicity primitive on both (WF-07/08).
3. Avoid: window-function-heavy reports (keep aggregations simple; compute in service code where needed), JSON-mode ordering reliance, `strftime` format differences — format dates in application code.
4. D1 limits respected by design where known (verified 16 Dec 2026, `TECHNICAL_RISKS.md` §2): 500 MB per free database, 5 GB per free account, 50 queries per free Worker invocation, single-threaded per database. Demo-scale queries are far below these; the constraint that bites first in production would be query count per request — repositories must use joins/batches in hot paths, which the layered design already encourages.
5. SQLite `PRAGMA foreign_keys=ON` (local driver) / D1 FK enforcement — verified in Phase 1 tests, not assumed per driver.

## 9. Data lifecycle

- Demo DB file and `storage/` are gitignored local artefacts; backup = file copy (documented in roadmap Phase 10 runbook). No cloud backup in v1.
- Real-data duties (retention periods, member data export/erasure, health-adjacent data handling) are **Q8** — deliberately not designed beyond fields above until jurisdiction/client policy is known. Audit/ledger rows are retained by design; any future erasure feature must handle them explicitly (e.g. anonymisation), never cascade-delete history silently.
