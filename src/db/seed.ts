/**
 * ForgeFit OS realistic demo seed — fictional data only, deterministic.
 *
 * 109 accounts (9 staff + 100 members), every password: forgefit123
 * Members join progressively through 2026: 25 in January, reaching
 * exactly 100 cumulative by December. Memberships, payments, attendance,
 * classes, PT, assessments, leads, equipment and retail are simulated
 * chronologically so dates, statuses, balances and stock all reconcile.
 *
 * Run: npm run db:migrate && npm run db:seed   (on an empty database)
 */
import { createClient } from "@libsql/client";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { hashPassword } from "better-auth/crypto";
import * as schema from "./schema";
import { addDays, diffDays } from "../lib/core";
import { evaluateRetention } from "../lib/services";

const DEMO_PASSWORD = "forgefit123";
const DEMO_TODAY = "2026-12-21";
const client = createClient({
  url: process.env.DATABASE_URL ?? "file:./local.db",
});
const db = drizzle(client, { schema });

/* ---------- deterministic RNG ---------- */
function mulberry32(a: number) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261221);
const randInt = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
const chance = (p: number) => rng() < p;
const pick = <T,>(arr: T[]): T => arr[Math.floor(rng() * arr.length)];
function weighted<T>(entries: [T, number][]): T {
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [v, w] of entries) {
    r -= w;
    if (r <= 0) return v;
  }
  return entries[entries.length - 1][0];
}
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const sample = <T,>(arr: T[], n: number): T[] => shuffle(arr).slice(0, n);

let counter = 0;
const uid = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;

const pad = (n: number) => String(n).padStart(2, "0");
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const dateStr = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const isoAt = (date: string, hour = randInt(8, 18), min = randInt(0, 59)) =>
  `${date}T${pad(hour)}:${pad(min)}:00.000Z`;
const maxDate = (a: string, b: string) => (a >= b ? a : b);
const minDate = (a: string, b: string) => (a <= b ? a : b);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function insertMany(table: any, rows: any[]) {
  for (let i = 0; i < rows.length; i += 250) {
    await db.insert(table).values(rows.slice(i, i + 250));
  }
}

type Persona = "active" | "frozen" | "suspended" | "expired" | "pending";

async function main() {
  const existing = await db
    .select({ id: schema.organisations.id })
    .from(schema.organisations)
    .where(eq(schema.organisations.name, "ForgeFit Demo Gym"))
    .limit(1);
  if (existing.length > 0) {
    console.log("Demo already seeded. Delete the database file and re-run migrate+seed to reseed.");
    return;
  }

  const now = `${DEMO_TODAY}T08:00:00.000Z`;
  const orgId = uid();
  const mainBranchId = uid();
  const yabaBranchId = uid();

  await db.insert(schema.organisations).values({
    id: orgId, name: "ForgeFit Demo Gym", timezone: "Africa/Lagos",
    baseCurrency: "NGN", createdAt: now, updatedAt: now,
  });
  await db.insert(schema.branches).values([
    { id: mainBranchId, organisationId: orgId, name: "Lekki Main", code: "LEKKI", address: "12 Admiralty Way, Lekki Phase 1, Lagos", status: "active", createdAt: now, updatedAt: now },
    { id: yabaBranchId, organisationId: orgId, name: "Yaba", code: "YABA", address: "3 Herbert Macaulay Way, Yaba, Lagos", status: "active", createdAt: now, updatedAt: now },
  ]);
  const roleDefs = [
    ["org_owner", "Organisation Owner"], ["branch_manager", "Branch Manager"],
    ["front_desk", "Front Desk"], ["trainer", "Trainer"],
    ["finance", "Finance Officer"], ["member", "Member"],
  ] as const;
  const roleId: Record<string, string> = {};
  for (const [code] of roleDefs) {
    roleId[code] = uid();
  }
  await db.insert(schema.roles).values(
    roleDefs.map(([code, name]) => ({ id: roleId[code], organisationId: orgId, code, name })),
  );

  /* ---------- staff (9 accounts) ---------- */
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const STAFF = [
    { key: "owner", name: "Oreoluwa Adeyemi", email: "owner@forgefit.demo", role: "org_owner", title: "Founder / Owner", phone: "08030001001", branch: null as string | null },
    { key: "manager", name: "Chiamaka Obi", email: "manager@forgefit.demo", role: "branch_manager", title: "Branch Manager — Lekki", phone: "08030001002", branch: mainBranchId },
    { key: "manager2", name: "Emeka Nwachukwu", email: "manager2@forgefit.demo", role: "branch_manager", title: "Branch Manager — Yaba", phone: "08030001003", branch: yabaBranchId },
    { key: "frontdesk", name: "Blessing Egwu", email: "frontdesk@forgefit.demo", role: "front_desk", title: "Front Desk Lead", phone: "08030001004", branch: mainBranchId },
    { key: "frontdesk2", name: "Yusuf Abdullahi", email: "frontdesk2@forgefit.demo", role: "front_desk", title: "Front Desk", phone: "08030001005", branch: yabaBranchId },
    { key: "trainer", name: "Tunde Bello", email: "trainer@forgefit.demo", role: "trainer", title: "Head Trainer", phone: "08030001006", branch: mainBranchId },
    { key: "trainer2", name: "Fatima Lawal", email: "trainer2@forgefit.demo", role: "trainer", title: "Trainer — Yoga & Mobility", phone: "08030001007", branch: mainBranchId },
    { key: "trainer3", name: "Chinedu Okonkwo", email: "trainer3@forgefit.demo", role: "trainer", title: "Trainer — Boxing & HIIT", phone: "08030001008", branch: mainBranchId },
    { key: "finance", name: "Funke Adeleke", email: "finance@forgefit.demo", role: "finance", title: "Finance Officer", phone: "08030001009", branch: null as string | null },
  ];
  const staffIds: Record<string, string> = {};
  const staffProfileIds: Record<string, string> = {};
  for (const s of STAFF) {
    const userId = uid();
    staffIds[s.key] = userId;
    await db.insert(schema.user).values({
      id: userId, name: s.name, email: s.email, emailVerified: true, image: null,
      createdAt: new Date("2026-01-01T08:00:00.000Z"), updatedAt: new Date("2026-01-01T08:00:00.000Z"),
    });
    await db.insert(schema.account).values({
      id: uid(), accountId: userId, providerId: "credential", userId,
      password: passwordHash,
      createdAt: new Date("2026-01-01T08:00:00.000Z"), updatedAt: new Date("2026-01-01T08:00:00.000Z"),
    });
    await db.insert(schema.userRoles).values({
      id: uid(), organisationId: orgId, userId, roleId: roleId[s.role],
      branchId: null, grantedBy: staffIds.owner ?? userId, createdAt: now,
    });
    const profileId = uid();
    staffProfileIds[s.key] = profileId;
    await db.insert(schema.staffProfiles).values({
      id: profileId, organisationId: orgId, userId, phone: s.phone, jobTitle: s.title,
      isActive: true, createdAt: now, updatedAt: now,
    });
    if (s.branch) {
      await db.insert(schema.branchAssignments).values({
        id: uid(), organisationId: orgId, userId, branchId: s.branch, createdAt: now,
      });
    }
  }
  const frontDesks = [staffIds.frontdesk, staffIds.frontdesk2];
  const verifiers = [staffIds.finance, staffIds.manager, staffIds.finance, staffIds.owner];

  const trainerProfileId: Record<string, string> = {};
  const trainerDefs = [
    { key: "trainer", display: "Coach Tunde Bello", specs: "Strength, Weight management" },
    { key: "trainer2", display: "Coach Fatima Lawal", specs: "Yoga, Mobility, Pilates" },
    { key: "trainer3", display: "Coach Chinedu Okonkwo", specs: "Boxing, HIIT, Conditioning" },
  ];
  for (const t of trainerDefs) {
    trainerProfileId[t.key] = uid();
    await db.insert(schema.trainerProfiles).values({
      id: trainerProfileId[t.key], organisationId: orgId, userId: staffIds[t.key],
      displayName: t.display, specialisations: t.specs, isActive: true,
      createdAt: now, updatedAt: now,
    });
  }
  const trainerKeys = ["trainer", "trainer2", "trainer3"] as const;

  /* ---------- plans ---------- */
  const PLANS = [
    { key: "monthly", name: "Monthly Flex", durationDays: 30, priceMinor: 3_500_000, freezeAllowanceDays: 0 },
    { key: "quarterly", name: "Quarterly Fit", durationDays: 90, priceMinor: 9_000_000, freezeAllowanceDays: 14 },
    { key: "annual", name: "Annual Pro", durationDays: 365, priceMinor: 30_000_000, freezeAllowanceDays: 30 },
  ];
  const planIds: Record<string, string> = {};
  for (const p of PLANS) planIds[p.key] = uid();
  await db.insert(schema.membershipPlans).values(
    PLANS.map((p) => ({
      id: planIds[p.key], organisationId: orgId, branchId: null, name: p.name,
      durationDays: p.durationDays, priceMinor: p.priceMinor, currencyCode: "NGN",
      freezeAllowanceDays: p.freezeAllowanceDays, includesClasses: true, isActive: true,
      createdAt: now, updatedAt: now,
    })),
  );
  const planByKey = Object.fromEntries(PLANS.map((p) => [p.key, { ...p, id: planIds[p.key] }]));

  /* ---------- members: 100, joining Jan (25) -> Dec (100 cumulative) ---------- */
  const FIRST = ["Adaeze","Chidi","Fatima","Segun","Ngozi","Ibrahim","Blessing","Emeka","Chiamaka","Tunde","Funke","Yusuf","Aisha","Obinna","Yetunde","Halima","Tochukwu","Kelechi","Amara","Nonso","Sade","Babatunde","Zainab","Osas","Ify","Damilola","Temi","Bilikisu","Chukwuemeka","Olufemi","Nneka","Ayomide","Seun","Rukayat","Ifeoma","Gbenga","Munira","Pascal","Titilayo","Abiodun"];
  const LAST = ["Okafor","Nwosu","Bello","Adeyemi","Eze","Musa","Adebayo","Obi","Lawal","Okonkwo","Adeleke","Abdullahi","Egwu","Adeyemi","Balogun","Nwachukwu","Okeke","Aina","Sule","Onyema","Fashola","Alabi","Ibe","Nwankwo","Ogunlesi","Bakare","Ezeh","Okafor","Madueke","Afolabi","Ugwu","Salami","Nnadi","Osei","Babatunde","Erinle","Osasogie","Umoru","Ihejirika","Falana"];
  const combos = shuffle(FIRST.flatMap((f) => LAST.map((l) => `${f} ${l}`)));
  // Adaeze Okafor anchors the original demo scenarios.
  const namePool = ["Adaeze Okafor", ...combos.filter((n) => n !== "Adaeze Okafor")].slice(0, 110);

  const COUNTS = [25, 9, 8, 11, 7, 10, 6, 8, 5, 6, 3, 2];
  type MemberSim = {
    idx: number; id: string; userId: string; fullName: string; email: string;
    phone: string; joinDate: string; homeBranchId: string;
    persona: Persona; planKey: string; startDate: string; endsOn: string;
    freezeDaysUsed: number; freezeIntervals: { start: string; days: number }[];
    suspensionStart: string | null; status: string; profileStatus: string;
    membershipId: string; lastPaymentId: string | null;
  };
  const members: MemberSim[] = [];
  const usedPhones = new Set<string>();
  const newPhone = () => {
    let p = "";
    do {
      p = `080${randInt(30000000, 39999999)}${randInt(10, 99)}`.slice(0, 11);
    } while (usedPhones.has(p));
    usedPhones.add(p);
    return p;
  };
  let nameIdx = 0;
  COUNTS.forEach((count, monthIdx) => {
    const month = monthIdx + 1;
    for (let i = 0; i < count; i++) {
      const fullName = namePool[nameIdx++];
      const joinDay = randInt(1, month === 12 ? 18 : daysInMonth(2026, month));
      const joinDate = dateStr(2026, month, joinDay);
      const dobYear = 2026 - randInt(19, 58);
      members.push({
        idx: members.length,
        id: uid(),
        userId: uid(),
        fullName,
        email: `${fullName.toLowerCase().replaceAll(" ", ".")}@forgefit.demo`,
        phone: newPhone(),
        joinDate,
        homeBranchId: chance(0.15) ? yabaBranchId : mainBranchId,
        persona: "active",
        planKey: "monthly",
        startDate: joinDate,
        endsOn: joinDate,
        freezeDaysUsed: 0,
        freezeIntervals: [],
        suspensionStart: null,
        status: "active",
        profileStatus: "active",
        membershipId: uid(),
        lastPaymentId: null,
      });
      // stash dob on the object for the insert below via a side map
      (members[members.length - 1] as MemberSim & { dob?: string }).dob = dateStr(dobYear, randInt(1, 12), randInt(1, 28));
    }
  });
  // Anchor Adaeze: first member, January joiner, Annual plan (scenarios below).
  members[0] = { ...members[0], fullName: "Adaeze Okafor", email: "member@forgefit.demo", joinDate: "2026-01-06", planKey: "annual" };

  // Persona assignment with eligibility windows.
  const byJoin = [...members].sort((a, b) => a.joinDate.localeCompare(b.joinDate));
  const pendingMembers = new Set(byJoin.slice(-5).map((m) => m.idx));
  const expiredPool = shuffle(members.filter((m) => m.joinDate <= "2026-09-30" && !pendingMembers.has(m.idx)));
  const expiredSet = new Set(expiredPool.slice(0, 27).map((m) => m.idx));
  const midPool = shuffle(members.filter((m) => m.joinDate <= "2026-10-31" && !pendingMembers.has(m.idx) && !expiredSet.has(m.idx)));
  const suspendedSet = new Set(midPool.slice(0, 3).map((m) => m.idx));
  const frozenSet = new Set(midPool.slice(3, 10).map((m) => m.idx));
  for (const m of members) {
    m.persona = pendingMembers.has(m.idx) ? "pending"
      : expiredSet.has(m.idx) ? "expired"
      : suspendedSet.has(m.idx) ? "suspended"
      : frozenSet.has(m.idx) ? "frozen"
      : "active";
    m.profileStatus = m.persona === "expired" && chance(0.37) ? "inactive" : "active";
  }

  // Member users + profiles
  for (const m of members) {
    const dob = (m as MemberSim & { dob?: string }).dob ?? "1995-01-01";
    await db.insert(schema.user).values({
      id: m.userId, name: m.fullName, email: m.email, emailVerified: true, image: null,
      createdAt: new Date(`${m.joinDate}T08:00:00.000Z`), updatedAt: new Date(`${m.joinDate}T08:00:00.000Z`),
    });
    await db.insert(schema.account).values({
      id: uid(), accountId: m.userId, providerId: "credential", userId: m.userId,
      password: passwordHash,
      createdAt: new Date(`${m.joinDate}T08:00:00.000Z`), updatedAt: new Date(`${m.joinDate}T08:00:00.000Z`),
    });
    await db.insert(schema.userRoles).values({
      id: uid(), organisationId: orgId, userId: m.userId, roleId: roleId.member,
      branchId: null, grantedBy: staffIds.manager, createdAt: `${m.joinDate}T08:00:00.000Z`,
    });
    await db.insert(schema.members).values({
      id: m.id, organisationId: orgId, homeBranchId: m.homeBranchId, userId: m.userId,
      memberCode: `FG-${1001 + m.idx}`, fullName: m.fullName, phone: m.phone, email: m.email,
      dateOfBirth: dob,
      emergencyContactName: pick(namePool),
      emergencyContactPhone: newPhone(),
      joinedOn: m.joinDate, status: m.profileStatus, createdAt: now, updatedAt: now,
    });
  }

  /* ---------- membership + payment simulation ---------- */
  type PaymentSim = {
    id: string; memberIdx: number; purpose: string;
    planId: string | null; ptPackageId: string | null;
    retailProductId: string | null; retailQty: number | null;
    method: string; amountMinor: number; status: string;
    recordedBy: string; verifiedBy: string | null;
    recordedAt: string; verifiedAt: string | null;
    rejectedReason: string | null; externalReference: string;
  };
  const payments: PaymentSim[] = [];
  const membershipRows: typeof schema.memberMemberships.$inferInsert[] = [];
  const eventRows: typeof schema.membershipEvents.$inferInsert[] = [];
  const auditRows: typeof schema.auditLogs.$inferInsert[] = [];
  const METHOD_POOL: [string, number][] = [
    ["bank_transfer", 35], ["pos_card", 25], ["cash", 20], ["mobile_money", 15], ["ussd", 5],
  ];
  let refSeq = 0;
  const newPayment = (p: Omit<PaymentSim, "id" | "externalReference">): PaymentSim => {
    const row: PaymentSim = {
      ...p, id: uid(), externalReference: `DEMO-${p.recordedAt.slice(0, 10).replaceAll("-", "")}-${++refSeq}`,
    };
    payments.push(row);
    return row;
  };

  for (const m of members) {
    const isAdaeze = m.idx === 0;
    const planKey = m.persona === "frozen"
      ? pick(["quarterly", "annual"])
      : isAdaeze ? "annual"
      : weighted([["monthly", 45], ["quarterly", 35], ["annual", 20]] as [string, number][]);
    m.planKey = planKey;
    const plan = planByKey[planKey];

    if (m.persona === "pending") {
      const pay = newPayment({
        memberIdx: m.idx, purpose: "membership", planId: plan.id,
        ptPackageId: null, retailProductId: null, retailQty: null,
        method: weighted(METHOD_POOL), amountMinor: plan.priceMinor,
        status: "pending_verification", recordedBy: pick(frontDesks), verifiedBy: null,
        recordedAt: isoAt(m.joinDate), verifiedAt: null, rejectedReason: null,
      });
      m.startDate = m.joinDate;
      m.endsOn = addDays(m.joinDate, plan.durationDays - 1);
      m.status = "pending_payment";
      m.lastPaymentId = pay.id;
      membershipRows.push({
        id: m.membershipId, organisationId: orgId, memberId: m.id, planId: plan.id,
        branchId: m.homeBranchId, planNameSnapshot: plan.name,
        durationDaysSnapshot: plan.durationDays, priceMinorSnapshot: plan.priceMinor,
        currencyCode: "NGN", startsOn: m.startDate, endsOn: m.endsOn,
        lifecycleStatus: "pending_payment", freezeDaysUsed: 0,
        sourcePaymentId: pay.id, createdAt: now, updatedAt: now,
      });
      continue;
    }

    const start = isAdaeze ? "2026-01-06" : addDays(m.joinDate, randInt(0, 2));
    m.startDate = start;
    const verifier = pick(verifiers);
    const initialPay = newPayment({
      memberIdx: m.idx, purpose: "membership", planId: plan.id,
      ptPackageId: null, retailProductId: null, retailQty: null,
      method: weighted(METHOD_POOL), amountMinor: plan.priceMinor,
      status: "verified", recordedBy: pick(frontDesks), verifiedBy: verifier,
      recordedAt: isoAt(m.joinDate), verifiedAt: isoAt(start, 10, 0), rejectedReason: null,
    });
    m.lastPaymentId = initialPay.id;
    let currentEnds = addDays(start, plan.durationDays - 1);
    eventRows.push({
      id: uid(), organisationId: orgId, memberMembershipId: m.membershipId, memberId: m.id,
      type: "purchased", deltaDays: plan.durationDays, beforeEndsOn: null,
      afterEndsOn: currentEnds, reason: "Initial payment verified",
      performedBy: verifier, relatedPaymentId: initialPay.id, occurredAt: isoAt(start, 10, 5),
    });

    // Optional freeze inside the first period (or a current freeze for the frozen persona).
    let freeze: { start: string; days: number } | null = null;
    if (m.persona === "frozen") {
      const days = randInt(14, Math.max(14, plan.freezeAllowanceDays));
      const fStart = addDays(DEMO_TODAY, -randInt(0, days - 1));
      freeze = { start: fStart, days };
    } else if (plan.freezeAllowanceDays > 0 && chance(0.22)) {
      const offset = randInt(10, Math.max(11, plan.durationDays - 20));
      const fStart = addDays(start, offset);
      if (fStart < DEMO_TODAY) freeze = { start: fStart, days: randInt(7, plan.freezeAllowanceDays) };
    }
    if (freeze) {
      const before = currentEnds;
      currentEnds = addDays(currentEnds, freeze.days);
      m.freezeDaysUsed += freeze.days;
      m.freezeIntervals.push(freeze);
      eventRows.push({
        id: uid(), organisationId: orgId, memberMembershipId: m.membershipId, memberId: m.id,
        type: "frozen", deltaDays: freeze.days, beforeEndsOn: before, afterEndsOn: currentEnds,
        reason: "Member requested freeze (demo)", performedBy: staffIds.manager,
        relatedPaymentId: null, occurredAt: isoAt(freeze.start, 11, 0),
      });
      const freezeEnd = addDays(freeze.start, freeze.days - 1);
      if (freezeEnd < DEMO_TODAY && m.persona !== "frozen") {
        eventRows.push({
          id: uid(), organisationId: orgId, memberMembershipId: m.membershipId, memberId: m.id,
          type: "unfrozen", deltaDays: 0, beforeEndsOn: currentEnds, afterEndsOn: currentEnds,
          reason: "Freeze ended (demo)", performedBy: staffIds.manager,
          relatedPaymentId: null, occurredAt: isoAt(addDays(freeze.start, freeze.days), 9, 0),
        });
      }
    }

    // Renewals until today (active-like personas) or a churn date (expired).
    const churnDate = m.persona === "expired"
      ? maxDate(currentEnds, minDate(addDays(DEMO_TODAY, -20), addDays(start, randInt(70, 320))))
      : DEMO_TODAY;
    let guard = 0;
    while (currentEnds < churnDate && guard++ < 14) {
      const recDate = addDays(currentEnds, randInt(-4, 1));
      const verDate = addDays(recDate, randInt(0, 2));
      const verifier2 = pick(verifiers);
      const pay = newPayment({
        memberIdx: m.idx, purpose: "renewal", planId: plan.id,
        ptPackageId: null, retailProductId: null, retailQty: null,
        method: weighted(METHOD_POOL), amountMinor: plan.priceMinor,
        status: "verified", recordedBy: pick(frontDesks), verifiedBy: verifier2,
        recordedAt: isoAt(recDate), verifiedAt: isoAt(verDate, 10, 0), rejectedReason: null,
      });
      const before = currentEnds;
      currentEnds = addDays(currentEnds, plan.durationDays);
      eventRows.push({
        id: uid(), organisationId: orgId, memberMembershipId: m.membershipId, memberId: m.id,
        type: "renewed", deltaDays: plan.durationDays, beforeEndsOn: before,
        afterEndsOn: currentEnds, reason: "Renewal payment verified",
        performedBy: verifier2, relatedPaymentId: pay.id, occurredAt: isoAt(verDate, 10, 5),
      });
      m.lastPaymentId = pay.id;
    }

    m.endsOn = currentEnds;
    if (m.persona === "expired") {
      // A paid period that has not ended yet is still active, not expired.
      m.status = currentEnds >= DEMO_TODAY ? "active" : "expired";
      if (m.status === "expired") {
        eventRows.push({
          id: uid(), organisationId: orgId, memberMembershipId: m.membershipId, memberId: m.id,
          type: "expired", deltaDays: 0, beforeEndsOn: currentEnds, afterEndsOn: currentEnds,
          reason: "Membership ended without renewal (demo)", performedBy: staffIds.manager,
          relatedPaymentId: null, occurredAt: isoAt(addDays(currentEnds, 1), 8, 0),
        });
      }
    } else if (m.persona === "frozen") {
      m.status = "frozen";
    } else if (m.persona === "suspended") {
      m.suspensionStart = addDays(DEMO_TODAY, -randInt(3, 18));
      if (m.suspensionStart < addDays(start, 20)) m.suspensionStart = addDays(start, 20);
      m.status = "suspended";
      eventRows.push({
        id: uid(), organisationId: orgId, memberMembershipId: m.membershipId, memberId: m.id,
        type: "suspended", deltaDays: 0, beforeEndsOn: currentEnds, afterEndsOn: currentEnds,
        reason: pick(["Payment dispute under review (demo)", "Access review (demo)"]),
        performedBy: staffIds.manager, relatedPaymentId: null,
        occurredAt: isoAt(m.suspensionStart, 9, 0),
      });
    } else {
      m.status = currentEnds < DEMO_TODAY ? "expired" : "active";
      if (m.status === "expired") m.persona = "expired";
    }

    membershipRows.push({
      id: m.membershipId, organisationId: orgId, memberId: m.id, planId: plan.id,
      branchId: m.homeBranchId, planNameSnapshot: plan.name,
      durationDaysSnapshot: plan.durationDays, priceMinorSnapshot: plan.priceMinor,
      currencyCode: "NGN", startsOn: start, endsOn: currentEnds,
      lifecycleStatus: m.status, freezeDaysUsed: m.freezeDaysUsed,
      sourcePaymentId: m.lastPaymentId, createdAt: now, updatedAt: now,
    });
  }

  // A few rejected renewal attempts, followed by a successful payment is already in the timeline.
  for (let i = 0; i < 8; i++) {
    const m = pick(members.filter((x) => x.persona !== "pending"));
    const plan = planByKey[m.planKey];
    const base = addDays(m.startDate, randInt(20, 120));
    if (base >= DEMO_TODAY) continue;
    newPayment({
      memberIdx: m.idx, purpose: "renewal", planId: plan.id,
      ptPackageId: null, retailProductId: null, retailQty: null,
      method: weighted(METHOD_POOL), amountMinor: plan.priceMinor,
      status: "rejected", recordedBy: pick(frontDesks), verifiedBy: null,
      recordedAt: isoAt(base), verifiedAt: null,
      rejectedReason: pick([
        "Amount received did not match the plan price (demo)",
        "Bank confirmed insufficient funds (demo)",
      ]),
    });
  }
  // Recent pending renewals waiting for Finance.
  for (const m of sample(members.filter((x) => x.persona === "active"), 3)) {
    const plan = planByKey[m.planKey];
    newPayment({
      memberIdx: m.idx, purpose: "renewal", planId: plan.id,
      ptPackageId: null, retailProductId: null, retailQty: null,
      method: weighted(METHOD_POOL), amountMinor: plan.priceMinor,
      status: "pending_verification", recordedBy: pick(frontDesks), verifiedBy: null,
      recordedAt: isoAt(addDays(DEMO_TODAY, -randInt(0, 2))), verifiedAt: null, rejectedReason: null,
    });
  }

  /* ---------- trainer assignments ---------- */
  const assignedTrainerByMember = new Map<number, string>();
  const assignmentRows: typeof schema.trainerAssignments.$inferInsert[] = [];
  const eligibleForAssignment = members.filter((m) => m.joinDate <= "2026-10-31");
  const assignmentPool = shuffle(eligibleForAssignment);
  let poolIdx = 0;
  for (const tk of trainerKeys) {
    for (let i = 0; i < 13 && poolIdx < assignmentPool.length; i++) {
      const m = assignmentPool[poolIdx++];
      const startAt = isoAt(addDays(m.joinDate, randInt(0, 20)), 9, 0);
      const ended = chance(0.2);
      const endsAt = ended ? isoAt(addDays(m.joinDate, randInt(40, 180)), 9, 0) : null;
      assignmentRows.push({
        id: uid(), organisationId: orgId, trainerId: trainerProfileId[tk], memberId: m.id,
        assignedBy: staffIds.manager, startsAt: startAt, endsAt,
      });
      if (!ended) assignedTrainerByMember.set(m.idx, tk);
    }
  }
  // Adaeze is Coach Tunde's client (anchor scenario).
  if (!assignedTrainerByMember.has(0)) {
    assignmentRows.push({
      id: uid(), organisationId: orgId, trainerId: trainerProfileId.trainer, memberId: members[0].id,
      assignedBy: staffIds.manager, startsAt: isoAt("2026-01-10", 9, 0), endsAt: null,
    });
    assignedTrainerByMember.set(0, "trainer");
  }

  /* ---------- PT packages, ledger, sessions ---------- */
  const ptRows: typeof schema.ptPackages.$inferInsert[] = [];
  const ledgerRows: typeof schema.ptCreditLedger.$inferInsert[] = [];
  const ptSessionRows: typeof schema.ptSessions.$inferInsert[] = [];
  const ptSessionPrice: Record<string, number> = { trainer: 1_500_000, trainer2: 1_200_000, trainer3: 1_800_000 };
  const ptBuyers = shuffle([
    members[0],
    ...members.filter((m) => m.idx !== 0 && m.joinDate <= "2026-09-30" && (m.persona === "active" || m.persona === "frozen")),
  ]).slice(0, 32);
  for (const m of ptBuyers) {
    const tk = assignedTrainerByMember.get(m.idx) ?? pick([...trainerKeys]);
    const isAdaeze = m.idx === 0;
    const credits = isAdaeze ? 10 : pick([5, 10, 10, 15, 20]);
    const priceMinor = credits * ptSessionPrice[tk];
    const purchaseDate = isAdaeze ? "2026-11-20" : addDays(m.joinDate, randInt(20, 180));
    if (purchaseDate >= DEMO_TODAY) continue;
    const verifiedDate = addDays(purchaseDate, 1);
    const validUntil = isAdaeze ? addDays(DEMO_TODAY, 70) : addDays(verifiedDate, randInt(90, 180));
    const pkgId = uid();
    const pay = newPayment({
      memberIdx: m.idx, purpose: "pt_package", planId: null,
      ptPackageId: pkgId, retailProductId: null, retailQty: null,
      method: weighted(METHOD_POOL), amountMinor: priceMinor,
      status: "verified", recordedBy: pick(frontDesks), verifiedBy: pick(verifiers),
      recordedAt: isoAt(purchaseDate), verifiedAt: isoAt(verifiedDate, 10, 0), rejectedReason: null,
    });
    // Spends: completed packages spend all, others spend part/all-but-some.
    const expired = validUntil < DEMO_TODAY;
    const spends = expired && chance(0.35) ? credits : randInt(0, Math.max(0, credits - 1));
    const endCap = minDate(validUntil, DEMO_TODAY);
    const sessionDates: string[] = [];
    let cursor = addDays(verifiedDate, randInt(5, 10));
    while (sessionDates.length < spends && cursor <= endCap) {
      sessionDates.push(cursor);
      cursor = addDays(cursor, randInt(5, 14));
    }
    const spent = sessionDates.length;
    const status = spent >= credits ? "completed" : expired ? "expired" : "active";
    ptRows.push({
      id: pkgId, organisationId: orgId, memberId: m.id, branchId: m.homeBranchId,
      name: `${credits}-session PT`, totalCredits: credits, priceMinor, currencyCode: "NGN",
      purchasedPaymentId: pay.id, trainerId: trainerProfileId[tk],
      validFrom: verifiedDate, validUntil, status, createdAt: now, updatedAt: now,
    });
    ledgerRows.push({
      id: uid(), organisationId: orgId, ptPackageId: pkgId, delta: credits, type: "grant",
      ptSessionId: null, reason: "PT package payment verified", performedBy: pay.verifiedBy ?? staffIds.finance,
      occurredAt: isoAt(verifiedDate, 10, 0),
    });
    for (const d of sessionDates) {
      const sid = uid();
      ptSessionRows.push({
        id: sid, organisationId: orgId, memberId: m.id, trainerId: trainerProfileId[tk],
        ptPackageId: pkgId, scheduledAt: isoAt(d, randInt(7, 18)), completedAt: isoAt(d, randInt(7, 18)),
        status: "completed", creditsCharged: 1, notes: "Demo PT session",
      });
      ledgerRows.push({
        id: uid(), organisationId: orgId, ptPackageId: pkgId, delta: -1, type: "session_spend",
        ptSessionId: sid, reason: "PT session completed", performedBy: staffIds[tk],
        occurredAt: isoAt(d, 12, 0),
      });
    }
    if (status === "active" && chance(0.5)) {
      ptSessionRows.push({
        id: uid(), organisationId: orgId, memberId: m.id, trainerId: trainerProfileId[tk],
        ptPackageId: pkgId, scheduledAt: isoAt(addDays(DEMO_TODAY, randInt(1, 7)), 9, 0),
        completedAt: null, status: "scheduled", creditsCharged: 0, notes: null,
      });
    }
    m.lastPaymentId = pay.id;
  }
  // Two pending PT packages (payment recorded, awaiting Finance).
  for (const m of sample(members.filter((x) => x.persona === "active" && x.joinDate <= "2026-10-31"), 2)) {
    const tk = assignedTrainerByMember.get(m.idx) ?? pick([...trainerKeys]);
    const credits = 10;
    const pkgId = uid();
    const recDate = addDays(DEMO_TODAY, -randInt(1, 3));
    const pay = newPayment({
      memberIdx: m.idx, purpose: "pt_package", planId: null,
      ptPackageId: pkgId, retailProductId: null, retailQty: null,
      method: weighted(METHOD_POOL), amountMinor: credits * ptSessionPrice[tk],
      status: "pending_verification", recordedBy: pick(frontDesks), verifiedBy: null,
      recordedAt: isoAt(recDate), verifiedAt: null, rejectedReason: null,
    });
    ptRows.push({
      id: pkgId, organisationId: orgId, memberId: m.id, branchId: m.homeBranchId,
      name: `${credits}-session PT`, totalCredits: credits,
      priceMinor: credits * ptSessionPrice[tk], currencyCode: "NGN",
      purchasedPaymentId: null, trainerId: trainerProfileId[tk],
      validFrom: recDate, validUntil: addDays(recDate, 120), status: "pending_payment",
      createdAt: now, updatedAt: now,
    });
    void pay;
  }

  /* ---------- retail: products, stock simulation, sales payments ---------- */
  const PRODUCT_DEFS = [
    { sku: "WATER-500", name: "Water 500ml", priceMinor: 50_000, branch: mainBranchId, launch: "2026-01-05", popularity: 3 },
    { sku: "PROBAR-001", name: "Protein Bar", priceMinor: 250_000, branch: mainBranchId, launch: "2026-01-05", popularity: 3 },
    { sku: "EDRINK-001", name: "Energy Drink", priceMinor: 150_000, branch: mainBranchId, launch: "2026-02-01", popularity: 2 },
    { sku: "SHAKER-001", name: "Shaker Bottle", priceMinor: 600_000, branch: mainBranchId, launch: "2026-01-12", popularity: 1 },
    { sku: "TOWEL-001", name: "Gym Towel", priceMinor: 800_000, branch: mainBranchId, launch: "2026-03-02", popularity: 1 },
    { sku: "CREATINE-001", name: "Creatine 300g", priceMinor: 3_500_000, branch: mainBranchId, launch: "2026-02-15", popularity: 2 },
    { sku: "WHEY-001", name: "Whey Protein 1kg", priceMinor: 6_500_000, branch: mainBranchId, launch: "2026-01-19", popularity: 2 },
    { sku: "BAND-001", name: "Resistance Band Set", priceMinor: 1_200_000, branch: yabaBranchId, launch: "2026-04-06", popularity: 1 },
    { sku: "MAT-001", name: "Yoga Mat", priceMinor: 2_500_000, branch: mainBranchId, launch: "2026-03-16", popularity: 1 },
    { sku: "ROPE-001", name: "Skipping Rope", priceMinor: 700_000, branch: yabaBranchId, launch: "2026-05-04", popularity: 1 },
    { sku: "GRIP-001", name: "Hand Grip Trainer", priceMinor: 450_000, branch: mainBranchId, launch: "2026-06-01", popularity: 1 },
    { sku: "WATER-500-Y", name: "Water 500ml (Yaba)", priceMinor: 50_000, branch: yabaBranchId, launch: "2026-02-02", popularity: 2 },
  ];
  const productIdBySku: Record<string, string> = {};
  const productRows: typeof schema.retailProducts.$inferInsert[] = [];
  const movementRows: typeof schema.inventoryMovements.$inferInsert[] = [];
  const adjustmentAudits: typeof schema.auditLogs.$inferInsert[] = [];
  for (const p of PRODUCT_DEFS) {
    const pid = uid();
    productIdBySku[p.sku] = pid;
    productRows.push({
      id: pid, organisationId: orgId, branchId: p.branch, sku: p.sku, name: p.name,
      priceMinor: p.priceMinor, currencyCode: "NGN", isActive: true,
    });
    let stock = randInt(25, 70);
    movementRows.push({
      id: uid(), organisationId: orgId, branchId: p.branch, productId: pid, delta: stock,
      type: "opening", reason: "Opening stock (demo)", relatedPaymentId: null,
      performedBy: staffIds.manager, occurredAt: isoAt(p.launch, 9, 0),
    });
    // Monthly restocks + sales until today, keeping stock non-negative.
    let monthCursor = p.launch;
    const saleEvents: { date: string; qty: number }[] = [];
    while (monthCursor < DEMO_TODAY) {
      const restockQty = randInt(20, 50);
      stock += restockQty;
      movementRows.push({
        id: uid(), organisationId: orgId, branchId: p.branch, productId: pid, delta: restockQty,
        type: "restock", reason: "Monthly restock (demo)", relatedPaymentId: null,
        performedBy: staffIds.frontdesk, occurredAt: isoAt(monthCursor, 9, 0),
      });
      const salesThisMonth = randInt(1, 2) * p.popularity;
      for (let s = 0; s < salesThisMonth; s++) {
        const qty = randInt(1, 3);
        if (stock < qty) {
          stock += 30;
          movementRows.push({
            id: uid(), organisationId: orgId, branchId: p.branch, productId: pid, delta: 30,
            type: "restock", reason: "Restock before sale (demo)", relatedPaymentId: null,
            performedBy: staffIds.frontdesk, occurredAt: isoAt(monthCursor, 9, 30),
          });
        }
        stock -= qty;
        const saleDate = monthCursor; // sold within the restock month window below
        saleEvents.push({ date: saleDate, qty });
        const member = pick(members.filter((mm) => mm.joinDate <= saleDate));
        const pay = newPayment({
          memberIdx: member.idx, purpose: "retail", planId: null,
          ptPackageId: null, retailProductId: pid, retailQty: qty,
          method: weighted(METHOD_POOL), amountMinor: p.priceMinor * qty,
          status: "verified", recordedBy: pick(frontDesks), verifiedBy: pick(verifiers),
          recordedAt: isoAt(saleDate), verifiedAt: isoAt(saleDate, 12, 0), rejectedReason: null,
        });
        movementRows.push({
          id: uid(), organisationId: orgId, branchId: p.branch, productId: pid, delta: -qty,
          type: "sale", reason: "Retail sale (demo)", relatedPaymentId: pay.id,
          performedBy: pick(frontDesks), occurredAt: isoAt(saleDate, 12, 0),
        });
      }
      // Advance ~30 days with jitter, staying inside the demo year.
      const next = addDays(monthCursor, randInt(24, 36));
      if (next <= monthCursor || next > DEMO_TODAY) break;
      monthCursor = next;
    }
    if (chance(0.7) && stock > 5) {
      const dmg = randInt(1, 3);
      stock -= dmg;
      const dmgDate = addDays(minDate(DEMO_TODAY, addDays(p.launch, 90)), 0);
      movementRows.push({
        id: uid(), organisationId: orgId, branchId: p.branch, productId: pid, delta: -dmg,
        type: "damage", reason: "Damaged packaging (demo)", relatedPaymentId: null,
        performedBy: staffIds.manager, occurredAt: isoAt(dmgDate, 9, 0),
      });
      adjustmentAudits.push({
        id: uid(), organisationId: orgId, branchId: p.branch, actorUserId: staffIds.manager,
        action: "inventory.adjusted", entityType: "retail_product", entityId: pid,
        memberId: null, beforeJson: JSON.stringify({ stock: stock + dmg }),
        afterJson: JSON.stringify({ stock }), reason: "Damaged packaging (demo)", createdAt: isoAt(dmgDate, 9, 5),
      });
    }
  }

  /* ---------- receipts (chronological) + reversals ---------- */
  const verifiedPayments = payments
    .filter((p) => p.status === "verified")
    .sort((a, b) => String(a.verifiedAt).localeCompare(String(b.verifiedAt)));
  const reversalPaymentIds = new Set(
    sample(verifiedPayments.filter((p) => String(p.verifiedAt) < "2026-10-01"), 2).map((p) => p.id),
  );
  const receiptByPayment = new Map<string, string>();
  const receiptRows: typeof schema.receipts.$inferInsert[] = [];
  verifiedPayments.forEach((p, i) => {
    const num = `FG-RCP-${String(i + 1).padStart(6, "0")}`;
    receiptByPayment.set(p.id, num);
    receiptRows.push({
      id: uid(), organisationId: orgId, paymentId: p.id, receiptNumber: num,
      issuedBy: p.verifiedBy ?? staffIds.finance, issuedAt: p.verifiedAt ?? now,
      isVoid: reversalPaymentIds.has(p.id),
    });
  });
  const reversalRows: typeof schema.paymentReversals.$inferInsert[] = [];
  for (const p of payments) {
    if (!reversalPaymentIds.has(p.id)) continue;
    reversalRows.push({
      id: uid(), organisationId: orgId, paymentId: p.id, type: "void",
      amountMinor: p.amountMinor, reason: "Recorded in error, reversed (demo)",
      performedBy: staffIds.finance, occurredAt: isoAt(addDays(String(p.verifiedAt).slice(0, 10), randInt(1, 5)), 10, 0),
    });
  }

  /* ---------- attendance ---------- */
  const attendanceRows: typeof schema.attendanceCheckins.$inferInsert[] = [];
  let attSeq = 0;
  const inFreeze = (m: MemberSim, date: string) =>
    m.freezeIntervals.some((f) => date >= f.start && date < addDays(f.start, f.days));
  for (const m of members) {
    const endCap = m.persona === "expired" ? minDate(m.endsOn, DEMO_TODAY) : DEMO_TODAY;
    let cursor = addDays(m.startDate, randInt(0, 3));
    let count = 0;
    while (cursor <= endCap && count < 70) {
      if (inFreeze(m, cursor)) {
        cursor = addDays(cursor, Math.max(1, diffDays(cursor, m.freezeIntervals.find((f) => cursor >= f.start && cursor < addDays(f.start, f.days))!.start) ? 1 : 1));
        const iv = m.freezeIntervals.find((f) => cursor >= f.start && cursor < addDays(f.start, f.days));
        cursor = iv ? addDays(iv.start, iv.days) : addDays(cursor, 1);
        continue;
      }
      if (m.suspensionStart && cursor >= m.suspensionStart) break;
      attendanceRows.push({
        id: uid(), organisationId: orgId, branchId: chance(0.1) ? yabaBranchId : m.homeBranchId,
        memberId: m.id, membershipId: m.membershipId, credentialId: null,
        decision: "allowed", denialReason: null,
        scannedBy: pick(frontDesks), idempotencyKey: `seed-att-${attSeq++}`,
        checkedInAt: isoAt(cursor, randInt(6, 20), randInt(0, 59)),
      });
      count += 1;
      cursor = addDays(cursor, m.persona === "expired" ? randInt(3, 8) : randInt(2, 5));
    }
    // Denied attempts for restricted members.
    const deniedCases: { date: string; reason: string }[] = [];
    if (m.persona === "frozen" && m.freezeIntervals[0]) {
      deniedCases.push({ date: addDays(m.freezeIntervals[0].start, randInt(1, 5)), reason: "frozen" });
    }
    if (m.persona === "expired") {
      const d = addDays(m.endsOn, randInt(3, 25));
      if (d <= DEMO_TODAY) deniedCases.push({ date: d, reason: "expired" });
    }
    if (m.persona === "suspended" && m.suspensionStart) {
      deniedCases.push({ date: addDays(m.suspensionStart, randInt(1, 4)), reason: "suspended" });
    }
    for (const dc of deniedCases) {
      if (dc.date > DEMO_TODAY) continue;
      attendanceRows.push({
        id: uid(), organisationId: orgId, branchId: m.homeBranchId, memberId: m.id,
        membershipId: m.membershipId, credentialId: null, decision: "denied",
        denialReason: dc.reason, scannedBy: pick(frontDesks),
        idempotencyKey: `seed-att-${attSeq++}`, checkedInAt: isoAt(dc.date, randInt(7, 19), randInt(0, 59)),
      });
    }
  }

  /* ---------- classes: timetable, sessions, bookings ---------- */
  const CLASS_DEFS = [
    { name: "Strength Circuit", duration: 45, capacity: 20, room: "Main Hall", trainer: "trainer" },
    { name: "Morning Yoga", duration: 60, capacity: 18, room: "Studio B", trainer: "trainer2" },
    { name: "Spin Rush", duration: 45, capacity: 15, room: "Studio A", trainer: "trainer3" },
    { name: "HIIT Blast", duration: 30, capacity: 24, room: "Main Hall", trainer: "trainer" },
    { name: "Pilates Core", duration: 50, capacity: 14, room: "Studio B", trainer: "trainer2" },
    { name: "Boxing Fundamentals", duration: 60, capacity: 16, room: "Cage Zone", trainer: "trainer3" },
  ];
  const classTypeIds: Record<string, string> = {};
  for (const c of CLASS_DEFS) classTypeIds[c.name] = uid();
  await db.insert(schema.classTypes).values(
    CLASS_DEFS.map((c) => ({
      id: classTypeIds[c.name], organisationId: orgId, name: c.name,
      durationMinutes: c.duration, description: `${c.name} (demo)`, isActive: true,
    })),
  );
  // Weekly slots: [weekdayOffsetFromMonday, "HH:MM", classIndex]
  const SLOTS: [number, string, number][] = [
    [0, "07:00", 0], [0, "09:00", 1], [1, "18:30", 2], [2, "07:00", 3],
    [3, "17:30", 1], [4, "07:00", 0], [4, "12:00", 4], [5, "09:00", 2],
    [5, "10:00", 5], [6, "10:00", 1],
  ];
  const sessionRows: typeof schema.classSessions.$inferInsert[] = [];
  const bookingRows: typeof schema.classBookings.$inferInsert[] = [];
  const memberActiveOn = (m: MemberSim, date: string) =>
    m.persona !== "pending" &&
    m.joinDate <= date &&
    m.startDate <= date &&
    date <= (m.persona === "expired" ? m.endsOn : DEMO_TODAY) &&
    !inFreeze(m, date) &&
    !(m.suspensionStart && date >= m.suspensionStart);
  let monday = "2026-01-05";
  while (monday <= "2026-12-28") {
    for (const [offset, time, classIdx] of SLOTS) {
      const date = addDays(monday, offset);
      if (date > "2026-12-31") continue;
      const def = CLASS_DEFS[classIdx];
      const [hh, mm] = time.split(":").map(Number);
      const startsAt = `${date}T${pad(hh)}:${pad(mm)}:00.000Z`;
      const endsAt = new Date(new Date(startsAt).getTime() + def.duration * 60000).toISOString();
      const branchId = chance(0.12) ? yabaBranchId : mainBranchId;
      const sessionId = uid();
      const isPast = date < DEMO_TODAY;
      const eligible = members.filter((m) => memberActiveOn(m, date));
      const futureSoon = !isPast && date <= addDays(DEMO_TODAY, 14);
      let booked = 0;
      const sessionBookings: typeof schema.classBookings.$inferInsert[] = [];
      if (isPast && chance(0.6)) {
        booked = Math.min(eligible.length, Math.round(def.capacity * (0.25 + rng() * 0.7)));
        for (const m of sample(eligible, booked)) {
          sessionBookings.push({
            id: uid(), organisationId: orgId, sessionId, memberId: m.id, branchId,
            status: chance(0.88) ? "attended" : "no_show",
            bookedBy: chance(0.7) ? m.userId : pick(frontDesks),
            createdAt: isoAt(addDays(date, -randInt(0, 3)), randInt(8, 20), randInt(0, 59)),
            statusChangedAt: isoAt(date, hh, 0),
          });
        }
        if (chance(0.15)) {
          const extra = pick(eligible);
          if (!sessionBookings.some((b) => b.memberId === extra.id)) {
            sessionBookings.push({
              id: uid(), organisationId: orgId, sessionId, memberId: extra.id, branchId,
              status: "cancelled", bookedBy: extra.userId,
              createdAt: isoAt(addDays(date, -5), 10, 0), statusChangedAt: isoAt(addDays(date, -2), 10, 0),
            });
          }
        }
      } else if (futureSoon) {
        booked = Math.min(eligible.length, Math.round(def.capacity * (0.7 + rng() * 0.3)));
        for (const m of sample(eligible, booked)) {
          sessionBookings.push({
            id: uid(), organisationId: orgId, sessionId, memberId: m.id, branchId,
            status: "confirmed", bookedBy: chance(0.6) ? m.userId : pick(frontDesks),
            createdAt: isoAt(addDays(DEMO_TODAY, -randInt(0, 6)), randInt(8, 20), randInt(0, 59)),
            statusChangedAt: isoAt(DEMO_TODAY, 9, 0),
          });
        }
        if (booked >= def.capacity) {
          const rest = eligible.filter((m) => !sessionBookings.some((b) => b.memberId === m.id));
          for (const m of sample(rest, randInt(1, 3))) {
            sessionBookings.push({
              id: uid(), organisationId: orgId, sessionId, memberId: m.id, branchId,
              status: "waitlisted", bookedBy: m.userId,
              createdAt: isoAt(addDays(DEMO_TODAY, -randInt(0, 4)), randInt(8, 20), randInt(0, 59)),
              statusChangedAt: isoAt(DEMO_TODAY, 9, 0),
            });
          }
        }
      }
      const confirmedCount = sessionBookings.filter((b) => b.status !== "cancelled" && b.status !== "waitlisted").length;
      sessionRows.push({
        id: sessionId, organisationId: orgId, branchId, classTypeId: classTypeIds[def.name],
        trainerId: trainerProfileId[def.trainer], sessionDate: date, startsAt, endsAt,
        roomLabel: def.room, capacity: def.capacity,
        status: isPast ? "completed" : "scheduled", bookedCountCache: confirmedCount,
      });
      bookingRows.push(...sessionBookings);
    }
    monday = addDays(monday, 7);
  }

  /* ---------- assessments ---------- */
  const assessmentRows: typeof schema.assessments.$inferInsert[] = [];
  for (const m of sample(members.filter((x) => x.joinDate <= "2026-09-30"), 60)) {
    let weight = randInt(55, 105) + rng();
    let bodyFat = randInt(12, 36) + rng();
    let muscle = randInt(22, 44) + rng();
    let cursor = addDays(m.joinDate, randInt(7, 30));
    const count = randInt(2, 5);
    for (let i = 0; i < count && cursor <= DEMO_TODAY; i++) {
      const tk = assignedTrainerByMember.get(m.idx);
      assessmentRows.push({
        id: uid(), organisationId: orgId, memberId: m.id,
        trainerId: tk ? trainerProfileId[tk] : null,
        recordedBy: tk ? staffIds[tk] : staffIds.manager,
        assessedOn: cursor,
        weightKg: Math.round(weight * 10) / 10,
        bodyFatPct: Math.round(bodyFat * 10) / 10,
        muscleMassKg: Math.round(muscle * 10) / 10,
        notes: pick(["Demo assessment", "Monthly check-in (demo)", "Post-holiday review (demo)", null]),
        createdAt: isoAt(cursor, 10, 0), updatedAt: isoAt(cursor, 10, 0),
      });
      weight = Math.max(45, Math.min(130, weight + (rng() * 3 - 1.6)));
      bodyFat = Math.max(8, Math.min(45, bodyFat + (rng() * 2 - 1.2)));
      muscle = Math.max(18, Math.min(55, muscle + (rng() * 1.6 - 0.6)));
      cursor = addDays(cursor, randInt(30, 90));
    }
  }

  /* ---------- leads ---------- */
  const leadRows: typeof schema.leads.$inferInsert[] = [];
  const leadActivityRows: typeof schema.leadActivities.$inferInsert[] = [];
  const sortedMembers = [...members].sort((a, b) => a.joinDate.localeCompare(b.joinDate));
  for (const m of sortedMembers.slice(0, 62)) {
    const leadDate = addDays(m.joinDate, -randInt(0, 9));
    const leadId = uid();
    leadRows.push({
      id: leadId, organisationId: orgId, branchId: m.homeBranchId, fullName: m.fullName,
      phone: m.phone, email: m.email, source: pick(["walk_in", "referral", "social", "website"]),
      interestedIn: pick(["Monthly Flex", "Quarterly Fit", "Annual Pro", "Personal training", "Classes"]),
      status: "converted", ownerUserId: pick(frontDesks),
      nextFollowUpAt: null, lostReason: null, convertedMemberId: m.id,
      consentFollowUp: true, createdAt: isoAt(leadDate, 9, 0), updatedAt: isoAt(leadDate, 9, 0),
    });
    let cursor = addDays(leadDate, 1);
    const acts = randInt(1, 3);
    for (let i = 0; i < acts && cursor <= m.joinDate; i++) {
      leadActivityRows.push({
        id: uid(), organisationId: orgId, leadId, type: pick(["call", "visit", "trial", "note"]),
        outcome: "Spoke about goals and plans (demo)", notes: "Demo follow-up",
        performedBy: pick(frontDesks), occurredAt: isoAt(cursor, randInt(9, 17), randInt(0, 59)),
      });
      cursor = addDays(cursor, randInt(1, 3));
    }
  }
  const lostNames = combos.slice(115, 198); // 83 further fictional names for lost/open leads
  lostNames.forEach((name, i) => {
    const isOpen = i >= 48;
    const leadDate = isOpen
      ? dateStr(2026, randInt(11, 12), randInt(1, 20))
      : dateStr(2026, randInt(1, 10), randInt(1, 28));
    const leadId = uid();
    const status = isOpen
      ? weighted([["new", 30], ["contacted", 35], ["trial_booked", 20], ["qualified", 15]] as [string, number][])
      : "lost";
    leadRows.push({
      id: leadId, organisationId: orgId, branchId: chance(0.15) ? yabaBranchId : mainBranchId,
      fullName: name, phone: newPhone(), email: `${name.toLowerCase().replaceAll(" ", ".")}@forgefit.demo`,
      source: pick(["walk_in", "referral", "social", "website", "other"]),
      interestedIn: pick(["Monthly Flex", "Quarterly Fit", "Annual Pro", "Personal training", "Classes", null]),
      status, ownerUserId: pick(frontDesks),
      nextFollowUpAt: isOpen ? isoAt(addDays(leadDate, randInt(2, 10)), 10, 0) : null,
      lostReason: status === "lost" ? pick(["Price (demo)", "Location (demo)", "Went with another gym (demo)", "Timing (demo)"]) : null,
      convertedMemberId: null, consentFollowUp: chance(0.8),
      createdAt: isoAt(leadDate, 9, 0), updatedAt: isoAt(leadDate, 9, 0),
    });
    const acts = randInt(0, 3);
    let cursor = addDays(leadDate, 1);
    for (let i2 = 0; i2 < acts; i2++) {
      leadActivityRows.push({
        id: uid(), organisationId: orgId, leadId, type: pick(["call", "visit", "note", "trial"]),
        outcome: status === "lost" ? "No longer interested (demo)" : "Follow-up scheduled (demo)",
        notes: "Demo follow-up", performedBy: pick(frontDesks),
        occurredAt: isoAt(cursor, randInt(9, 17), randInt(0, 59)),
      });
      cursor = addDays(cursor, randInt(1, 4));
    }
  });

  /* ---------- equipment & tickets ---------- */
  const EQUIPMENT_DEFS = [
    ["Treadmill 01", "Cardio", "Cardio zone"], ["Treadmill 02", "Cardio", "Cardio zone"],
    ["Treadmill 03", "Cardio", "Cardio zone"], ["Elliptical 01", "Cardio", "Cardio zone"],
    ["Spin Bike 01", "Cycling", "Studio A"], ["Spin Bike 02", "Cycling", "Studio A"],
    ["Rowing Machine", "Cardio", "Cardio zone"], ["Squat Rack 01", "Strength", "Weights area"],
    ["Squat Rack 02", "Strength", "Weights area"], ["Leg Press", "Strength", "Weights area"],
    ["Bench Press Station", "Strength", "Weights area"], ["Dumbbell Rack", "Strength", "Weights area"],
    ["Kettlebell Set", "Functional", "Functional zone"], ["Battle Ropes", "Functional", "Functional zone"],
    ["Smith Machine", "Strength", "Weights area"], ["Cable Station", "Strength", "Weights area"],
    ["Treadmill 04", "Cardio", "Cardio zone"], ["Elliptical 02", "Cardio", "Yaba cardio corner"],
  ] as const;
  const equipmentRows: typeof schema.equipment.$inferInsert[] = [];
  const equipmentIds: string[] = [];
  EQUIPMENT_DEFS.forEach(([name, category, location], i) => {
    const id = uid();
    equipmentIds.push(id);
    const isYabaItem = i === EQUIPMENT_DEFS.length - 1;
    equipmentRows.push({
      id, organisationId: orgId, branchId: isYabaItem ? yabaBranchId : mainBranchId,
      name, category, locationLabel: location,
      status: name === "Elliptical 01" ? "out_of_service" : name === "Cable Station" ? "retired" : "in_service",
      purchasedOn: dateStr(randInt(2024, 2025), randInt(1, 12), randInt(1, 28)), notes: "Demo equipment",
    });
  });
  const ISSUES = [
    "Belt makes noise at high speed (demo)", "Display flickers at start-up (demo)",
    "Seat adjustment stuck (demo)", "Handlebar wobbles (demo)", "Cable fraying near pulley (demo)",
    "Fan stopped working (demo)", "Erratic heart-rate reading (demo)", "Padding torn (demo)",
  ];
  const ticketRows: typeof schema.maintenanceTickets.$inferInsert[] = [];
  const ticketEquipment = sample(equipmentIds, 26);
  ticketEquipment.forEach((eqId, i) => {
    const created = dateStr(2026, randInt(1, 12), randInt(1, 28));
    const status = i < 19 ? "resolved" : i < 23 ? "in_progress" : "open";
    const eqRow = equipmentRows.find((e) => e.id === eqId)!;
    ticketRows.push({
      id: uid(), organisationId: orgId, branchId: eqRow.branchId, equipmentId: eqId,
      reportedBy: pick([...frontDesks, staffIds.trainer, staffIds.trainer3]),
      issue: pick(ISSUES), status, priority: pick(["low", "normal", "normal", "high"]),
      resolvedAt: status === "resolved" ? isoAt(addDays(created, randInt(1, 14)), 12, 0) : null,
      createdAt: isoAt(created, 9, 0), updatedAt: isoAt(created, 9, 0),
    });
  });

  /* ---------- notifications (recent, user-facing) ---------- */
  const notificationRows: typeof schema.notifications.$inferInsert[] = [];
  for (const p of payments.filter((x) => x.status === "verified" && String(x.verifiedAt) >= addDays(DEMO_TODAY, -7)).slice(0, 10)) {
    notificationRows.push({
      id: uid(), organisationId: orgId, userId: members[p.memberIdx].userId,
      type: "payment_verified", title: "Payment verified",
      body: `Receipt ${receiptByPayment.get(p.id) ?? ""} was issued for your payment.`,
      entityRef: `payment:${p.id}`, readAt: null, createdAt: p.verifiedAt ?? now,
    });
  }
  for (const b of bookingRows.filter((x) => x.status === "confirmed").slice(0, 15)) {
    const mem = members.find((m) => m.id === b.memberId);
    if (mem) {
      notificationRows.push({
        id: uid(), organisationId: orgId, userId: mem.userId, type: "booking_confirmed",
        title: "Class booked", body: "Your place in an upcoming class is confirmed.",
        entityRef: `class_booking:${b.id}`, readAt: null, createdAt: isoAt(addDays(DEMO_TODAY, -randInt(0, 3)), 10, 0),
      });
    }
  }

  /* ---------- audit rows ---------- */
  for (const p of verifiedPayments) {
    auditRows.push({
      id: uid(), organisationId: orgId, branchId: members[p.memberIdx].homeBranchId,
      actorUserId: p.verifiedBy ?? staffIds.finance, action: "payment.verified",
      entityType: "payment", entityId: p.id, memberId: members[p.memberIdx].id,
      beforeJson: JSON.stringify({ status: "pending_verification" }),
      afterJson: JSON.stringify({
        status: "verified", amountMinor: p.amountMinor, currency: "NGN",
        receiptNumber: receiptByPayment.get(p.id),
      }),
      reason: null, createdAt: p.verifiedAt ?? now,
    });
  }
  for (const e of eventRows) {
    if (!["frozen", "unfrozen", "suspended", "expired"].includes(e.type)) continue;
    auditRows.push({
      id: uid(), organisationId: orgId, branchId: members.find((m) => m.id === e.memberId)?.homeBranchId ?? mainBranchId,
      actorUserId: e.performedBy, action: `membership.${e.type}`,
      entityType: "membership", entityId: e.memberMembershipId, memberId: e.memberId,
      beforeJson: JSON.stringify({ endsOn: e.beforeEndsOn }),
      afterJson: JSON.stringify({ endsOn: e.afterEndsOn, status: e.type }),
      reason: e.reason, createdAt: e.occurredAt,
    });
  }
  auditRows.push(...adjustmentAudits);

  /* ---------- insert everything (FK-safe order) ---------- */
  await insertMany(schema.members, []); // (inserted above per-member for user FKs)
  const paymentInsertRows = payments.map((p) => ({
    id: p.id, organisationId: orgId,
    branchId: members[p.memberIdx].homeBranchId,
    memberId: members[p.memberIdx].id,
    memberMembershipId: p.purpose === "membership" || p.purpose === "renewal" ? members[p.memberIdx].membershipId : null,
    planId: p.planId, ptPackageId: p.ptPackageId,
    retailProductId: p.retailProductId, retailQty: p.retailQty,
    purpose: p.purpose, method: p.method, amountMinor: p.amountMinor,
    currencyCode: "NGN", status: p.status,
    recordedBy: p.recordedBy, recordedAt: p.recordedAt,
    verifiedBy: p.verifiedBy, verifiedAt: p.verifiedAt,
    rejectedReason: p.rejectedReason, externalReference: p.externalReference,
    proofNote: null, createdAt: p.recordedAt, updatedAt: p.verifiedAt ?? p.recordedAt,
  }));
  // Profile label must agree with the simulated membership: a member whose
  // paid period is still current is "active" even if their churn persona
  // was assigned an inactive profile earlier (e.g. Adaeze Okafor).
  for (const m of members) {
    if (m.status !== "expired" && m.profileStatus !== "active") {
      m.profileStatus = "active";
      await db.update(schema.members).set({ status: "active" }).where(eq(schema.members.id, m.id));
    }
  }

  // FK-safe order: memberships / PT packages / retail products first with
  // their circular payment links nulled, payments next, then backfill.
  await insertMany(schema.memberMemberships, membershipRows.map((r) => ({ ...r, sourcePaymentId: null })));
  await insertMany(schema.retailProducts, productRows);
  await insertMany(schema.ptPackages, ptRows.map((r) => ({ ...r, purchasedPaymentId: null })));
  await insertMany(schema.paymentRecords, paymentInsertRows);
  await insertMany(schema.receipts, receiptRows);
  await insertMany(schema.paymentReversals, reversalRows);
  for (const r of membershipRows) {
    if (r.sourcePaymentId) {
      await db.update(schema.memberMemberships).set({ sourcePaymentId: r.sourcePaymentId }).where(eq(schema.memberMemberships.id, r.id));
    }
  }
  for (const r of ptRows) {
    if (r.purchasedPaymentId) {
      await db.update(schema.ptPackages).set({ purchasedPaymentId: r.purchasedPaymentId }).where(eq(schema.ptPackages.id, r.id));
    }
  }
  await insertMany(schema.membershipEvents, eventRows);
  await insertMany(schema.leads, leadRows);
  await insertMany(schema.leadActivities, leadActivityRows);
  await insertMany(schema.attendanceCheckins, attendanceRows);
  await insertMany(schema.classSessions, sessionRows);
  await insertMany(schema.classBookings, bookingRows);
  await insertMany(schema.trainerAssignments, assignmentRows);
  await insertMany(schema.ptSessions, ptSessionRows);
  await insertMany(schema.ptCreditLedger, ledgerRows);
  await insertMany(schema.assessments, assessmentRows);
  await insertMany(schema.equipment, equipmentRows);
  await insertMany(schema.maintenanceTickets, ticketRows);
  await insertMany(schema.inventoryMovements, movementRows);
  await insertMany(schema.notifications, notificationRows);
  await insertMany(schema.auditLogs, auditRows);
  await db.insert(schema.orgSettings).values([
    { organisationId: orgId, key: "payment_methods", value: JSON.stringify(["cash", "pos_card", "bank_transfer", "ussd", "mobile_money", "other"]), updatedBy: staffIds.owner, updatedAt: now },
    { organisationId: orgId, key: "receipt_prefix", value: "FG-RCP-", updatedBy: staffIds.owner, updatedAt: now },
    { organisationId: orgId, key: "late_cancel_hours", value: "4", updatedBy: staffIds.owner, updatedAt: now },
  ]);

  // Authentic retention flags/tasks from the real rules engine.
  const retention = await evaluateRetention(orgId, staffIds.manager);

  const byMonth = COUNTS.map((_, i) => members.filter((m) => m.joinDate.slice(0, 7) === `2026-${pad(i + 1)}`).length);
  console.log("ForgeFit OS realistic demo seeded (deterministic, Jan–Dec 2026).");
  console.log(`Staff accounts: ${STAFF.length} · Member accounts: ${members.length} · Total logins: ${STAFF.length + members.length}`);
  console.log(`Cumulative members by month: ${byMonth.join(", ")} (cumulative ${byMonth.reduce((a, b) => a + b, 0)} by Dec)`);
  console.log(`Payments: ${payments.length} · Receipts: ${receiptRows.length} · Attendance rows: ${attendanceRows.length}`);
  console.log(`Classes: ${sessionRows.length} sessions, ${bookingRows.length} bookings · PT packages: ${ptRows.length} · Assessments: ${assessmentRows.length}`);
  console.log(`Leads: ${leadRows.length} · Tickets: ${ticketRows.length} · Retention flags created: ${retention.created}`);
  console.log(`Password for every seeded account: ${DEMO_PASSWORD}`);
  for (const s of STAFF) console.log(`  staff  ${s.email}`);
  console.log("  members: firstname.lastname@forgefit.demo, codes FG-1001..FG-1100");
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
