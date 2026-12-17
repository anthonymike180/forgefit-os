/**
 * ForgeFit OS demo seed — fictional data only.
 * Run after migrations: npm run db:migrate && npm run db:seed
 * All demo accounts share the local-only password printed at the end.
 * NEVER use these credentials (or this seed) with real member data.
 */
import { createClient } from "@libsql/client";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { hashPassword } from "better-auth/crypto";
import * as schema from "./schema";
import { addDays, nowIso, todayInTz } from "../lib/core";

const DEMO_PASSWORD = "ForgeFit123!";

const client = createClient({
  url: process.env.DATABASE_URL ?? "file:./local.db",
});
const db = drizzle(client, { schema });

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function main() {
  const existing = await db
    .select({ id: schema.organisations.id })
    .from(schema.organisations)
    .where(eq(schema.organisations.name, "ForgeFit Demo Gym"))
    .limit(1);
  if (existing.length > 0) {
    console.log("Demo already seeded. Delete local.db and re-run migrate+seed to reseed.");
    return;
  }

  const now = nowIso();
  const today = todayInTz();
  const orgId = id(1);
  const mainBranchId = id(2);
  const yabaBranchId = id(3);

  await db.insert(schema.organisations).values({
    id: orgId,
    name: "ForgeFit Demo Gym",
    timezone: "Africa/Lagos",
    baseCurrency: "NGN",
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(schema.branches).values([
    { id: mainBranchId, organisationId: orgId, name: "Lekki Main", code: "LEKKI", address: "12 Admiralty Way, Lekki Phase 1, Lagos", status: "active", createdAt: now, updatedAt: now },
    { id: yabaBranchId, organisationId: orgId, name: "Yaba (Demo)", code: "YABA", address: "3 Herbert Macaulay Way, Yaba, Lagos", status: "active", createdAt: now, updatedAt: now },
  ]);

  // Roles
  const roleDefs = [
    [id(10), "org_owner", "Organisation Owner"],
    [id(11), "branch_manager", "Branch Manager"],
    [id(12), "front_desk", "Front Desk"],
    [id(13), "trainer", "Trainer"],
    [id(14), "finance", "Finance Officer"],
    [id(15), "member", "Member"],
  ] as const;
  await db.insert(schema.roles).values(
    roleDefs.map(([rid, code, name]) => ({ id: rid, organisationId: orgId, code, name })),
  );
  const roleId = Object.fromEntries(roleDefs.map(([rid, code]) => [code, rid]));

  // Users (Better Auth core tables)
  const userDefs = [
    { key: "owner", id: id(20), name: "Oreoluwa Owner", email: "owner@forgefit.demo", role: "org_owner" },
    { key: "manager", id: id(21), name: "Manager Demo", email: "manager@forgefit.demo", role: "branch_manager" },
    { key: "frontdesk", id: id(22), name: "Front Desk Demo", email: "frontdesk@forgefit.demo", role: "front_desk" },
    { key: "trainer", id: id(23), name: "Coach Tunde Bello", email: "trainer@forgefit.demo", role: "trainer" },
    { key: "finance", id: id(24), name: "Finance Demo", email: "finance@forgefit.demo", role: "finance" },
    { key: "member", id: id(25), name: "Adaeze Okafor", email: "member@forgefit.demo", role: "member" },
  ];
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  for (const u of userDefs) {
    await db.insert(schema.user).values({
      id: u.id,
      name: u.name,
      email: u.email,
      emailVerified: true,
      image: null,
      createdAt: new Date(now),
      updatedAt: new Date(now),
    });
    await db.insert(schema.account).values({
      id: id(100 + Number(u.id.slice(-2))),
      accountId: u.id,
      providerId: "credential",
      userId: u.id,
      password: passwordHash,
      createdAt: new Date(now),
      updatedAt: new Date(now),
    });
    await db.insert(schema.userRoles).values({
      id: id(200 + Number(u.id.slice(-2))),
      organisationId: orgId,
      userId: u.id,
      roleId: roleId[u.role as keyof typeof roleId],
      branchId: null,
      grantedBy: userDefs[0].id,
      createdAt: now,
    });
  }
  const userId = Object.fromEntries(userDefs.map((u) => [u.key, u.id]));

  // Staff profiles + branch assignments (main branch)
  for (const u of userDefs.slice(0, 5)) {
    await db.insert(schema.staffProfiles).values({
      id: id(300 + Number(u.id.slice(-2))),
      organisationId: orgId,
      userId: u.id,
      phone: "08030000000",
      jobTitle: u.role,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
    if (u.key !== "owner" && u.key !== "finance") {
      await db.insert(schema.branchAssignments).values({
        id: id(400 + Number(u.id.slice(-2))),
        organisationId: orgId,
        userId: u.id,
        branchId: mainBranchId,
        createdAt: now,
      });
    }
  }

  // Plans (NGN minor units = kobo). Monthly 0 freeze / Quarterly 14 / Annual 30 — owner-confirmed defaults.
  const plans = [
    { id: id(50), name: "Monthly Flex", durationDays: 30, priceMinor: 3_500_000, freezeAllowanceDays: 0 },
    { id: id(51), name: "Quarterly Fit", durationDays: 90, priceMinor: 9_000_000, freezeAllowanceDays: 14 },
    { id: id(52), name: "Annual Pro", durationDays: 365, priceMinor: 30_000_000, freezeAllowanceDays: 30 },
  ];
  await db.insert(schema.membershipPlans).values(
    plans.map((p) => ({
      ...p,
      organisationId: orgId,
      branchId: mainBranchId,
      currencyCode: "NGN",
      includesClasses: true,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    })),
  );
  const planMonthly = plans[0];
  const planQuarterly = plans[1];
  const planAnnual = plans[2];

  // Members (fictional)
  const memberDefs = [
    { id: id(60), code: "FG-1001", name: "Adaeze Okafor", userKey: "member" as const, plan: planAnnual, status: "active" as const, endsIn: 60, startsAgo: 300 },
    { id: id(61), code: "FG-1002", name: "Chidi Nwosu", userKey: null, plan: planQuarterly, status: "frozen" as const, endsIn: 45, startsAgo: 40 },
    { id: id(62), code: "FG-1003", name: "Fatima Bello", userKey: null, plan: planMonthly, status: "expired" as const, endsIn: -10, startsAgo: 40 },
    { id: id(63), code: "FG-1004", name: "Segun Adeyemi", userKey: null, plan: planMonthly, status: "active" as const, endsIn: 5, startsAgo: 25 },
    { id: id(64), code: "FG-1005", name: "Ngozi Eze", userKey: null, plan: planMonthly, status: "pending_payment" as const, endsIn: 29, startsAgo: 0 },
    { id: id(65), code: "FG-1006", name: "Ibrahim Musa", userKey: null, plan: planQuarterly, status: "active" as const, endsIn: 70, startsAgo: 20 },
  ];
  for (const m of memberDefs) {
    await db.insert(schema.members).values({
      id: m.id,
      organisationId: orgId,
      homeBranchId: mainBranchId,
      userId: m.userKey ? userId[m.userKey] : null,
      memberCode: m.code,
      fullName: m.name,
      phone: "08050000000",
      email: m.userKey ? "member@forgefit.demo" : null,
      joinedOn: addDays(today, -m.startsAgo),
      status: m.status === "expired" ? "active" : "active",
      createdAt: now,
      updatedAt: now,
    });
  }

  // Six months of fictional verified payment history so dashboard charts
  // have real bars to draw. Demo seed only — live data after this is real.
  const monthDate = (monthsAgo: number, day: number) => {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - monthsAgo);
    const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, lastDay));
    return d.toISOString().slice(0, 10);
  };
  const historySpecs: { member: number; plan: (typeof plans)[number]; method: string; monthsAgo: number; day: number }[] = [
    { member: 2, plan: planMonthly, method: "cash", monthsAgo: 5, day: 3 },
    { member: 5, plan: planMonthly, method: "bank_transfer", monthsAgo: 5, day: 8 },
    { member: 3, plan: planMonthly, method: "pos_card", monthsAgo: 5, day: 14 },
    { member: 1, plan: planQuarterly, method: "bank_transfer", monthsAgo: 5, day: 21 },
    { member: 0, plan: planMonthly, method: "cash", monthsAgo: 4, day: 4 },
    { member: 2, plan: planMonthly, method: "ussd", monthsAgo: 4, day: 11 },
    { member: 5, plan: planQuarterly, method: "pos_card", monthsAgo: 4, day: 18 },
    { member: 3, plan: planMonthly, method: "bank_transfer", monthsAgo: 3, day: 6 },
    { member: 4, plan: planMonthly, method: "mobile_money", monthsAgo: 3, day: 12 },
    { member: 2, plan: planMonthly, method: "cash", monthsAgo: 3, day: 17 },
    { member: 1, plan: planMonthly, method: "pos_card", monthsAgo: 3, day: 24 },
    { member: 5, plan: planMonthly, method: "bank_transfer", monthsAgo: 2, day: 5 },
    { member: 0, plan: planQuarterly, method: "bank_transfer", monthsAgo: 2, day: 13 },
    { member: 3, plan: planMonthly, method: "cash", monthsAgo: 2, day: 20 },
    { member: 2, plan: planQuarterly, method: "pos_card", monthsAgo: 1, day: 7 },
    { member: 4, plan: planMonthly, method: "mobile_money", monthsAgo: 1, day: 12 },
    { member: 5, plan: planMonthly, method: "bank_transfer", monthsAgo: 1, day: 19 },
    { member: 3, plan: planMonthly, method: "cash", monthsAgo: 1, day: 25 },
    { member: 1, plan: planMonthly, method: "pos_card", monthsAgo: 0, day: 5 },
    { member: 2, plan: planMonthly, method: "bank_transfer", monthsAgo: 0, day: 9 },
  ].sort((a, b) => {
    const da = monthDate(a.monthsAgo, a.day);
    const dbd = monthDate(b.monthsAgo, b.day);
    return da.localeCompare(dbd);
  });
  let historyCount = 0;
  for (const [seq, spec] of historySpecs.entries()) {
    const verifiedAt = `${monthDate(spec.monthsAgo, spec.day)}T10:00:00.000Z`;
    const paymentId = id(500 + seq);
    await db.insert(schema.paymentRecords).values({
      id: paymentId,
      organisationId: orgId,
      branchId: mainBranchId,
      memberId: memberDefs[spec.member].id,
      planId: spec.plan.id,
      purpose: "membership",
      method: spec.method,
      amountMinor: spec.plan.priceMinor,
      currencyCode: "NGN",
      status: "verified",
      recordedBy: userId.frontdesk,
      recordedAt: verifiedAt,
      verifiedBy: userId.finance,
      verifiedAt,
      externalReference: `DEMO-HIST-${seq + 1}`,
      createdAt: verifiedAt,
      updatedAt: verifiedAt,
    });
    await db.insert(schema.receipts).values({
      id: id(700 + seq),
      organisationId: orgId,
      paymentId,
      receiptNumber: `FG-RCP-${String(seq + 1).padStart(6, "0")}`,
      issuedBy: userId.finance,
      issuedAt: verifiedAt,
      isVoid: false,
    });
    historyCount += 1;
  }

  // Payments + memberships
  const payAdaeze = id(70);
  await db.insert(schema.paymentRecords).values({
    id: payAdaeze,
    organisationId: orgId,
    branchId: mainBranchId,
    memberId: memberDefs[0].id,
    planId: planAnnual.id,
    purpose: "membership",
    method: "bank_transfer",
    amountMinor: planAnnual.priceMinor,
    currencyCode: "NGN",
    status: "verified",
    recordedBy: userId.frontdesk,
    recordedAt: now,
    verifiedBy: userId.finance,
    verifiedAt: now,
    externalReference: "DEMO-BANK-REF-001",
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(schema.receipts).values({
    id: id(71),
    organisationId: orgId,
    paymentId: payAdaeze,
    receiptNumber: `FG-RCP-${String(historyCount + 1).padStart(6, "0")}`,
    issuedBy: userId.finance,
    issuedAt: now,
    isVoid: false,
  });

  const payNgozi = id(72);
  await db.insert(schema.paymentRecords).values({
    id: payNgozi,
    organisationId: orgId,
    branchId: mainBranchId,
    memberId: memberDefs[4].id,
    planId: planMonthly.id,
    purpose: "membership",
    method: "pos_card",
    amountMinor: planMonthly.priceMinor,
    currencyCode: "NGN",
    status: "pending_verification",
    recordedBy: userId.frontdesk,
    recordedAt: now,
    externalReference: "DEMO-POS-REF-002",
    createdAt: now,
    updatedAt: now,
  });

  const membershipDefs = memberDefs.map((m, i) => ({
    id: id(80 + i),
    organisationId: orgId,
    memberId: m.id,
    planId: m.plan.id,
    branchId: mainBranchId,
    planNameSnapshot: m.plan.name,
    durationDaysSnapshot: m.plan.durationDays,
    priceMinorSnapshot: m.plan.priceMinor,
    currencyCode: "NGN",
    startsOn: addDays(today, -m.startsAgo),
    endsOn: addDays(today, m.endsIn),
    lifecycleStatus: m.status,
    freezeDaysUsed: m.status === "frozen" ? 10 : 0,
    sourcePaymentId: i === 0 ? payAdaeze : i === 4 ? payNgozi : null,
    createdAt: now,
    updatedAt: now,
  }));
  await db.insert(schema.memberMemberships).values(membershipDefs);

  // Fictional check-in history (last 29 days) for charts/reports.
  const historyMembers = [0, 5, 3];
  let checkinSeq = 0;
  for (let daysAgo = 29; daysAgo >= 1; daysAgo -= 1) {
    const memberIdx = historyMembers[checkinSeq % historyMembers.length];
    const ms = membershipDefs[memberIdx];
    const date = addDays(today, -daysAgo);
    await db.insert(schema.attendanceCheckins).values({
      id: id(800 + checkinSeq),
      organisationId: orgId,
      branchId: mainBranchId,
      memberId: memberDefs[memberIdx].id,
      membershipId: ms.id,
      credentialId: null,
      decision: "allowed",
      denialReason: null,
      scannedBy: userId.frontdesk,
      idempotencyKey: `seed-checkin-${checkinSeq}`,
      checkedInAt: `${date}T${String(7 + (checkinSeq % 5)).padStart(2, "0")}:30:00.000Z`,
    });
    checkinSeq += 1;
  }

  await db.insert(schema.membershipEvents).values([
    {
      id: id(90),
      organisationId: orgId,
      memberMembershipId: membershipDefs[0].id,
      memberId: memberDefs[0].id,
      type: "purchased",
      deltaDays: planAnnual.durationDays,
      beforeEndsOn: null,
      afterEndsOn: membershipDefs[0].endsOn,
      reason: "Demo seed: verified Annual Pro payment",
      performedBy: userId.finance,
      relatedPaymentId: payAdaeze,
      occurredAt: now,
    },
  ]);

  // Leads: one new, one converted
  await db.insert(schema.leads).values([
    {
      id: id(110), organisationId: orgId, branchId: mainBranchId,
      fullName: "Blessing Adebayo", phone: "08071112222", email: "blessing@example.com",
      source: "walk_in", interestedIn: "Monthly Flex", status: "new",
      ownerUserId: userId.frontdesk, nextFollowUpAt: now, consentFollowUp: true,
      createdAt: now, updatedAt: now,
    },
    {
      id: id(111), organisationId: orgId, branchId: mainBranchId,
      fullName: "Adaeze Okafor", phone: "08050000000", email: "member@forgefit.demo",
      source: "referral", interestedIn: "Annual Pro", status: "converted",
      ownerUserId: userId.frontdesk, convertedMemberId: memberDefs[0].id,
      consentFollowUp: true, createdAt: now, updatedAt: now,
    },
  ]);

  // Trainer profile + assignment + PT package for Adaeze
  const trainerId = id(23);
  await db.insert(schema.trainerProfiles).values({
    id: trainerId,
    organisationId: orgId,
    userId: userId.trainer,
    displayName: "Coach Tunde Bello",
    specialisations: "Strength, Weight management",
    isActive: true,
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(schema.trainerAssignments).values({
    id: id(120),
    organisationId: orgId,
    trainerId,
    memberId: memberDefs[0].id,
    assignedBy: userId.manager,
    startsAt: now,
    endsAt: null,
  });
  const ptPackageId = id(121);
  await db.insert(schema.ptPackages).values({
    id: ptPackageId,
    organisationId: orgId,
    memberId: memberDefs[0].id,
    branchId: mainBranchId,
    name: "10-session PT (demo)",
    totalCredits: 10,
    priceMinor: 15_000_000,
    currencyCode: "NGN",
    trainerId,
    validFrom: addDays(today, -20),
    validUntil: addDays(today, 70),
    status: "active",
    createdAt: now,
    updatedAt: now,
  });
  await db.insert(schema.ptCreditLedger).values([
    { id: id(122), organisationId: orgId, ptPackageId, delta: 10, type: "grant", reason: "Demo seed grant", performedBy: userId.manager, occurredAt: now },
    { id: id(123), organisationId: orgId, ptPackageId, delta: -2, type: "session_spend", reason: "Demo completed sessions", performedBy: userId.trainer, occurredAt: now },
  ]);
  await db.insert(schema.ptSessions).values({
    id: id(124), organisationId: orgId, memberId: memberDefs[0].id, trainerId,
    ptPackageId, completedAt: now, status: "completed", creditsCharged: 2, notes: "Demo PT sessions",
  });

  // Assessment for Adaeze
  await db.insert(schema.assessments).values({
    id: id(130), organisationId: orgId, memberId: memberDefs[0].id, trainerId,
    recordedBy: userId.trainer, assessedOn: today, weightKg: 72.5, bodyFatPct: 24.1,
    muscleMassKg: 28.4, notes: "Demo assessment", createdAt: now, updatedAt: now,
  });

  // Classes: one nearly-full session (capacity 2): Adaeze confirmed, Segun waitlisted
  await db.insert(schema.classTypes).values([
    { id: id(140), organisationId: orgId, name: "Strength Circuit", durationMinutes: 45, description: "Demo class", isActive: true },
    { id: id(141), organisationId: orgId, name: "Morning Yoga", durationMinutes: 60, description: "Demo class", isActive: true },
  ]);
  const sessionId = id(142);
  const tomorrow = addDays(today, 1);
  await db.insert(schema.classSessions).values([
    {
      id: sessionId, organisationId: orgId, branchId: mainBranchId, classTypeId: id(140),
      trainerId, sessionDate: tomorrow, startsAt: `${tomorrow}T09:00:00+01:00`,
      endsAt: `${tomorrow}T09:45:00+01:00`, roomLabel: "Main Hall", capacity: 2,
      status: "scheduled", bookedCountCache: 2,
    },
    {
      id: id(143), organisationId: orgId, branchId: mainBranchId, classTypeId: id(141),
      trainerId: null, sessionDate: tomorrow, startsAt: `${tomorrow}T07:00:00+01:00`,
      endsAt: `${tomorrow}T08:00:00+01:00`, roomLabel: "Studio B", capacity: 20,
      status: "scheduled", bookedCountCache: 0,
    },
  ]);
  await db.insert(schema.classBookings).values([
    { id: id(144), organisationId: orgId, sessionId, memberId: memberDefs[0].id, branchId: mainBranchId, status: "confirmed", bookedBy: userId.frontdesk, createdAt: now, statusChangedAt: now },
    { id: id(145), organisationId: orgId, sessionId, memberId: memberDefs[5].id, branchId: mainBranchId, status: "confirmed", bookedBy: userId.frontdesk, createdAt: now, statusChangedAt: now },
    { id: id(146), organisationId: orgId, sessionId, memberId: memberDefs[3].id, branchId: mainBranchId, status: "waitlisted", bookedBy: userId.frontdesk, createdAt: now, statusChangedAt: now },
  ]);

  // Equipment + tickets + retail
  const treadmillId = id(150);
  await db.insert(schema.equipment).values([
    { id: treadmillId, organisationId: orgId, branchId: mainBranchId, name: "Treadmill 03", category: "Cardio", locationLabel: "Cardio zone", status: "in_service" },
    { id: id(151), organisationId: orgId, branchId: mainBranchId, name: "Elliptical 01", category: "Cardio", locationLabel: "Cardio zone", status: "out_of_service" },
  ]);
  await db.insert(schema.maintenanceTickets).values({
    id: id(152), organisationId: orgId, branchId: mainBranchId, equipmentId: treadmillId,
    reportedBy: userId.frontdesk, issue: "Belt makes noise at high speed (demo)", status: "open",
    priority: "normal", createdAt: now, updatedAt: now,
  });
  const waterId = id(160);
  const barId = id(161);
  await db.insert(schema.retailProducts).values([
    { id: waterId, organisationId: orgId, branchId: mainBranchId, sku: "WATER-500", name: "Water 500ml", priceMinor: 50_000, currencyCode: "NGN", isActive: true },
    { id: barId, organisationId: orgId, branchId: mainBranchId, sku: "PROBAR-001", name: "Protein Bar", priceMinor: 250_000, currencyCode: "NGN", isActive: true },
  ]);
  await db.insert(schema.inventoryMovements).values([
    { id: id(162), organisationId: orgId, branchId: mainBranchId, productId: waterId, delta: 50, type: "opening", reason: "Demo opening stock", performedBy: userId.manager, occurredAt: now },
    { id: id(163), organisationId: orgId, branchId: mainBranchId, productId: barId, delta: 30, type: "opening", reason: "Demo opening stock", performedBy: userId.manager, occurredAt: now },
  ]);

  // Retention examples (Segun: expiring in 5 days)
  await db.insert(schema.retentionFlags).values({
    id: id(170), organisationId: orgId, memberId: memberDefs[3].id, ruleCode: "expiring_soon",
    thresholdValue: 14, observedFacts: JSON.stringify({ endsOn: membershipDefs[3].endsOn, daysUntilExpiry: 5 }),
    status: "open", assignedTo: userId.manager, evaluatedAt: now,
  });

  await db.insert(schema.orgSettings).values([
    { organisationId: orgId, key: "payment_methods", value: JSON.stringify(["cash", "pos_card", "bank_transfer", "ussd", "mobile_money", "other"]), updatedBy: userId.owner, updatedAt: now },
    { organisationId: orgId, key: "receipt_prefix", value: "FG-RCP-", updatedBy: userId.owner, updatedAt: now },
    { organisationId: orgId, key: "late_cancel_hours", value: "4", updatedBy: userId.owner, updatedAt: now },
  ]);

  await db.insert(schema.auditLogs).values({
    id: id(180), organisationId: orgId, branchId: mainBranchId, actorUserId: userId.finance,
    action: "payment.verified", entityType: "payment", entityId: payAdaeze,
    memberId: memberDefs[0].id, afterJson: JSON.stringify({ status: "verified", amountMinor: planAnnual.priceMinor, currency: "NGN" }),
    reason: "Demo seed verification", createdAt: now,
  });

  console.log("ForgeFit OS demo seeded (NGN / Africa/Lagos).");
  console.log("Demo logins (password for all):", DEMO_PASSWORD);
  for (const u of userDefs) console.log(`  ${u.role.padEnd(16)} ${u.email}`);
}

main()
  .then(async () => {
    client.close();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error(err);
    client.close();
    process.exit(1);
  });
