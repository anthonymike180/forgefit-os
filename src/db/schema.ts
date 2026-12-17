import { sql } from "drizzle-orm";
import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

/* Better Auth core tables (library-owned shape).
   Timestamp columns use BA's timestamp_ms mode so the Drizzle adapter
   round-trips JS Dates exactly as the adapter expects. */
export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("emailVerified", { mode: "boolean" })
    .default(false)
    .notNull(),
  image: text("image"),
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .default(sql`(cast(unixepoch('subsec') * 1000 as integer))`)
    .notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp_ms" })
    .default(sql`(cast(unixepoch('subsec') * 1000 as integer))`)
    .notNull(),
});

export const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  expiresAt: integer("expiresAt", { mode: "timestamp_ms" }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .default(sql`(cast(unixepoch('subsec') * 1000 as integer))`)
    .notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp_ms" })
    .default(sql`(cast(unixepoch('subsec') * 1000 as integer))`)
    .notNull(),
  ipAddress: text("ipAddress"),
  userAgent: text("userAgent"),
  userId: text("userId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("accountId").notNull(),
  providerId: text("providerId").notNull(),
  userId: text("userId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("accessToken"),
  refreshToken: text("refreshToken"),
  idToken: text("idToken"),
  accessTokenExpiresAt: integer("accessTokenExpiresAt", {
    mode: "timestamp_ms",
  }),
  refreshTokenExpiresAt: integer("refreshTokenExpiresAt", {
    mode: "timestamp_ms",
  }),
  scope: text("scope"),
  password: text("password"),
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .default(sql`(cast(unixepoch('subsec') * 1000 as integer))`)
    .notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp_ms" })
    .default(sql`(cast(unixepoch('subsec') * 1000 as integer))`)
    .notNull(),
});

export const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: integer("expiresAt", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("createdAt", { mode: "timestamp_ms" })
    .default(sql`(cast(unixepoch('subsec') * 1000 as integer))`)
    .notNull(),
  updatedAt: integer("updatedAt", { mode: "timestamp_ms" })
    .default(sql`(cast(unixepoch('subsec') * 1000 as integer))`)
    .notNull(),
});

/* ---- ForgeFit domain tables (see docs/DATABASE_DESIGN.md) ---- */

const orgId = () =>
  text("organisation_id")
    .notNull()
    .references(() => organisations.id, { onDelete: "restrict" });
const branchId = () =>
  text("branch_id")
    .notNull()
    .references(() => branches.id, { onDelete: "restrict" });

export const organisations = sqliteTable("organisations", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  timezone: text("timezone").notNull().default("Africa/Lagos"),
  baseCurrency: text("base_currency").notNull().default("NGN"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const branches = sqliteTable(
  "branches",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    name: text("name").notNull(),
    code: text("code").notNull(),
    address: text("address"),
    status: text("status").notNull().default("active"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("uq_branches_org_code").on(t.organisationId, t.code),
    index("idx_branches_org_status").on(t.organisationId, t.status),
  ],
);

export const staffProfiles = sqliteTable(
  "staff_profiles",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: "restrict" }),
    phone: text("phone"),
    jobTitle: text("job_title"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("idx_staff_org_active").on(t.organisationId, t.isActive)],
);

export const roles = sqliteTable(
  "roles",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    code: text("code").notNull(),
    name: text("name").notNull(),
  },
  (t) => [uniqueIndex("uq_roles_org_code").on(t.organisationId, t.code)],
);

export const userRoles = sqliteTable(
  "user_roles",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    roleId: text("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "restrict" }),
    branchId: text("branch_id").references(() => branches.id, {
      onDelete: "restrict",
    }),
    grantedBy: text("granted_by").references(() => user.id),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    index("idx_user_roles_user").on(t.userId),
    index("idx_user_roles_branch").on(t.branchId),
  ],
);

export const branchAssignments = sqliteTable(
  "branch_assignments",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    branchId: branchId(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    uniqueIndex("uq_branch_assignments_user_branch").on(t.userId, t.branchId),
    index("idx_branch_assignments_branch").on(t.branchId),
  ],
);

export const leads = sqliteTable(
  "leads",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    branchId: branchId(),
    fullName: text("full_name").notNull(),
    phone: text("phone").notNull(),
    email: text("email"),
    source: text("source").notNull().default("walk_in"),
    interestedIn: text("interested_in"),
    status: text("status").notNull().default("new"),
    ownerUserId: text("owner_user_id").references(() => user.id),
    nextFollowUpAt: text("next_follow_up_at"),
    lostReason: text("lost_reason"),
    convertedMemberId: text("converted_member_id"),
    consentFollowUp: integer("consent_follow_up", { mode: "boolean" })
      .notNull()
      .default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    index("idx_leads_branch_status").on(t.branchId, t.status),
    index("idx_leads_org_phone").on(t.organisationId, t.phone),
    index("idx_leads_follow_up").on(t.nextFollowUpAt),
    uniqueIndex("uq_leads_converted_member")
      .on(t.convertedMemberId)
      .where(sql`${t.convertedMemberId} IS NOT NULL`),
  ],
);

export const leadActivities = sqliteTable(
  "lead_activities",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    leadId: text("lead_id")
      .notNull()
      .references(() => leads.id, { onDelete: "restrict" }),
    type: text("type").notNull(),
    outcome: text("outcome"),
    notes: text("notes"),
    performedBy: text("performed_by")
      .notNull()
      .references(() => user.id),
    occurredAt: text("occurred_at").notNull(),
  },
  (t) => [index("idx_lead_activities_lead_time").on(t.leadId, t.occurredAt)],
);

export const members = sqliteTable(
  "members",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    homeBranchId: text("home_branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "restrict" }),
    userId: text("user_id").references(() => user.id, {
      onDelete: "restrict",
    }),
    memberCode: text("member_code").notNull(),
    fullName: text("full_name").notNull(),
    phone: text("phone").notNull(),
    email: text("email"),
    dateOfBirth: text("date_of_birth"),
    emergencyContactName: text("emergency_contact_name"),
    emergencyContactPhone: text("emergency_contact_phone"),
    joinedOn: text("joined_on").notNull(),
    status: text("status").notNull().default("active"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("uq_members_org_code").on(t.organisationId, t.memberCode),
    uniqueIndex("uq_members_user")
      .on(t.userId)
      .where(sql`${t.userId} IS NOT NULL`),
    index("idx_members_org_status").on(t.organisationId, t.status),
    index("idx_members_org_phone").on(t.organisationId, t.phone),
    index("idx_members_home_branch").on(t.homeBranchId, t.status),
  ],
);

export const membershipPlans = sqliteTable(
  "membership_plans",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    branchId: text("branch_id").references(() => branches.id),
    name: text("name").notNull(),
    durationDays: integer("duration_days").notNull(),
    priceMinor: integer("price_minor").notNull(),
    currencyCode: text("currency_code").notNull().default("NGN"),
    freezeAllowanceDays: integer("freeze_allowance_days").notNull().default(0),
    includesClasses: integer("includes_classes", { mode: "boolean" })
      .notNull()
      .default(true),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("idx_plans_org_active").on(t.organisationId, t.isActive)],
);

export const memberMemberships = sqliteTable(
  "member_memberships",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "restrict" }),
    planId: text("plan_id")
      .notNull()
      .references(() => membershipPlans.id),
    branchId: branchId(),
    planNameSnapshot: text("plan_name_snapshot").notNull(),
    durationDaysSnapshot: integer("duration_days_snapshot").notNull(),
    priceMinorSnapshot: integer("price_minor_snapshot").notNull(),
    currencyCode: text("currency_code").notNull().default("NGN"),
    startsOn: text("starts_on").notNull(),
    endsOn: text("ends_on").notNull(),
    lifecycleStatus: text("lifecycle_status").notNull().default("pending_payment"),
    freezeDaysUsed: integer("freeze_days_used").notNull().default(0),
    sourcePaymentId: text("source_payment_id"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    index("idx_memberships_member_status").on(t.memberId, t.lifecycleStatus),
    index("idx_memberships_ends_on").on(t.endsOn),
    index("idx_memberships_branch_status").on(t.branchId, t.lifecycleStatus),
    uniqueIndex("uq_memberships_one_live_per_member")
      .on(t.memberId)
      .where(
        sql`${t.lifecycleStatus} IN ('active','frozen','suspended','pending_payment')`,
      ),
  ],
);

export const membershipEvents = sqliteTable(
  "membership_events",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    memberMembershipId: text("member_membership_id")
      .notNull()
      .references(() => memberMemberships.id, { onDelete: "restrict" }),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id),
    type: text("type").notNull(),
    deltaDays: integer("delta_days").notNull().default(0),
    beforeEndsOn: text("before_ends_on"),
    afterEndsOn: text("after_ends_on"),
    reason: text("reason").notNull(),
    performedBy: text("performed_by")
      .notNull()
      .references(() => user.id),
    relatedPaymentId: text("related_payment_id"),
    occurredAt: text("occurred_at").notNull(),
  },
  (t) => [
    index("idx_membership_events_membership").on(
      t.memberMembershipId,
      t.occurredAt,
    ),
    index("idx_membership_events_member").on(t.memberId, t.occurredAt),
  ],
);

export const paymentRecords = sqliteTable(
  "payment_records",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    branchId: branchId(),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "restrict" }),
    memberMembershipId: text("member_membership_id").references(
      () => memberMemberships.id,
    ),
    /* Demo flow link columns: what a verified payment activates. */
    planId: text("plan_id").references(() => membershipPlans.id),
    ptPackageId: text("pt_package_id"),
    retailProductId: text("retail_product_id"),
    retailQty: integer("retail_qty"),
    purpose: text("purpose").notNull().default("membership"),
    method: text("method").notNull().default("cash"),
    amountMinor: integer("amount_minor").notNull(),
    currencyCode: text("currency_code").notNull().default("NGN"),
    status: text("status").notNull().default("pending_verification"),
    recordedBy: text("recorded_by")
      .notNull()
      .references(() => user.id),
    recordedAt: text("recorded_at").notNull(),
    verifiedBy: text("verified_by").references(() => user.id),
    verifiedAt: text("verified_at"),
    rejectedReason: text("rejected_reason"),
    externalReference: text("external_reference"),
    proofNote: text("proof_note"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    index("idx_payments_branch_status").on(t.branchId, t.status, t.recordedAt),
    index("idx_payments_member_status").on(t.memberId, t.status),
    index("idx_payments_verified_at").on(t.verifiedAt),
  ],
);

export const receipts = sqliteTable(
  "receipts",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    paymentId: text("payment_id")
      .notNull()
      .unique()
      .references(() => paymentRecords.id, { onDelete: "restrict" }),
    receiptNumber: text("receipt_number").notNull(),
    issuedBy: text("issued_by")
      .notNull()
      .references(() => user.id),
    issuedAt: text("issued_at").notNull(),
    isVoid: integer("is_void", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [
    uniqueIndex("uq_receipts_org_number").on(
      t.organisationId,
      t.receiptNumber,
    ),
  ],
);

export const paymentReversals = sqliteTable(
  "payment_reversals",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    paymentId: text("payment_id")
      .notNull()
      .references(() => paymentRecords.id, { onDelete: "restrict" }),
    type: text("type").notNull().default("void"),
    amountMinor: integer("amount_minor").notNull().default(0),
    reason: text("reason").notNull(),
    performedBy: text("performed_by")
      .notNull()
      .references(() => user.id),
    occurredAt: text("occurred_at").notNull(),
  },
  (t) => [index("idx_payment_reversals_payment").on(t.paymentId, t.occurredAt)],
);

export const qrCredentials = sqliteTable(
  "qr_credentials",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "restrict" }),
    tokenHash: text("token_hash").notNull().unique(),
    issuedAt: text("issued_at").notNull(),
    expiresAt: text("expires_at").notNull(),
    revokedAt: text("revoked_at"),
    lastUsedAt: text("last_used_at"),
  },
  (t) => [index("idx_qr_member_expiry").on(t.memberId, t.expiresAt)],
);

export const attendanceCheckins = sqliteTable(
  "attendance_checkins",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    branchId: branchId(),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "restrict" }),
    membershipId: text("membership_id").references(
      () => memberMemberships.id,
    ),
    credentialId: text("credential_id").references(() => qrCredentials.id),
    decision: text("decision").notNull(),
    denialReason: text("denial_reason"),
    scannedBy: text("scanned_by").references(() => user.id),
    idempotencyKey: text("idempotency_key").notNull(),
    checkedInAt: text("checked_in_at").notNull(),
  },
  (t) => [
    uniqueIndex("uq_attendance_idempotency").on(
      t.organisationId,
      t.idempotencyKey,
    ),
    index("idx_attendance_branch_time").on(t.branchId, t.checkedInAt),
    index("idx_attendance_member_time").on(t.memberId, t.checkedInAt),
  ],
);

export const classTypes = sqliteTable("class_types", {
  id: text("id").primaryKey(),
  organisationId: orgId(),
  name: text("name").notNull(),
  durationMinutes: integer("duration_minutes").notNull(),
  description: text("description"),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
});

export const classSessions = sqliteTable(
  "class_sessions",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    branchId: branchId(),
    classTypeId: text("class_type_id")
      .notNull()
      .references(() => classTypes.id),
    trainerId: text("trainer_id").references(() => trainerProfiles.id),
    sessionDate: text("session_date").notNull(),
    startsAt: text("starts_at").notNull(),
    endsAt: text("ends_at").notNull(),
    roomLabel: text("room_label"),
    capacity: integer("capacity").notNull(),
    status: text("status").notNull().default("scheduled"),
    bookedCountCache: integer("booked_count_cache").notNull().default(0),
  },
  (t) => [
    index("idx_sessions_branch_date").on(
      t.branchId,
      t.sessionDate,
      t.startsAt,
    ),
    index("idx_sessions_trainer_date").on(t.trainerId, t.sessionDate),
  ],
);

export const classBookings = sqliteTable(
  "class_bookings",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    sessionId: text("session_id")
      .notNull()
      .references(() => classSessions.id, { onDelete: "restrict" }),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "restrict" }),
    branchId: branchId(),
    status: text("status").notNull().default("confirmed"),
    bookedBy: text("booked_by")
      .notNull()
      .references(() => user.id),
    createdAt: text("created_at").notNull(),
    statusChangedAt: text("status_changed_at").notNull(),
  },
  (t) => [
    uniqueIndex("uq_bookings_one_live_per_session_member")
      .on(t.sessionId, t.memberId)
      .where(sql`${t.status} IN ('confirmed','waitlisted')`),
    index("idx_bookings_session_status_time").on(
      t.sessionId,
      t.status,
      t.createdAt,
    ),
    index("idx_bookings_member_status").on(t.memberId, t.status),
  ],
);

export const trainerProfiles = sqliteTable(
  "trainer_profiles",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: "restrict" }),
    displayName: text("display_name").notNull(),
    specialisations: text("specialisations"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("idx_trainers_org_active").on(t.organisationId, t.isActive)],
);

export const trainerAssignments = sqliteTable(
  "trainer_assignments",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    trainerId: text("trainer_id")
      .notNull()
      .references(() => trainerProfiles.id, { onDelete: "restrict" }),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "restrict" }),
    assignedBy: text("assigned_by")
      .notNull()
      .references(() => user.id),
    startsAt: text("starts_at").notNull(),
    endsAt: text("ends_at"),
  },
  (t) => [
    uniqueIndex("uq_trainer_assignment_open")
      .on(t.trainerId, t.memberId)
      .where(sql`${t.endsAt} IS NULL`),
    index("idx_trainer_assignments_member").on(t.memberId),
  ],
);

export const ptPackages = sqliteTable(
  "pt_packages",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "restrict" }),
    branchId: branchId(),
    name: text("name").notNull(),
    totalCredits: integer("total_credits").notNull(),
    priceMinor: integer("price_minor").notNull(),
    currencyCode: text("currency_code").notNull().default("NGN"),
    purchasedPaymentId: text("purchased_payment_id"),
    trainerId: text("trainer_id").references(() => trainerProfiles.id),
    validFrom: text("valid_from").notNull(),
    validUntil: text("valid_until").notNull(),
    status: text("status").notNull().default("pending_payment"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    index("idx_pt_packages_member_status").on(t.memberId, t.status),
    index("idx_pt_packages_valid_until").on(t.validUntil),
  ],
);

export const ptCreditLedger = sqliteTable(
  "pt_credit_ledger",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    ptPackageId: text("pt_package_id")
      .notNull()
      .references(() => ptPackages.id, { onDelete: "restrict" }),
    delta: integer("delta").notNull(),
    type: text("type").notNull(),
    ptSessionId: text("pt_session_id"),
    reason: text("reason").notNull(),
    performedBy: text("performed_by")
      .notNull()
      .references(() => user.id),
    occurredAt: text("occurred_at").notNull(),
  },
  (t) => [index("idx_pt_ledger_package_time").on(t.ptPackageId, t.occurredAt)],
);

export const ptSessions = sqliteTable(
  "pt_sessions",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id),
    trainerId: text("trainer_id")
      .notNull()
      .references(() => trainerProfiles.id),
    ptPackageId: text("pt_package_id")
      .notNull()
      .references(() => ptPackages.id),
    scheduledAt: text("scheduled_at"),
    completedAt: text("completed_at"),
    status: text("status").notNull().default("scheduled"),
    creditsCharged: integer("credits_charged").notNull().default(0),
    notes: text("notes"),
  },
  (t) => [
    index("idx_pt_sessions_trainer_time").on(t.trainerId, t.scheduledAt),
    index("idx_pt_sessions_member_status").on(t.memberId, t.status),
  ],
);

export const assessments = sqliteTable(
  "assessments",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "restrict" }),
    trainerId: text("trainer_id").references(() => trainerProfiles.id),
    recordedBy: text("recorded_by")
      .notNull()
      .references(() => user.id),
    assessedOn: text("assessed_on").notNull(),
    weightKg: real("weight_kg"),
    bodyFatPct: real("body_fat_pct"),
    muscleMassKg: real("muscle_mass_kg"),
    notes: text("notes"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("idx_assessments_member_date").on(t.memberId, t.assessedOn)],
);

export const retentionFlags = sqliteTable(
  "retention_flags",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "restrict" }),
    ruleCode: text("rule_code").notNull(),
    thresholdValue: integer("threshold_value").notNull(),
    observedFacts: text("observed_facts").notNull(),
    status: text("status").notNull().default("open"),
    assignedTo: text("assigned_to").references(() => user.id),
    reason: text("reason"),
    evaluatedAt: text("evaluated_at").notNull(),
    resolvedAt: text("resolved_at"),
  },
  (t) => [
    uniqueIndex("uq_retention_one_open_per_member_rule")
      .on(t.memberId, t.ruleCode)
      .where(sql`${t.status} IN ('open','acknowledged')`),
    index("idx_retention_status_time").on(t.organisationId, t.status, t.evaluatedAt),
  ],
);

export const staffTasks = sqliteTable(
  "staff_tasks",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    branchId: text("branch_id").references(() => branches.id),
    memberId: text("member_id").references(() => members.id),
    leadId: text("lead_id").references(() => leads.id),
    retentionFlagId: text("retention_flag_id").references(
      () => retentionFlags.id,
    ),
    title: text("title").notNull(),
    details: text("details"),
    status: text("status").notNull().default("open"),
    assignedTo: text("assigned_to").references(() => user.id),
    dueAt: text("due_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("idx_tasks_status_due").on(t.organisationId, t.status, t.dueAt)],
);

export const notifications = sqliteTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    type: text("type").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    entityRef: text("entity_ref"),
    readAt: text("read_at"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("idx_notifications_user_unread").on(t.userId, t.readAt, t.createdAt)],
);

export const equipment = sqliteTable(
  "equipment",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    branchId: branchId(),
    name: text("name").notNull(),
    category: text("category"),
    locationLabel: text("location_label"),
    status: text("status").notNull().default("in_service"),
    purchasedOn: text("purchased_on"),
    notes: text("notes"),
  },
  (t) => [index("idx_equipment_branch_status").on(t.branchId, t.status)],
);

export const maintenanceTickets = sqliteTable(
  "maintenance_tickets",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    branchId: branchId(),
    equipmentId: text("equipment_id")
      .notNull()
      .references(() => equipment.id, { onDelete: "restrict" }),
    reportedBy: text("reported_by")
      .notNull()
      .references(() => user.id),
    issue: text("issue").notNull(),
    status: text("status").notNull().default("open"),
    priority: text("priority").notNull().default("normal"),
    resolvedAt: text("resolved_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [index("idx_tickets_branch_status").on(t.branchId, t.status, t.createdAt)],
);

export const retailProducts = sqliteTable(
  "retail_products",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    branchId: branchId(),
    sku: text("sku").notNull(),
    name: text("name").notNull(),
    priceMinor: integer("price_minor").notNull(),
    currencyCode: text("currency_code").notNull().default("NGN"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  },
  (t) => [uniqueIndex("uq_retail_branch_sku").on(t.branchId, t.sku)],
);

export const inventoryMovements = sqliteTable(
  "inventory_movements",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    branchId: branchId(),
    productId: text("product_id")
      .notNull()
      .references(() => retailProducts.id, { onDelete: "restrict" }),
    delta: integer("delta").notNull(),
    type: text("type").notNull(),
    reason: text("reason").notNull(),
    relatedPaymentId: text("related_payment_id"),
    performedBy: text("performed_by")
      .notNull()
      .references(() => user.id),
    occurredAt: text("occurred_at").notNull(),
  },
  (t) => [index("idx_inventory_product_time").on(t.productId, t.occurredAt)],
);

export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    organisationId: orgId(),
    branchId: text("branch_id").references(() => branches.id),
    actorUserId: text("actor_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    memberId: text("member_id").references(() => members.id),
    beforeJson: text("before_json"),
    afterJson: text("after_json"),
    reason: text("reason"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    index("idx_audit_org_time").on(t.organisationId, t.createdAt),
    index("idx_audit_entity").on(t.entityType, t.entityId),
    index("idx_audit_actor_time").on(t.actorUserId, t.createdAt),
    index("idx_audit_member_time").on(t.memberId, t.createdAt),
  ],
);

export const orgSettings = sqliteTable(
  "org_settings",
  {
    organisationId: text("organisation_id")
      .notNull()
      .references(() => organisations.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    value: text("value").notNull(),
    updatedBy: text("updated_by").references(() => user.id),
    updatedAt: text("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("uq_org_settings_key").on(t.organisationId, t.key),
  ],
);
