import { createHmac, createHash } from "node:crypto";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "./db";
import { addDays, diffDays, newId, nowIso, todayInTz } from "./core";
import {
  branchAllowed,
  isOwner,
  requirePermission,
  writeAudit,
  type Principal,
} from "./principal";
import {
  attendanceCheckins,
  auditLogs,
  branches,
  classBookings,
  classSessions,
  inventoryMovements,
  leads,
  memberMemberships,
  membershipEvents,
  membershipPlans,
  members,
  notifications,
  organisations,
  paymentRecords,
  ptCreditLedger,
  ptPackages,
  ptSessions,
  qrCredentials,
  receipts,
  retentionFlags,
  staffTasks,
  trainerProfiles,
} from "@/db/schema";

export async function primaryBranchId(p: Principal): Promise<string> {
  if (p.branchIds.length > 0) return p.branchIds[0];
  const [b] = await db
    .select({ id: branches.id })
    .from(branches)
    .where(eq(branches.organisationId, p.organisationId))
    .limit(1);
  if (!b) throw new Error("No branch configured for this organisation");
  return b.id;
}

export async function liveMembershipForMember(memberId: string) {
  const rows = await db
    .select()
    .from(memberMemberships)
    .where(eq(memberMemberships.memberId, memberId))
    .orderBy(desc(memberMemberships.createdAt));
  return (
    rows.find((r) =>
      ["active", "frozen", "suspended", "pending_payment"].includes(
        r.lifecycleStatus,
      ),
    ) ?? null
  );
}

export function effectiveStatus(
  m: { lifecycleStatus: string; endsOn: string } | null,
  today: string,
): string {
  if (!m) return "none";
  if (
    (m.lifecycleStatus === "active" || m.lifecycleStatus === "frozen") &&
    m.endsOn < today
  ) {
    return "expired";
  }
  return m.lifecycleStatus;
}

export function membershipAllowsAccess(
  m: { lifecycleStatus: string; endsOn: string; startsOn: string } | null,
  today: string,
): { allowed: boolean; reason: string | null } {
  if (!m) return { allowed: false, reason: "no_membership" };
  const eff = effectiveStatus(m, today);
  if (eff === "expired") return { allowed: false, reason: "expired" };
  if (eff === "frozen") return { allowed: false, reason: "frozen" };
  if (eff === "suspended") return { allowed: false, reason: "suspended" };
  if (eff === "pending_payment")
    return { allowed: false, reason: "pending_payment" };
  if (eff === "cancelled") return { allowed: false, reason: "cancelled" };
  if (today < m.startsOn) return { allowed: false, reason: "not_started" };
  return { allowed: true, reason: null };
}

function qrSecret(): string {
  return (
    process.env.QR_SECRET ??
    process.env.BETTER_AUTH_SECRET ??
    "forgefit-local-demo-secret-not-for-production-0123456789"
  );
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Issue a short-lived (2 minute) signed QR token for a member portal display. */
export async function issueQrToken(
  organisationId: string,
  memberId: string,
): Promise<string> {
  const expiresAtMs = Date.now() + 2 * 60 * 1000;
  const payload = `${memberId}.${organisationId}.${expiresAtMs}.${newId()}`;
  const sig = createHmac("sha256", qrSecret()).update(payload).digest("hex");
  const token = `${payload}.${sig}`;
  await db.insert(qrCredentials).values({
    id: newId(),
    organisationId,
    memberId,
    tokenHash: hashToken(token),
    issuedAt: nowIso(),
    expiresAt: new Date(expiresAtMs).toISOString(),
    revokedAt: null,
    lastUsedAt: null,
  });
  return token;
}

export function verifyQrToken(token: string): {
  memberId: string;
  organisationId: string;
  expiresAtMs: number;
} | null {
  const parts = token.trim().split(".");
  if (parts.length !== 5) return null;
  const [memberId, organisationId, exp, nonce, sig] = parts;
  const payload = `${memberId}.${organisationId}.${exp}.${nonce}`;
  const expected = createHmac("sha256", qrSecret()).update(payload).digest("hex");
  if (sig !== expected) return null;
  const expiresAtMs = Number(exp);
  if (!Number.isFinite(expiresAtMs) || Date.now() > expiresAtMs) return null;
  return { memberId, organisationId, expiresAtMs };
}

export async function checkInByToken(
  p: Principal,
  branchId: string,
  token: string,
): Promise<{ allowed: boolean; reason: string; memberName?: string }> {
  requirePermission(p, "attendance.checkin");
  if (!branchAllowed(p, branchId)) throw new Error("Branch access denied");
  const today = todayInTz();
  const now = nowIso();
  const minuteBucket = Math.floor(Date.now() / 60000);
  const idempotencyKey = hashToken(`${token.trim()}:${minuteBucket}`);

  const record = async (
    memberId: string,
    membershipId: string | null,
    credentialId: string | null,
    decision: string,
    reason: string | null,
  ) => {
    try {
      await db.insert(attendanceCheckins).values({
        id: newId(),
        organisationId: p.organisationId,
        branchId,
        memberId,
        membershipId,
        credentialId,
        decision,
        denialReason: reason,
        scannedBy: p.userId,
        idempotencyKey,
        checkedInAt: now,
      });
      return true;
    } catch {
      return false; // duplicate within window — return original decision below
    }
  };

  const parsed = verifyQrToken(token);
  if (!parsed || parsed.organisationId !== p.organisationId) {
    return { allowed: false, reason: "unknown_or_expired_token" };
  }
  const [cred] = await db
    .select()
    .from(qrCredentials)
    .where(eq(qrCredentials.tokenHash, hashToken(token.trim())))
    .limit(1);
  if (!cred || cred.revokedAt || cred.expiresAt < now) {
    return { allowed: false, reason: "unknown_or_expired_token" };
  }
  const [member] = await db
    .select()
    .from(members)
    .where(eq(members.id, parsed.memberId))
    .limit(1);
  if (!member) return { allowed: false, reason: "unknown_member" };

  const membership = await liveMembershipForMember(member.id);
  const access =
    member.status !== "active"
      ? { allowed: false, reason: "member_inactive" }
      : membershipAllowsAccess(membership, today);

  await record(
    member.id,
    membership?.id ?? null,
    cred.id,
    access.allowed ? "allowed" : "denied",
    access.reason,
  );
  if (access.allowed) {
    await db
      .update(qrCredentials)
      .set({ lastUsedAt: now })
      .where(eq(qrCredentials.id, cred.id));
  }
  return {
    allowed: access.allowed,
    reason: access.reason ?? "allowed",
    memberName: member.fullName,
  };
}

export async function manualCheckIn(
  p: Principal,
  branchId: string,
  memberId: string,
): Promise<{ allowed: boolean; reason: string; memberName?: string }> {
  requirePermission(p, "attendance.manual_checkin");
  if (!branchAllowed(p, branchId)) throw new Error("Branch access denied");
  const today = todayInTz();
  const [member] = await db
    .select()
    .from(members)
    .where(
      and(
        eq(members.id, memberId),
        eq(members.organisationId, p.organisationId),
      ),
    )
    .limit(1);
  if (!member) throw new Error("Member not found in this organisation");
  const membership = await liveMembershipForMember(member.id);
  const access =
    member.status !== "active"
      ? { allowed: false, reason: "member_inactive" }
      : membershipAllowsAccess(membership, today);
  const minuteBucket = Math.floor(Date.now() / 60000);
  try {
    await db.insert(attendanceCheckins).values({
      id: newId(),
      organisationId: p.organisationId,
      branchId,
      memberId: member.id,
      membershipId: membership?.id ?? null,
      credentialId: null,
      decision: access.allowed ? "allowed" : "denied",
      denialReason: access.reason,
      scannedBy: p.userId,
      idempotencyKey: hashToken(`manual:${member.id}:${p.userId}:${minuteBucket}`),
      checkedInAt: nowIso(),
    });
  } catch {
    /* duplicate manual check-in in same minute — idempotent */
  }
  if (access.allowed) {
    await writeAudit(db, p, {
      action: "attendance.manual_checkin",
      entityType: "attendance",
      entityId: member.id,
      branchId,
      memberId: member.id,
      after: { decision: "allowed" },
    });
  }
  return {
    allowed: access.allowed,
    reason: access.reason ?? "allowed",
    memberName: member.fullName,
  };
}

export async function verifyPayment(
  p: Principal,
  paymentId: string,
  overrideSelfVerify: boolean,
  overrideReason?: string,
): Promise<{ receiptNumber: string }> {
  requirePermission(p, "payments.verify");
  const [payment] = await db
    .select()
    .from(paymentRecords)
    .where(
      and(
        eq(paymentRecords.id, paymentId),
        eq(paymentRecords.organisationId, p.organisationId),
      ),
    )
    .limit(1);
  if (!payment) throw new Error("Payment not found");
  if (payment.status !== "pending_verification")
    throw new Error(`Payment is already ${payment.status}`);
  if (payment.recordedBy === p.userId) {
    if (!(isOwner(p) && overrideSelfVerify)) {
      throw new Error(
        "Segregation of duties: the recorder cannot verify their own payment. An owner override with a reason is required.",
      );
    }
    if (!overrideReason?.trim())
      throw new Error("Owner self-verify override requires a reason");
  }

  const today = todayInTz();
  const now = nowIso();

  // Pre-flight checks that must fail BEFORE any write. This matters most on
  // D1, where transaction() is emulated sequentially (no rollback).
  if (payment.purpose === "membership" && payment.planId) {
    const [plan] = await db
      .select()
      .from(membershipPlans)
      .where(eq(membershipPlans.id, payment.planId))
      .limit(1);
    if (!plan) throw new Error("Plan not found for this payment");
  }
  if (payment.purpose === "pt_package" && payment.ptPackageId) {
    const [pkg] = await db
      .select()
      .from(ptPackages)
      .where(eq(ptPackages.id, payment.ptPackageId))
      .limit(1);
    if (!pkg) throw new Error("PT package not found for this payment");
  }
  if (payment.purpose === "retail" && payment.retailProductId) {
    const qty = payment.retailQty ?? 1;
    const movements = await db
      .select({ delta: inventoryMovements.delta })
      .from(inventoryMovements)
      .where(eq(inventoryMovements.productId, payment.retailProductId));
    const stock = movements.reduce((s, m) => s + m.delta, 0);
    if (stock < qty) throw new Error(`Insufficient stock (have ${stock}, need ${qty})`);
  }

  return db.transaction(async (tx) => {
    const updated = await tx
      .update(paymentRecords)
      .set({
        status: "verified",
        verifiedBy: p.userId,
        verifiedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(paymentRecords.id, paymentId),
          eq(paymentRecords.status, "pending_verification"),
        ),
      )
      .returning({ id: paymentRecords.id });
    if (updated.length === 0) throw new Error("Payment was already decided");

    const existingReceipts = await tx
      .select({ id: receipts.id })
      .from(receipts)
      .where(eq(receipts.organisationId, p.organisationId));
    const receiptNumber = `FG-RCP-${String(existingReceipts.length + 1).padStart(6, "0")}`;
    await tx.insert(receipts).values({
      id: newId(),
      organisationId: p.organisationId,
      paymentId,
      receiptNumber,
      issuedBy: p.userId,
      issuedAt: now,
      isVoid: false,
    });

    if (payment.purpose === "membership" && payment.planId) {
      const [plan] = await tx
        .select()
        .from(membershipPlans)
        .where(eq(membershipPlans.id, payment.planId))
        .limit(1);
      if (!plan) throw new Error("Plan not found for this payment");
      const existing = await tx
        .select()
        .from(memberMemberships)
        .where(eq(memberMemberships.memberId, payment.memberId))
        .orderBy(desc(memberMemberships.createdAt));
      const live = existing.find((r) =>
        ["active", "frozen", "suspended", "pending_payment"].includes(
          r.lifecycleStatus,
        ),
      );
      if (live && live.lifecycleStatus === "pending_payment") {
        const endsOn = addDays(today, plan.durationDays - 1);
        await tx
          .update(memberMemberships)
          .set({
            lifecycleStatus: "active",
            startsOn: today,
            endsOn,
            sourcePaymentId: paymentId,
            updatedAt: now,
          })
          .where(eq(memberMemberships.id, live.id));
        await tx.insert(membershipEvents).values({
          id: newId(),
          organisationId: p.organisationId,
          memberMembershipId: live.id,
          memberId: payment.memberId,
          type: "purchased",
          deltaDays: plan.durationDays,
          beforeEndsOn: live.endsOn,
          afterEndsOn: endsOn,
          reason: "Payment verified",
          performedBy: p.userId,
          relatedPaymentId: paymentId,
          occurredAt: now,
        });
      } else if (
        live &&
        (live.lifecycleStatus === "active" ||
          live.lifecycleStatus === "frozen" ||
          live.lifecycleStatus === "suspended")
      ) {
        const base = live.endsOn < today ? today : addDays(live.endsOn, 1);
        const endsOn = addDays(base, plan.durationDays - 1);
        await tx
          .update(memberMemberships)
          .set({ endsOn, updatedAt: now, sourcePaymentId: paymentId })
          .where(eq(memberMemberships.id, live.id));
        await tx.insert(membershipEvents).values({
          id: newId(),
          organisationId: p.organisationId,
          memberMembershipId: live.id,
          memberId: payment.memberId,
          type: "renewed",
          deltaDays: plan.durationDays,
          beforeEndsOn: live.endsOn,
          afterEndsOn: endsOn,
          reason: "Renewal payment verified",
          performedBy: p.userId,
          relatedPaymentId: paymentId,
          occurredAt: now,
        });
      } else {
        const membershipId = newId();
        const endsOn = addDays(today, plan.durationDays - 1);
        await tx.insert(memberMemberships).values({
          id: membershipId,
          organisationId: p.organisationId,
          memberId: payment.memberId,
          planId: plan.id,
          branchId: payment.branchId,
          planNameSnapshot: plan.name,
          durationDaysSnapshot: plan.durationDays,
          priceMinorSnapshot: plan.priceMinor,
          currencyCode: plan.currencyCode,
          startsOn: today,
          endsOn,
          lifecycleStatus: "active",
          freezeDaysUsed: 0,
          sourcePaymentId: paymentId,
          createdAt: now,
          updatedAt: now,
        });
        await tx.insert(membershipEvents).values({
          id: newId(),
          organisationId: p.organisationId,
          memberMembershipId: membershipId,
          memberId: payment.memberId,
          type: "purchased",
          deltaDays: plan.durationDays,
          beforeEndsOn: null,
          afterEndsOn: endsOn,
          reason: "Payment verified",
          performedBy: p.userId,
          relatedPaymentId: paymentId,
          occurredAt: now,
        });
      }
    }

    if (payment.purpose === "pt_package" && payment.ptPackageId) {
      const [pkg] = await tx
        .select()
        .from(ptPackages)
        .where(eq(ptPackages.id, payment.ptPackageId))
        .limit(1);
      if (!pkg) throw new Error("PT package not found for this payment");
      await tx
        .update(ptPackages)
        .set({ status: "active", purchasedPaymentId: paymentId, updatedAt: now })
        .where(eq(ptPackages.id, pkg.id));
      await tx.insert(ptCreditLedger).values({
        id: newId(),
        organisationId: p.organisationId,
        ptPackageId: pkg.id,
        delta: pkg.totalCredits,
        type: "grant",
        ptSessionId: null,
        reason: `PT package payment verified (${receiptNumber})`,
        performedBy: p.userId,
        occurredAt: now,
      });
    }

    if (payment.purpose === "retail" && payment.retailProductId) {
      const qty = payment.retailQty ?? 1;
      const movements = await tx
        .select({ delta: inventoryMovements.delta })
        .from(inventoryMovements)
        .where(eq(inventoryMovements.productId, payment.retailProductId));
      const stock = movements.reduce((s, m) => s + m.delta, 0);
      if (stock < qty) throw new Error(`Insufficient stock (have ${stock}, need ${qty})`);
      await tx.insert(inventoryMovements).values({
        id: newId(),
        organisationId: p.organisationId,
        branchId: payment.branchId,
        productId: payment.retailProductId,
        delta: -qty,
        type: "sale",
        reason: `Retail sale (${receiptNumber})`,
        relatedPaymentId: paymentId,
        performedBy: p.userId,
        occurredAt: now,
      });
    }

    await tx.update(paymentRecords).set({ updatedAt: now }).where(eq(paymentRecords.id, paymentId));

    await writeAudit(tx, p, {
      action:
        payment.recordedBy === p.userId
          ? "payment.verified_self_override"
          : "payment.verified",
      entityType: "payment",
      entityId: paymentId,
      branchId: payment.branchId,
      memberId: payment.memberId,
      before: { status: "pending_verification" },
      after: {
        status: "verified",
        amountMinor: payment.amountMinor,
        currency: payment.currencyCode,
        receiptNumber,
      },
      reason: overrideReason ?? null,
    });

    return { receiptNumber };
  });
}

async function assertMembershipAccessForBooking(memberId: string) {
  const today = todayInTz();
  const [member] = await db
    .select()
    .from(members)
    .where(eq(members.id, memberId))
    .limit(1);
  if (!member || member.status !== "active")
    throw new Error("Member is not active");
  const membership = await liveMembershipForMember(memberId);
  const access = membershipAllowsAccess(membership, today);
  if (!access.allowed)
    throw new Error(`Member cannot book: membership is ${access.reason}`);
}

export async function bookClass(
  p: Principal,
  sessionId: string,
  memberId: string,
): Promise<{ status: string }> {
  requirePermission(p, "bookings.create");
  if (p.memberId && p.memberId !== memberId)
    throw new Error("Members can only book for themselves");
  await assertMembershipAccessForBooking(memberId);
  const [session] = await db
    .select()
    .from(classSessions)
    .where(
      and(
        eq(classSessions.id, sessionId),
        eq(classSessions.organisationId, p.organisationId),
      ),
    )
    .limit(1);
  if (!session) throw new Error("Class session not found");
  if (session.status !== "scheduled") throw new Error("Session is not bookable");
  if (session.sessionDate < todayInTz()) throw new Error("Session is in the past");

  const now = nowIso();
  return db.transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(classBookings)
      .where(
        and(
          eq(classBookings.sessionId, sessionId),
          eq(classBookings.memberId, memberId),
        ),
      );
    if (existing.some((b) => ["confirmed", "waitlisted"].includes(b.status)))
      throw new Error("Member already has a live booking for this session");

    const confirmed = await tx
      .select({ id: classBookings.id })
      .from(classBookings)
      .where(
        and(
          eq(classBookings.sessionId, sessionId),
          eq(classBookings.status, "confirmed"),
        ),
      );
    const status = confirmed.length < session.capacity ? "confirmed" : "waitlisted";
    await tx.insert(classBookings).values({
      id: newId(),
      organisationId: p.organisationId,
      sessionId,
      memberId,
      branchId: session.branchId,
      status,
      bookedBy: p.userId,
      createdAt: now,
      statusChangedAt: now,
    });
    const after = await tx
      .select({ id: classBookings.id })
      .from(classBookings)
      .where(
        and(
          eq(classBookings.sessionId, sessionId),
          eq(classBookings.status, "confirmed"),
        ),
      );
    await tx
      .update(classSessions)
      .set({ bookedCountCache: after.length })
      .where(eq(classSessions.id, sessionId));
    return { status };
  });
}

export async function cancelBooking(
  p: Principal,
  bookingId: string,
): Promise<void> {
  requirePermission(p, "bookings.cancel");
  const [booking] = await db
    .select()
    .from(classBookings)
    .where(
      and(
        eq(classBookings.id, bookingId),
        eq(classBookings.organisationId, p.organisationId),
      ),
    )
    .limit(1);
  if (!booking) throw new Error("Booking not found");
  if (p.memberId && booking.memberId !== p.memberId)
    throw new Error("Members can only cancel their own bookings");
  if (!["confirmed", "waitlisted"].includes(booking.status))
    throw new Error("Booking is not cancellable");

  const now = nowIso();
  await db.transaction(async (tx) => {
    await tx
      .update(classBookings)
      .set({ status: "cancelled", statusChangedAt: now })
      .where(eq(classBookings.id, bookingId));

    if (booking.status === "confirmed") {
      const [session] = await tx
        .select()
        .from(classSessions)
        .where(eq(classSessions.id, booking.sessionId))
        .limit(1);
      if (session && session.status === "scheduled") {
        const waitlisted = await tx
          .select()
          .from(classBookings)
          .where(
            and(
              eq(classBookings.sessionId, booking.sessionId),
              eq(classBookings.status, "waitlisted"),
            ),
          )
          .orderBy(asc(classBookings.createdAt));
        const today = todayInTz();
        for (const candidate of waitlisted) {
          const [member] = await tx
            .select()
            .from(members)
            .where(eq(members.id, candidate.memberId))
            .limit(1);
          if (!member || member.status !== "active") continue;
          const memberships = await tx
            .select()
            .from(memberMemberships)
            .where(eq(memberMemberships.memberId, candidate.memberId));
          const live = memberships.find((m) => m.lifecycleStatus === "active");
          if (!live || !membershipAllowsAccess(live, today).allowed) continue;
          await tx
            .update(classBookings)
            .set({ status: "confirmed", statusChangedAt: now })
            .where(eq(classBookings.id, candidate.id));
          if (member.userId) {
            await tx.insert(notifications).values({
              id: newId(),
              organisationId: p.organisationId,
              userId: member.userId,
              type: "booking_promoted",
              title: "You are off the waiting list",
              body: "A confirmed place opened in your class. See you there.",
              entityRef: `class_booking:${candidate.id}`,
              createdAt: now,
            });
          }
          await writeAudit(tx, p, {
            action: "booking.waitlist_promoted",
            entityType: "class_booking",
            entityId: candidate.id,
            branchId: candidate.branchId,
            memberId: candidate.memberId,
            after: { status: "confirmed" },
          });
          break;
        }
      }
    }

    const confirmed = await tx
      .select({ id: classBookings.id })
      .from(classBookings)
      .where(
        and(
          eq(classBookings.sessionId, booking.sessionId),
          eq(classBookings.status, "confirmed"),
        ),
      );
    await tx
      .update(classSessions)
      .set({ bookedCountCache: confirmed.length })
      .where(eq(classSessions.id, booking.sessionId));
  });
}

export async function completePtSession(
  p: Principal,
  ptPackageId: string,
  notes?: string,
): Promise<void> {
  requirePermission(p, "pt.deliver");
  const [pkg] = await db
    .select()
    .from(ptPackages)
    .where(
      and(
        eq(ptPackages.id, ptPackageId),
        eq(ptPackages.organisationId, p.organisationId),
      ),
    )
    .limit(1);
  if (!pkg) throw new Error("PT package not found");
  if (pkg.status !== "active") throw new Error("PT package is not active");
  const today = todayInTz();
  if (today < pkg.validFrom || today > pkg.validUntil)
    throw new Error("PT package is outside its validity window");

  const [trainer] = await db
    .select()
    .from(trainerProfiles)
    .where(eq(trainerProfiles.userId, p.userId))
    .limit(1);
  if (!trainer) throw new Error("Your user has no trainer profile");
  if (pkg.trainerId && pkg.trainerId !== trainer.id)
    throw new Error("This package is assigned to another trainer");

  const now = nowIso();
  await db.transaction(async (tx) => {
    const ledger = await tx
      .select({ delta: ptCreditLedger.delta })
      .from(ptCreditLedger)
      .where(eq(ptCreditLedger.ptPackageId, ptPackageId));
    const balance = ledger.reduce((s, r) => s + r.delta, 0);
    if (balance < 1) throw new Error("No PT credits remaining");

    const sessionId = newId();
    await tx.insert(ptSessions).values({
      id: sessionId,
      organisationId: p.organisationId,
      memberId: pkg.memberId,
      trainerId: trainer.id,
      ptPackageId,
      scheduledAt: now,
      completedAt: now,
      status: "completed",
      creditsCharged: 1,
      notes: notes ?? null,
    });
    await tx.insert(ptCreditLedger).values({
      id: newId(),
      organisationId: p.organisationId,
      ptPackageId,
      delta: -1,
      type: "session_spend",
      ptSessionId: sessionId,
      reason: "PT session completed",
      performedBy: p.userId,
      occurredAt: now,
    });
  });
}

export async function freezeMembership(
  p: Principal,
  membershipId: string,
  days: number,
  reason: string,
): Promise<void> {
  requirePermission(p, "memberships.freeze");
  if (!Number.isInteger(days) || days <= 0) throw new Error("Freeze days must be a positive whole number");
  const [m] = await db
    .select()
    .from(memberMemberships)
    .where(
      and(
        eq(memberMemberships.id, membershipId),
        eq(memberMemberships.organisationId, p.organisationId),
      ),
    )
    .limit(1);
  if (!m) throw new Error("Membership not found");
  if (m.lifecycleStatus !== "active") throw new Error("Only an active membership can be frozen");
  const [plan] = await db
    .select()
    .from(membershipPlans)
    .where(eq(membershipPlans.id, m.planId))
    .limit(1);
  const allowance = plan?.freezeAllowanceDays ?? 0;
  if (m.freezeDaysUsed + days > allowance && !reason.trim())
    throw new Error("Freeze exceeds the plan allowance — a manager reason is required");
  const now = nowIso();
  const newEnds = addDays(m.endsOn, days);
  await db.transaction(async (tx) => {
    await tx
      .update(memberMemberships)
      .set({
        lifecycleStatus: "frozen",
        endsOn: newEnds,
        freezeDaysUsed: m.freezeDaysUsed + days,
        updatedAt: now,
      })
      .where(eq(memberMemberships.id, membershipId));
    await tx.insert(membershipEvents).values({
      id: newId(),
      organisationId: p.organisationId,
      memberMembershipId: membershipId,
      memberId: m.memberId,
      type: "frozen",
      deltaDays: days,
      beforeEndsOn: m.endsOn,
      afterEndsOn: newEnds,
      reason,
      performedBy: p.userId,
      occurredAt: now,
    });
    await writeAudit(tx, p, {
      action: "membership.frozen",
      entityType: "membership",
      entityId: membershipId,
      branchId: m.branchId,
      memberId: m.memberId,
      before: { status: m.lifecycleStatus, endsOn: m.endsOn },
      after: { status: "frozen", endsOn: newEnds, freezeDaysUsed: m.freezeDaysUsed + days },
      reason,
    });
  });
}

export async function unfreezeMembership(
  p: Principal,
  membershipId: string,
  reason: string,
): Promise<void> {
  requirePermission(p, "memberships.unfreeze");
  const [m] = await db
    .select()
    .from(memberMemberships)
    .where(
      and(
        eq(memberMemberships.id, membershipId),
        eq(memberMemberships.organisationId, p.organisationId),
      ),
    )
    .limit(1);
  if (!m) throw new Error("Membership not found");
  if (m.lifecycleStatus !== "frozen") throw new Error("Membership is not frozen");
  const today = todayInTz();
  const newStatus = m.endsOn < today ? "expired" : "active";
  const now = nowIso();
  await db.transaction(async (tx) => {
    await tx
      .update(memberMemberships)
      .set({ lifecycleStatus: newStatus, updatedAt: now })
      .where(eq(memberMemberships.id, membershipId));
    await tx.insert(membershipEvents).values({
      id: newId(),
      organisationId: p.organisationId,
      memberMembershipId: membershipId,
      memberId: m.memberId,
      type: "unfrozen",
      deltaDays: 0,
      beforeEndsOn: m.endsOn,
      afterEndsOn: m.endsOn,
      reason: reason || "Unfrozen",
      performedBy: p.userId,
      occurredAt: now,
    });
    await writeAudit(tx, p, {
      action: "membership.unfrozen",
      entityType: "membership",
      entityId: membershipId,
      branchId: m.branchId,
      memberId: m.memberId,
      before: { status: "frozen" },
      after: { status: newStatus },
      reason,
    });
  });
}

export async function extendMembership(
  p: Principal,
  membershipId: string,
  deltaDays: number,
  reason: string,
): Promise<void> {
  requirePermission(p, "memberships.extend");
  if (!Number.isInteger(deltaDays) || deltaDays === 0)
    throw new Error("Extension days must be a non-zero whole number");
  if (!reason.trim()) throw new Error("An extension reason is required");
  const [m] = await db
    .select()
    .from(memberMemberships)
    .where(
      and(
        eq(memberMemberships.id, membershipId),
        eq(memberMemberships.organisationId, p.organisationId),
      ),
    )
    .limit(1);
  if (!m) throw new Error("Membership not found");
  const newEnds = addDays(m.endsOn, deltaDays);
  if (newEnds < m.startsOn) throw new Error("New end date would be before the start date");
  const now = nowIso();
  await db.transaction(async (tx) => {
    await tx
      .update(memberMemberships)
      .set({ endsOn: newEnds, updatedAt: now })
      .where(eq(memberMemberships.id, membershipId));
    await tx.insert(membershipEvents).values({
      id: newId(),
      organisationId: p.organisationId,
      memberMembershipId: membershipId,
      memberId: m.memberId,
      type: "extended",
      deltaDays,
      beforeEndsOn: m.endsOn,
      afterEndsOn: newEnds,
      reason,
      performedBy: p.userId,
      occurredAt: now,
    });
    await writeAudit(tx, p, {
      action: "membership.extended",
      entityType: "membership",
      entityId: membershipId,
      branchId: m.branchId,
      memberId: m.memberId,
      before: { endsOn: m.endsOn },
      after: { endsOn: newEnds },
      reason,
    });
  });
}

export async function evaluateRetention(
  organisationId: string,
  actorUserId: string,
): Promise<{ created: number; resolved: number }> {
  const [org] = await db
    .select()
    .from(organisations)
    .where(eq(organisations.id, organisationId))
    .limit(1);
  const today = todayInTz(org?.timezone ?? "Africa/Lagos");
  const now = nowIso();
  let created = 0;
  let resolved = 0;

  const allMembers = await db
    .select()
    .from(members)
    .where(eq(members.organisationId, organisationId));
  const allCheckins = await db
    .select()
    .from(attendanceCheckins)
    .where(
      and(
        eq(attendanceCheckins.organisationId, organisationId),
        eq(attendanceCheckins.decision, "allowed"),
      ),
    )
    .orderBy(desc(attendanceCheckins.checkedInAt));
  const lastCheckinByMember = new Map<string, string>();
  for (const c of allCheckins) {
    if (!lastCheckinByMember.has(c.memberId))
      lastCheckinByMember.set(c.memberId, c.checkedInAt.slice(0, 10));
  }

  for (const member of allMembers) {
    const membership = await liveMembershipForMember(member.id);
    const eff = effectiveStatus(membership, today);
    const packages = await db
      .select()
      .from(ptPackages)
      .where(
        and(
          eq(ptPackages.memberId, member.id),
          eq(ptPackages.status, "active"),
        ),
      );
    const pendingPayments = await db
      .select()
      .from(paymentRecords)
      .where(
        and(
          eq(paymentRecords.memberId, member.id),
          eq(paymentRecords.status, "pending_verification"),
        ),
      );

    type RuleHit = { code: string; threshold: number; facts: Record<string, unknown> };
    const hits: RuleHit[] = [];

    if (membership && (eff === "active" || eff === "frozen")) {
      const daysLeft = diffDays(today, membership.endsOn);
      if (daysLeft >= 0 && daysLeft <= 14)
        hits.push({
          code: "expiring_soon",
          threshold: 14,
          facts: { endsOn: membership.endsOn, daysUntilExpiry: daysLeft },
        });
      if (eff === "frozen" && daysLeft >= 0 && daysLeft <= 7)
        hits.push({
          code: "freeze_ending",
          threshold: 7,
          facts: { endsOn: membership.endsOn, daysUntilFreezeEnd: daysLeft },
        });
    }
    if (eff === "active") {
      const last = lastCheckinByMember.get(member.id);
      const dormantDays = last
        ? diffDays(last, today)
        : diffDays(member.joinedOn, today);
      if (dormantDays >= 21)
        hits.push({
          code: "dormant",
          threshold: 21,
          facts: { lastCheckIn: last ?? member.joinedOn, daysSilent: dormantDays },
        });
    }
    for (const pkg of packages) {
      const daysLeft = diffDays(today, pkg.validUntil);
      if (daysLeft >= 0 && daysLeft <= 14)
        hits.push({
          code: "pt_expiring_unused",
          threshold: 14,
          facts: { ptPackageId: pkg.id, validUntil: pkg.validUntil, daysLeft },
        });
    }
    const stalePending = pendingPayments.filter(
      (pp) => diffDays(pp.recordedAt.slice(0, 10), today) >= 2,
    );
    if (stalePending.length > 0)
      hits.push({
        code: "payment_pending_stale",
        threshold: 2,
        facts: { pendingPaymentIds: stalePending.map((x) => x.id), count: stalePending.length },
      });

    const openFlags = await db
      .select()
      .from(retentionFlags)
      .where(
        and(
          eq(retentionFlags.memberId, member.id),
          sql`${retentionFlags.status} IN ('open','acknowledged')`,
        ),
      );
    const hitCodes = new Set(hits.map((h) => h.code));

    for (const hit of hits) {
      const existing = openFlags.find((f) => f.ruleCode === hit.code);
      if (existing) {
        await db
          .update(retentionFlags)
          .set({
            thresholdValue: hit.threshold,
            observedFacts: JSON.stringify(hit.facts),
            evaluatedAt: now,
          })
          .where(eq(retentionFlags.id, existing.id));
      } else {
        const flagId = newId();
        await db.insert(retentionFlags).values({
          id: flagId,
          organisationId,
          memberId: member.id,
          ruleCode: hit.code,
          thresholdValue: hit.threshold,
          observedFacts: JSON.stringify(hit.facts),
          status: "open",
          evaluatedAt: now,
        });
        await db.insert(staffTasks).values({
          id: newId(),
          organisationId,
          branchId: member.homeBranchId,
          memberId: member.id,
          retentionFlagId: flagId,
          title: `Retention: ${member.fullName} (${hit.code.replaceAll("_", " ")})`,
          details: `Rule ${hit.code} triggered. Facts: ${JSON.stringify(hit.facts)}`,
          status: "open",
          assignedTo: null,
          createdAt: now,
          updatedAt: now,
        });
        created += 1;
      }
    }
    for (const flag of openFlags) {
      if (!hitCodes.has(flag.ruleCode)) {
        await db
          .update(retentionFlags)
          .set({ status: "resolved", resolvedAt: now, evaluatedAt: now })
          .where(eq(retentionFlags.id, flag.id));
        resolved += 1;
      }
    }
  }

  await db.insert(auditLogs).values({
    id: newId(),
    organisationId,
    branchId: null,
    actorUserId,
    action: "retention.evaluated",
    entityType: "system",
    entityId: organisationId,
    afterJson: JSON.stringify({ created, resolved }),
    createdAt: now,
  }).catch(() => undefined);

  return { created, resolved };
}

export async function convertLead(
  p: Principal,
  leadId: string,
): Promise<{ memberId: string }> {
  requirePermission(p, "leads.convert");
  const [lead] = await db
    .select()
    .from(leads)
    .where(
      and(eq(leads.id, leadId), eq(leads.organisationId, p.organisationId)),
    )
    .limit(1);
  if (!lead) throw new Error("Lead not found");
  if (lead.status === "converted" && lead.convertedMemberId)
    return { memberId: lead.convertedMemberId };
  if (lead.status === "lost")
    throw new Error("Reopen this lost lead before converting it");

  const now = nowIso();
  const today = todayInTz();
  return db.transaction(async (tx) => {
    const existingMembers = await tx
      .select({ id: members.id })
      .from(members)
      .where(eq(members.organisationId, p.organisationId));
    const memberId = newId();
    const memberCode = `FG-${1000 + existingMembers.length + 1}`;
    await tx.insert(members).values({
      id: memberId,
      organisationId: p.organisationId,
      homeBranchId: lead.branchId,
      userId: null,
      memberCode,
      fullName: lead.fullName,
      phone: lead.phone,
      email: lead.email,
      joinedOn: today,
      status: "active",
      createdAt: now,
      updatedAt: now,
    });
    await tx
      .update(leads)
      .set({ status: "converted", convertedMemberId: memberId, updatedAt: now })
      .where(eq(leads.id, leadId));
    await writeAudit(tx, p, {
      action: "lead.converted",
      entityType: "lead",
      entityId: leadId,
      branchId: lead.branchId,
      memberId,
      after: { memberCode },
    });
    return { memberId };
  });
}
