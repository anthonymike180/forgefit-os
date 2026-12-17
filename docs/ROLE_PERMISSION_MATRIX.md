# ForgeFit OS — Role & Permission Matrix

| Field | Value |
|---|---|
| Document | `docs/ROLE_PERMISSION_MATRIX.md` |
| Version | 0.1 — Draft for review |
| Date | 16 December 2026 |
| Enforcement | **Server-side, always.** This matrix is implemented in services/repositories (`requirePermission` + scope resolvers in `SOFTWARE_ARCHITECTURE.md` §7). Hiding a button is cosmetic and never a control. |
| Companions | `PRD.md` §4/§6.13, `DATABASE_DESIGN.md` §4.1, `BUSINESS_WORKFLOWS.md` |

---

## 1. Roles

| Code | Display name | Who | Scope character |
|---|---|---|---|
| `org_owner` | Organisation Owner / Super Admin | Gym owner | Organisation-wide (all branches) |
| `branch_manager` | Branch Manager | Runs a branch | Assigned branch(es) |
| `front_desk` | Front Desk | Reception | Assigned branch(es) |
| `trainer` | Trainer | Coach (also a staff user, usually with `trainer_profiles` row) | Assigned branch(es) + **assigned clients only** for member data |
| `finance` | Finance Officer / Admin | Bookkeeping | Organisation-wide for finance views (or branch-scoped variant per §3 note) |
| `member` | Member | Gym customer | **Own records only** |

A user may hold multiple roles (e.g. `branch_manager` + `finance` in a small demo gym), each optionally branch-scoped (`user_roles.branch_id`; NULL = org-wide). Effective access = union of grants, intersected with branch assignments and record scopes below. **Deny wins implicitly:** anything not granted is denied.

## 2. Scope rules (apply on top of every grant)

| Scope | Rule |
|---|---|
| **Organisation** | Every query/action is bound to one `organisation_id` from the principal's grant — never from client input. Cross-org ids in URLs/payloads are `NOT_FOUND`. |
| **Branch** | Branch-operational actions (check-in, bookings for a session, equipment, retail, branch reports) require the target `branch_id` ∈ principal's `branch_assignments` (or an org-wide role). |
| **Self (member)** | Member principal ⇒ `member_id` must equal their own member profile. Enforced in repositories (`WHERE member_id = :self`), not by filtering results afterwards. |
| **Assigned clients (trainer)** | Trainer access to a member's profile/assessments/PT records requires an open `trainer_assignments` row (or delivering/scheduled PT with that member, or an explicit `member.read_assigned` grant evaluated by the service). Roster access covers own sessions only. |
| **Segregation of duties** | Payment verifier ≠ recorder: same-user verification is **hard-blocked** and requires `payment.verify_override` (org_owner only) + reason + audit. **Q2 resolved by owner CONFIRM (16 Dec 2026).** |

## 3. Permission catalogue

Permission = `resource.action`. Services check these strings; roles merely bundle them.

```text
org.settings.read / org.settings.write        branches.manage
users.read / users.create / users.deactivate  roles.assign
leads.read / leads.create / leads.update / leads.convert / leads.delete
members.read / members.create / members.update / members.deactivate
plans.read / plans.write
memberships.read / memberships.freeze / memberships.unfreeze
memberships.extend / memberships.suspend / memberships.cancel / memberships.adjust_dates
payments.read / payments.record / payments.verify / payments.reject
payments.void / payments.export               receipts.read / receipts.reissue
attendance.checkin / attendance.manual_checkin / attendance.read
qr.issue / qr.revoke
classes.read / classes.write / bookings.read / bookings.create / bookings.cancel
bookings.force (staff override, audited)
trainers.read / trainers.write                pt.read / pt.sell / pt.deliver / pt.adjust_credits
assessments.read / assessments.write          assessments.read_assigned
equipment.read / equipment.write              tickets.read / tickets.write
retail.read / retail.write / inventory.adjust
retention.read / retention.evaluate / retention.dismiss
tasks.read / tasks.write
reports.read_org / reports.read_branch / reports.export
audit.read                                    settings.retention_write (= org.settings.write on retention keys)
```

## 4. The matrix

Legend: **✓** granted · **✓B** granted within assigned branch(es) · **✓A** granted for assigned clients / own sessions only · **✓S** granted, own records only · **—** denied · **(O)** org owner only in practice (grantable but seeded only to owner).

| Permission | org_owner | branch_manager | front_desk | trainer | finance | member |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| `org.settings.read` | ✓ | ✓B | — | — | ✓ | — |
| `org.settings.write` (incl. retention thresholds, payment methods, receipt prefix) | ✓ | — | — | — | — | — |
| `branches.manage` | ✓ | — | — | — | — | — |
| `users.read` (staff list) | ✓ | ✓B | — | — | ✓ | — |
| `users.create` / `users.deactivate` | ✓ | ✓B¹ | — | — | — | — |
| `roles.assign` | ✓ | — | — | — | — | — |
| `leads.read` | ✓ | ✓B | ✓B | — | — | — |
| `leads.create` / `leads.update` | ✓ | ✓B | ✓B | — | — | — |
| `leads.convert` | ✓ | ✓B | ✓B | — | — | — |
| `leads.delete` (mark lost w/ reason; hard delete none) | ✓ | ✓B | ✓B | — | — | — |
| `members.read` (staff view) | ✓ | ✓B | ✓B | ✓A | ✓ | — |
| `members.create` | ✓ | ✓B | ✓B | — | — | — |
| `members.update` (contact/profile) | ✓ | ✓B | ✓B | ✓A² | — | ✓S² |
| `members.deactivate` / reactivate | ✓ | ✓B | — | — | — | — |
| `plans.read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓S³ |
| `plans.write` | ✓ | ✓B⁴ | — | — | — | — |
| `memberships.read` | ✓ | ✓B | ✓B | ✓A | ✓ | ✓S |
| `memberships.freeze` / `.unfreeze` | ✓ | ✓B | —⁵ | — | — | request only⁵ |
| `memberships.extend` / `.adjust_dates` | ✓ | ✓B (reason req.) | — | — | — | — |
| `memberships.suspend` / `.cancel` | ✓ | ✓B | — | — | — | — |
| `payments.read` | ✓ | ✓B | ✓B⁶ | —⁷ | ✓ | ✓S |
| `payments.record` | ✓ | ✓B | ✓B | — | ✓ | — |
| `payments.verify` / `.reject` | ✓ | ✓B | — | — | ✓ | — |
| `payments.verify_override` (self-verify) | ✓(O) | — | — | — | — | — |
| `payments.void` (post-verification reversal) | ✓ | —⁸ | — | — | ✓⁸ | — |
| `payments.export` | ✓ | ✓B | — | — | ✓ | — |
| `receipts.read` / `.reissue` | ✓ | ✓B | ✓B | — | ✓ | ✓S (read own) |
| `attendance.checkin` (scan) | ✓ | ✓B | ✓B | ✓B⁹ | — | — |
| `attendance.manual_checkin` (search-based) | ✓ | ✓B | ✓B | — | — | — |
| `attendance.read` | ✓ | ✓B | ✓B | ✓A¹⁰ | — | ✓S (own history) |
| `qr.issue` / `qr.revoke` (on behalf) | ✓ | ✓B | ✓B | — | — | ✓S (own re-display/rotate) |
| `classes.read` (schedule) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `classes.write` (types/sessions) | ✓ | ✓B | — | —¹¹ | — | — |
| `bookings.read` (rosters) | ✓ | ✓B | ✓B | ✓A (own sessions) | — | ✓S |
| `bookings.create` / `.cancel` (own) | via staff | ✓B | ✓B (on behalf) | ✓A¹² | — | ✓S |
| `bookings.force` (override capacity/state, audited) | ✓ | ✓B | — | — | — | — |
| `trainers.read` | ✓ | ✓B | ✓ | ✓ | ✓ | ✓ (directory view) |
| `trainers.write` | ✓ | ✓B | — | ✓S¹³ | — | — |
| `pt.read` | ✓ | ✓B | ✓B¹⁴ | ✓A | ✓ | ✓S |
| `pt.sell` (record package sale payment → pending) | ✓ | ✓B | ✓B | — | ✓ | — |
| `pt.deliver` (complete session, spend credit) | ✓ | ✓B | — | ✓A | — | — |
| `pt.adjust_credits` (manual ±, reason req.) | ✓ | ✓B | — | — | — | — |
| `assessments.read` (full member history) | ✓ | ✓B | — | ✓A | — | ✓S |
| `assessments.read_assigned` | ✓ | ✓B | — | ✓A | — | — |
| `assessments.write` | ✓ | ✓B | — | ✓A | — | — |
| `equipment.read` / `.write` | ✓ | ✓B | ✓B (read; report-only write via tickets) | ✓B (report) | — | — |
| `tickets.read` / `.write` | ✓ | ✓B | ✓B | ✓B | — | —¹⁵ |
| `retail.read` | ✓ | ✓B | ✓B | — | ✓ | — |
| `retail.write` (products/prices) | ✓ | ✓B | — | — | ✓ | — |
| `inventory.adjust` (restock/damage/adjust, reason req.) | ✓ | ✓B | — | — | ✓ | — |
| `retention.read` | ✓ | ✓B | ✓B (branch list) | ✓A¹⁶ | — | — |
| `retention.evaluate` (manual run) | ✓ | ✓B | — | — | — | — |
| `retention.dismiss` (reason req.) | ✓ | ✓B | — | — | — | — |
| `tasks.read` / `.write` | ✓ | ✓B | ✓B (own/branch) | ✓A (own) | — | — |
| `reports.read_branch` | ✓ | ✓B | — | — | ✓ | — |
| `reports.read_org` | ✓ | — | — | — | ✓ | — |
| `reports.export` | ✓ | ✓B (branch-scoped) | — | — | ✓ | — |
| `audit.read` | ✓ | ✓B¹⁷ | — | — | ✓¹⁷ | — |

**Notes**

1. Branch managers may create/deactivate *non-owner* users in their branches; role assignment itself remains owner-only.
2. Trainers may update only operational fields of assigned clients (not identity/legal fields); members update only their own contact fields — enforced field-level in services, not just screen-level.
3. Members see plans available to them (active plans), not internal cost/pricing strategy fields (none exist on plans).
4. Branch managers may create branch-scoped plans; org-wide plans are owner-created. Seeded demo keeps this simple: owner defines plans, managers activate/schedule.
5. Front desk *requests* a freeze (creates a task); approval/execution is manager+. Members likewise request; PRD FR-PORT-02. Direct execution permissions as tabled.
6. Front-desk payment visibility is limited to payments they recorded / branch today's list (repository-scoped), not org-wide finance history.
7. Trainers see PT package *payment status* via `pt.read`, never general payment history.
8. Void/refund after verification: finance executes, manager approves the task/reason in demo flow; neither alone both approves and executes in the seeded workflow (WF-04).
9. Trainers may scan clients in for their sessions at their branch.
10. Trainer attendance view = own session rosters + assigned clients' recency (for PT context), not branch-wide attendance lists.
11. Trainers may propose sessions (task/request); publishing is manager+.
12. Trainers book PT clients into own sessions; class bookings for self-as-member use the member scope if they also hold `member`.
13. Trainers edit own display profile only.
14. Front desk sees package existence/credits for check-in context, not pricing/finance detail.
15. Members may *report* equipment faults in v1? Default demo: no — staff-only reporting keeps the ticket queue trustworthy. Revisit if the owner wants member fault reports (would add `tickets.create_member`).
16. Trainers see retention flags only for assigned clients, as tasks.
17. Branch manager audit view is branch-scoped; finance audit view covers payment/audit-relevant actions org-wide. Nobody (including owner via UI) can edit/delete audit rows.

## 5. Member portal permissions (summary)

Members (`✓S` above) may: view own membership/payments/receipts/attendance history; display/rotate own QR; book/cancel own class bookings (within policy); view own PT packages/credits/sessions; view own assessments; update own contact fields; request freeze/renewal contact. Members may **never**: read other members' records, verify payments, adjust dates/credits/stock, see audit/reports beyond own receipts, or enumerate rosters beyond “places remaining / your position.”

## 6. Enforcement mechanics (implementation contract)

1. Every service entry point resolves the principal (Better Auth session → active user → profile) and calls `requirePermission(resource.action)` **before** any repository query.
2. Scope predicates (`organisation_id`, `branch_id ∈ assignments`, `member_id = self`, `trainer assignment exists`) are pushed into repository query builders. In-memory filtering after fetching is a defect.
3. ID-based access always goes through a scoped fetch (`getMembershipInScope(id)`) — a valid UUID from another branch/org returns `NOT_FOUND`, preventing IDOR probing from distinguishing “exists but forbidden.”
4. Overrides (`bookings.force`, `payments.verify_override`, manual check-in) require their own permission, a reason, and an audit row — there are no silent superuser shortcuts in services.
5. Denials are returned as structured errors and, for security-relevant attempts (wrong-scope member access, self-verification), written to the audit log as `access.denied` events (rate-limited by design in Phase 10 review).

## 7. Audit catalogue (minimum)

| Action string pattern | Trigger | Before/after captured |
|---|---|---|
| `payment.recorded`, `payment.verified`, `payment.rejected`, `payment.voided`, `payment.verified_self_override` | FR-PAY flows | Status, amount, method, member |
| `membership.frozen/unfrozen/extended/suspended/cancelled/adjusted`, `membership.renewed` | Lifecycle services | `ends_on`, status, freeze days used |
| `member.created/converted/deactivated/reactivated`, `lead.converted/lost` | CRM | Status transitions |
| `attendance.manual_checkin`, `attendance.denied` (staff-side anomalies), `qr.revoked/rotated` | Access flows | Decision/reason, branch |
| `booking.forced`, `booking.waitlist_promoted` (system actor = service) | WF-07 | Session, member, positions |
| `pt.credits_adjusted`, `pt.session_completed/cancelled` (credit impact) | WF-08 | Delta, package balance before/after |
| `assessment.created/updated` | FR-ASS | Changed fields (values redacted in log? — store field names + hashes in demo; values stay in the assessment row) |
| `inventory.adjusted`, `ticket.status_changed` | FR-OPS | Delta/resulting balance, status |
| `retention.dismissed/evaluated` (summary counts), `settings.updated`, `roles.assigned`, `user.deactivated` | Admin/governance | Key/role/status transitions |
| `report.exported` | FR-REP-03 | Report type, filters, row count |
| `access.denied` | §6.5 | Attempted resource/action |

## 8. Seeded demo accounts (fictional)

Seed creates one user per role below (Phase 1 seed script prints credentials locally; passwords are fictional demo values, hashed, and **must be rotated before any real deployment**):

| Demo user | Roles | Branch |
|---|---|---|
| `owner@forgefit.demo` | `org_owner` | all |
| `manager@forgefit.demo` | `branch_manager` | Main branch |
| `frontdesk@forgefit.demo` | `front_desk` | Main branch |
| `trainer@forgefit.demo` | `trainer` (+ trainer profile) | Main branch |
| `finance@forgefit.demo` | `finance` | org-wide (finance) |
| `member@forgefit.demo` (+ 20+ seeded members, portal-active subset) | `member` | home branch Main |

## 9. Open permission questions

- **Q2 (segregation): RESOLVED 16 Dec 2026 — hard-block self-verification for everyone except owner-override.**
- Should `finance` be org-wide by default, or branch-scoped like managers? (Demo seeds org-wide finance; matrix supports either via `user_roles.branch_id`.)
- Member equipment fault reporting (note 15) and member-visible class rosters: currently denied/minimal — owner preference?
