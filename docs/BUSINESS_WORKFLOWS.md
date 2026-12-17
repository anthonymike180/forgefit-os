# ForgeFit OS — Business Workflows

| Field | Value |
|---|---|
| Document | `docs/BUSINESS_WORKFLOWS.md` |
| Version | 0.1 — Draft for review |
| Date | 16 December 2026 |
| Companions | `PRD.md` (FR), `DATABASE_DESIGN.md` (tables/constraints), `ROLE_PERMISSION_MATRIX.md` (permissions) |
| Status | Normative for implementation. Where a workflow here conflicts with a UI sketch later, this document wins until amended. |

**Notation:** Actors use role codes from the permission matrix. “Atomic” = one service transaction/batch boundary (local SQLite transaction now, D1 batch-equivalent later). Every step that changes money, membership time, credits, stock, or access rights writes its ledger/audit row **inside the same atomic boundary** as the state change it describes.

---

## WF-01 — Lead capture, follow-up, conversion

**Actors:** front_desk/branch_manager (create, follow up, convert) · **Preconditions:** branch assignment held.

**Happy path**
1. Create lead (`leads` status `new`, owner = creator or assignee, consents flag captured). Duplicate phone/email → warning banner listing matches; creation may proceed.
2. Record activities (`lead_activities`); each activity may set `next_follow_up_at` and advance status (`contacted → trial_booked → qualified`).
3. Convert: service verifies lead still unconverted, creates/links `members` row (status active, `joined_on` = today, member_code allocated), creates a membership intent (no payment yet — conversion alone grants **no** access), sets `leads.status=converted`, `converted_member_id`, audits `lead.converted` + `member.created`.

**Edge cases**
- Double-click/retry conversion → `UQ(converted_member_id)` + status check returns the already-converted result idempotently; never a second member.
- Converting a `lost` lead → require explicit “reopen” transition with reason first.
- Lead with phone matching an existing member → warn “existing member?”; staff choose link vs new lead; audited.
- Expired follow-ups surface first in the lead list (sort by `next_follow_up_at`).

**Invariants:** ≤1 member per converted lead; no membership access from conversion alone.

## WF-02 — Member registration (staff-created) & portal activation

**Actors:** front_desk/manager create; member activates. **Happy path:** staff create member profile (WF-01 conversion or direct walk-in) → optionally create/link user account invited by staff (A6: no public signup in v1) → member signs in, sees portal → completes contact details. **Edges:** duplicate email at activation → block with staff-recovery task; inactive (`members.status=inactive`) member cannot sign in to portal or book/check-in; reactivation is manager+ and audited. Self-registration flows are **Q6** — not in v1.

## WF-03 — Plan sale / renewal from a payment

**Actors:** front_desk/manager/finance record; member views. **Preconditions:** active plan; member active.

**Happy path (sale)**
1. Staff start a sale: choose plan → system snapshots plan terms.
2. Record payment → `payment_records.status=pending_verification` (WF-04). **Membership does not activate yet.**
3. On verification (WF-04), atomically: create `member_memberships` (`pending_payment → active`, `starts_on`=payment/verification date per setting, `ends_on = starts_on + duration_days_snapshot − 1` calendar semantics fixed in Phase 3 tests) + `membership_events(purchased)` + receipt.

**Renewal:** if the current membership is still active/frozen, new period starts the day after current `ends_on` (no lost days) via a renewal event extending `ends_on` (implementation choice: extend the same row vs new row — Phase 3 decides; snapshot/ledger requirements identical). If lapsed/expired, start = renewal date. A second live membership for the same member is prevented by the partial-unique index in `DATABASE_DESIGN.md`.

**Edges:** paying for a plan while a membership is pending payment → warn, single pending intent per member preferred; plan deactivated after snapshot → sale completes on snapshot terms; member deactivated mid-flow → verification blocks with task.

## WF-04 — Payment recording, verification, rejection, reversal

**Actors:** recorder (front_desk/manager/finance) ≠ verifier (manager/finance/owner; matrix §4).

**Record:** validate method/amount/member/branch → insert `pending_verification`, audit `payment.recorded`. No membership/credit/stock effect.

**Verify:** permission `payments.verify` + scope; conditional transition `pending_verification → verified` (fails cleanly if already decided); set `verified_by/at`; then per `purpose`: membership sale/renewal (WF-03), PT package activation + grant ledger (WF-08), retail sale stock-out (WF-12) — all atomic; allocate receipt number + `receipts` row; audit `payment.verified` with before/after.

**Reject:** reason required → `rejected`; any intended activation is cancelled; member-visible status “payment under review / rejected — please contact desk.”

**Reverse after verification (void/refund/correction):** never edit the verified row's amount/status. Create `payment_reversals` row; membership/credit/stock compensation is a new ledger/event row (e.g. membership cancelled/reinstated per manager instruction); receipt marked void (number retained); reports subtract reversals (WF-13); audit `payment.voided` with reason + approver per matrix note 8.

**Edges:** verifier = recorder → **hard-blocked** unless `payments.verify_override` (owner) + reason (**Q2 resolved by owner CONFIRM, 16 Dec 2026**); duplicate external reference warning (no hard unique — formats vary); verification of a payment whose member was deactivated → block + task; amount mismatch vs plan price → warning requiring explicit acknowledgement (desk discounts are explicit adjustments, never silent edits).

**Invariants:** revenue/access/credits change **only** on verified; receipt numbers unique & never reused; verified rows immutable except status-to-voided via reversal path.

## WF-05 — Freeze, unfreeze, extend, suspend, cancel, expiry

**Actors:** manager+/owner execute; front_desk/member request via task.

**Freeze:** require active membership + remaining freeze allowance (`plan.freeze_allowance_days − freeze_days_used ≥ requested days` unless manager override with reason). **Owner-confirmed demo defaults (16 Dec 2026):** Monthly plans 0 freeze days, Quarterly 14 days, Annual 30 days — all stored as per-plan settings, not hard-coded. → `lifecycle_status=frozen`, `membership_events(frozen, delta=+days)`, `ends_on += frozen_days`, `freeze_days_used += days`, audit. While frozen: QR denied (`frozen`), new bookings denied, existing future bookings flagged for staff review (demo: cancelled with notice task — final policy **Q3/Q4**).

**Unfreeze:** `frozen → active`; if `ends_on < today` after recomputation → `expired` instead, with event explaining. Early unfreeze refunds unused frozen days to the end date (`ends_on −= remaining`), allowance consumption adjusted accordingly — exact formula locked by Phase 3/5 tests.

**Extend/adjust dates:** reason required; `delta_days` can be +/− but `ends_on ≥ starts_on` (CHECK) and `ends_on` never before today for an `active` row without explicit suspension/cancellation semantics; audit before/after.

**Suspend:** immediate access denial (`suspended`), end date unchanged; reinstate returns to active/expired by date.

**Cancel:** terminal; future bookings cancelled, PT unaffected (separate package), QR revoked.

**Expiry:** evaluated by staff dashboard query + retention job (WF-10): `active/frozen` rows with `ends_on < org-today` transition to `expired` with event; QR/booking checks *also* compare dates directly, so a not-yet-swept row still denies correctly (defence in depth).

## WF-06 — QR check-in & access decision

**Actors:** any scanner (front_desk, manager, trainer for own sessions, self-scan station); member presents QR.

**Happy path**
1. Member opens portal QR (fresh token issued/rotated per §Architecture 8.1; token hash stored, raw token only in the QR payload).
2. Scan submits token → service verifies signature/expiry/hash match + org → resolves member + current membership → decision:
   - allow iff member active **and** membership `active` **and** `starts_on ≤ today ≤ ends_on` **and** branch allowed (home branch or any-branch per plan/setting).
   - else deny with reason (`frozen/suspended/expired/not_started/inactive/wrong_branch/unknown_or_expired_token`).
3. Insert `attendance_checkins` with `idempotency_key` (token-hash + org-minute bucket or client-generated UUID for manual entry). Duplicate within window → return the original decision, no second row (`UQ(org, idempotency_key)`).
4. Allowed check-in updates `qr_credentials.last_used_at`; denials are visible to staff immediately with reason.

**Edges:** screenshot reuse after expiry → denied `unknown_or_expired_token`, prompt re-display; sharing inside validity window → second person gets duplicate/allowed-attempt visibility (risk R-SEC-02 — short expiry + staff photo-less flagging is the demo mitigation, **Q5** offline would worsen this and needs redesign); member with PT-only access scanning for a class — check-in policy setting decides (demo: membership required for entry, PT shown as warning); revoked credential → deny + staff prompt to reissue; clock/timezone — all comparisons in org timezone, storage UTC.

**Manual check-in:** permission-gated search-and-confirm (dead phone), reason optional, `scanned_by` set, audit `attendance.manual_checkin`. Never available to members for themselves.

## WF-07 — Class booking, capacity, waitlist, cancellation, no-show

**Actors:** member (own), front_desk/manager (on behalf / force), trainer (own roster).

**Book (confirmed path)**
1. Validate: session `scheduled`, future, member active + membership active, no live booking for same session (partial-unique backstop).
2. Atomically: count confirmed < capacity? → insert `confirmed`; else → insert `waitlisted` with FIFO order = `created_at` (tie-break by id). Update `booked_count_cache` in the same transaction for confirmed inserts.
3. Race safety: two staff booking the last seat concurrently → one wins `confirmed`, the other is re-evaluated to `waitlisted` (conditional insert + recount inside the transaction; never oversell). This race is a Phase 5 automated test.

**Cancel:** `confirmed|waitlisted → cancelled` (status_changed_at set; late-cancel inside **4 hours** before start is recorded as late — owner-confirmed demo default, 16 Dec 2026; no financial penalty in demo, repeated late/no-show feeds retention/staff follow-up). If a confirmed seat freed: promote earliest `waitlisted` member who is *still eligible* (active membership etc.) in the same transaction — skip-and-keep-order for ineligible members (they remain waitlisted, next eligible promotes; ineligible entries flagged to staff). Notify promoted member in-app (`notifications` + task), audit `booking.waitlist_promoted`.

**Attend/no-show:** trainer/staff sets `attended|no_show` after session time; no-show frees nothing retroactively (session already started) but feeds retention/occupancy reports.

**Edges:** booking for a frozen/expired member → denied (staff force requires `bookings.force` + reason); session cancelled → all live bookings cancelled + members notified; capacity reduced below booked count → overbooking locked (no promotion until under capacity), existing bookings stand; member double-booked overlapping session times → warning only in v1 (policy **Q4**).

## WF-08 — PT package sale, session delivery, credit integrity

**Actors:** front_desk/manager/finance sell; trainer deliver; member views.

**Sale:** record purpose=`pt_package` payment (WF-04 pending) → on verify: create `pt_packages(active)` + `pt_credit_ledger(grant, +total)`, atomic with verification.

**Deliver/complete session:** trainer (assigned or package trainer) + session scheduled → complete: insert/update `pt_sessions(completed, credits_charged=1 default)` + `pt_credit_ledger(session_spend, −1)` atomically after checking derived balance > 0, package `active`, today within validity, trainer eligible. Insufficient balance/expiry → hard error, no partial writes.

**Cancel/no-show:** no spend; cancellation of a *completed* session requires manager reversal ledger row (`reversal`, +credits) with reason — never edit the spend.

**Adjustments:** `pt.adjust_credits` manager+ only, reason required, ledger `adjustment` with before/after balance in audit.

**Expiry:** package past `valid_until` → `expired`; remaining balance shown as expired liability in reports (WF-13), spend blocked. Extension = new ledger grant + validity change event (audited), not silent row edits.

**Trainer access edge:** completing a session for a member not assigned and not the package trainer → denied by scope resolver even if the trainer guesses ids (matrix §2).

## WF-09 — Assessment recording & progress

**Actors:** trainer (assigned)/manager record; member + permitted trainer view. Create assessment for member (scope-checked) → optional file upload via storage interface → member sees trend in portal. **Edges:** editing another trainer's assessment → manager or original recorder only; backdating beyond setting (default 7 days) → manager+; photo of member A attached to B prevented by service resolving member from assessment scope, never client-supplied member ids on file rows alone. Audit field-level changes (§Matrix 7).

## WF-10 — Retention evaluation (explained rules)

**Actors:** system job (local script/on-demand button; Cron in Phase 11) writes; manager/front_desk act; trainer sees own clients' flags.

**Rules (defaults; all thresholds org settings, FR-RET-04)**

| rule_code | Condition (observed facts stored) | Default threshold |
|---|---|---|
| `expiring_soon` | active membership `ends_on` within N days | 14 days |
| `dormant` | no `allowed` check-in for ≥ N days (and membership active) | 21 days |
| `freeze_ending` | frozen, freeze/end within N days | 7 days |
| `pt_expiring_unused` | PT package active, credits > 0, `valid_until` within N days | 14 days |
| `payment_pending_stale` | own/member-branch `pending_verification` older than N (flag on member + task to desk) | 2 days |

**Evaluation:** for each member × rule compute facts → upsert flag: if an open/acknowledged flag exists for (member, rule) update facts/evaluated_at (partial-unique makes this safe); if condition cleared → auto-`resolved` with fact snapshot; else create `open` flag + staff task + (trainer task if assigned). Dismiss/snooze by staff requires reason; dismissed flags stay dismissed for that evaluation window even if facts unchanged, and re-open only when facts materially change (new window) — exact window semantics locked in Phase 7 tests.

**Edges:** brand-new member (joined < threshold) exempt from `dormant`; frozen members exempt from `dormant` (they get `freeze_ending`); trainer-only members evaluated against PT facts. **Every flag UI shows:** rule in plain language, threshold, observed facts, evaluated_at — no score numbers without explanation (FR-RET-02).

## WF-11 — Equipment fault → maintenance ticket

Any staff member reports (equipment select or free branch issue) → ticket `open` (+ set equipment `out_of_service` if marked unusable) → manager assigns → `in_progress` → `resolved` (equipment back `in_service` if applicable) or `out_of_service` retained. Ageing tickets surface in ops view/reports. Member reporting is out of v1 scope (matrix note 15).

## WF-12 — Retail sale & stock integrity

**Sell:** product + qty + optional member → check derived stock ≥ qty → movement(`sale`, −qty) + payment record (`purpose=retail`, pending→verified per WF-04 when money is taken at desk: demo allows record+verify in two steps by authorised roles; composite desk flow must still pass through the pending state internally unless same-action verify permission + audit explicitly allows one-step — **decision point Phase 8**, documented either way). **Restock/adjust/damage:** movement with reason; adjustments permission-gated. Balance < 0 impossible by transactional check + tests; `CHECK` alone cannot express running balance (noted in schema doc).

## WF-13 — Reporting definitions (normative)

All ranges are org-timezone calendar dates; money summed in minor units per currency (never summed across currencies — group by `currency_code`).

| Report | Definition |
|---|---|
| Revenue (verified) | `SUM(payment_records.amount_minor) WHERE status='verified'` grouped by `verified_at` date/branch/method/currency, **minus** reversals (`payment_reversals` by occurred_at). Pending/rejected excluded, shown in a separate pending panel. |
| Pending ageing | `pending_verification` rows by `recorded_at` age buckets (<1d, 1–2d, >2d). |
| Expiries pipeline | Memberships by `lifecycle_status` × `ends_on` bucket (past due-unexpired, ≤7d, ≤30d). |
| Attendance | `allowed` check-ins by branch/day/hour-of-day (org tz); denials by reason separately. |
| Class occupancy | Per session: confirmed/capacity, waitlist length; aggregates by class type/week. |
| PT liability | Σ derived balances of active packages; expired-unused credits by package age. |
| Retention ops | Flags by rule/status/age; tasks open/overdue. |
| Equipment ops | Tickets by status/age, equipment out-of-service count per branch. |
| Lead funnel | Leads by status/source/week; conversion rate = converted ÷ created in period (created_at cohorts). |

Exports apply identical filters/definitions and record `report.exported` audit (type, filters, rows).

## WF-14 — Staff onboarding, role/branch changes, deactivation

Owner/manager workflow: create user (Better Auth credential flow) → staff profile → assign roles (+branch scope) + branch assignments → active immediately. Role/branch changes audited (`roles.assigned`). Deactivation: `is_active=0`, sessions die next request, open tasks reassigned (manager prompted), historical audit/ledger authorship preserved (FK RESTRICT). Reactivation restores grants as previously assigned. A trainer deactivation also suspends their future sessions (manager notified to reassign) — existing completed history untouched.

## WF-15 — Sensitive adjustments & audit review

Any service performing Matrix §7 actions writes audit in the same transaction. Managers/owner review audit filtered by branch/actor/member/date; finance reviews payment actions org-wide. There is no UI or API to edit/delete audit rows. If a business correction is needed, it is a new compensating workflow (reversal/event/adjustment) referencing the original — the audit trail then tells the whole story.

## Cross-workflow invariants (test checklist)

1. No unverified payment activates membership, grants PT credits, decrements stock as a *sale*, or appears in revenue.
2. No frozen/suspended/expired/inactive member passes QR check-in or holds a *confirmed* future booking without an audited force override.
3. Capacity is never exceeded by confirmed bookings, including concurrent attempts.
4. PT balance and retail stock never go negative through any single or concurrent operation.
5. Retention flags always carry rule + threshold + facts; re-evaluation never duplicates open flags.
6. Every money/time/credit/stock mutation has a same-transaction ledger/audit explanation with actor + reason where required.
