"use server";

import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  intVal,
  nairaToKobo,
  newId,
  nowIso,
  optStr,
  str,
  todayInTz,
} from "@/lib/core";
import {
  requirePermission,
  requirePrincipal,
  writeAudit,
} from "@/lib/principal";
import {
  bookClass,
  cancelBooking,
  checkInByToken,
  completePtSession,
  convertLead,
  evaluateRetention,
  extendMembership,
  freezeMembership,
  manualCheckIn,
  primaryBranchId,
  unfreezeMembership,
  verifyPayment,
} from "@/lib/services";
import {
  assessments,
  classSessions,
  classTypes,
  equipment,
  inventoryMovements,
  leads,
  maintenanceTickets,
  members,
  membershipPlans,
  paymentRecords,
  ptPackages,
  retentionFlags,
  retailProducts,
  staffTasks,
  trainerAssignments,
  trainerProfiles,
} from "@/db/schema";

function fail(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

function ok(path: string, message: string): never {
  redirect(`${path}?message=${encodeURIComponent(message)}`);
}

/**
 * redirect() (used by ok/fail above) works by THROWING a special
 * NEXT_REDIRECT error. Action bodies call ok/fail inside try/catch, so
 * without this guard the catch swallows the redirect and re-fails with
 * the literal message "NEXT_REDIRECT" — users then see no (or a gibberish)
 * toast. Every action catch must call this first.
 */
function rethrowIfRedirect(e: unknown): void {
  const digest = (e as { digest?: unknown } | null | undefined)?.digest;
  if (typeof digest === "string" && digest.startsWith("NEXT_REDIRECT")) throw e;
  if (e instanceof Error && e.message.startsWith("NEXT_REDIRECT")) throw e;
}

export async function signOutAction() {
  await getAuth().api.signOut({ headers: await headers() });
  redirect("/sign-in");
}

/* ---------------- Leads & members ---------------- */

export async function createLeadAction(formData: FormData) {
  const dest = "/dashboard/leads";
  try {
    const p = await requirePrincipal();
    requirePermission(p, "leads.create");
    const fullName = str(formData, "fullName");
    const phone = str(formData, "phone");
    if (!fullName || !phone) throw new Error("Name and phone are required");
    const branchId = optStr(formData, "branchId") ?? (await primaryBranchId(p));
    const nextFollowUp = optStr(formData, "nextFollowUpAt");
    await db.insert(leads).values({
      id: newId(),
      organisationId: p.organisationId,
      branchId,
      fullName,
      phone,
      email: optStr(formData, "email"),
      source: str(formData, "source") || "walk_in",
      interestedIn: optStr(formData, "interestedIn"),
      status: "new",
      ownerUserId: p.userId,
      nextFollowUpAt: nextFollowUp ? new Date(nextFollowUp).toISOString() : null,
      consentFollowUp: true,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    });
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Could not create lead");
  }
  revalidatePath(dest);
  ok(dest, "Lead captured.");
}

export async function updateLeadStatusAction(formData: FormData) {
  const dest = "/dashboard/leads";
  try {
    const p = await requirePrincipal();
    requirePermission(p, "leads.update");
    const leadId = str(formData, "leadId");
    const status = str(formData, "status");
    if (status === "lost" && !str(formData, "lostReason"))
      throw new Error("A reason is required to mark a lead lost");
    await db
      .update(leads)
      .set({
        status,
        lostReason: status === "lost" ? str(formData, "lostReason") : null,
        updatedAt: nowIso(),
      })
      .where(and(eq(leads.id, leadId), eq(leads.organisationId, p.organisationId)));
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Could not update lead");
  }
  revalidatePath(dest);
  ok(dest, "Lead updated.");
}

export async function convertLeadAction(formData: FormData) {
  try {
    const p = await requirePrincipal();
    await convertLead(p, str(formData, "leadId"));
  } catch (e) {
    rethrowIfRedirect(e);
    fail("/dashboard/leads", e instanceof Error ? e.message : "Conversion failed");
  }
  revalidatePath("/dashboard/leads");
  revalidatePath("/dashboard/members");
  ok("/dashboard/members", "Lead converted to member. Record a payment to activate access.");
}

export async function createMemberAction(formData: FormData) {
  const dest = "/dashboard/members";
  try {
    const p = await requirePrincipal();
    requirePermission(p, "members.create");
    const fullName = str(formData, "fullName");
    const phone = str(formData, "phone");
    if (!fullName || !phone) throw new Error("Name and phone are required");
    const count = (
      await db
        .select({ id: members.id })
        .from(members)
        .where(eq(members.organisationId, p.organisationId))
    ).length;
    const memberId = newId();
    await db.insert(members).values({
      id: memberId,
      organisationId: p.organisationId,
      homeBranchId: optStr(formData, "branchId") ?? (await primaryBranchId(p)),
      userId: null,
      memberCode: `FG-${1000 + count + 1}`,
      fullName,
      phone,
      email: optStr(formData, "email"),
      dateOfBirth: optStr(formData, "dateOfBirth"),
      emergencyContactName: optStr(formData, "emergencyContactName"),
      emergencyContactPhone: optStr(formData, "emergencyContactPhone"),
      joinedOn: todayInTz(),
      status: "active",
      createdAt: nowIso(),
      updatedAt: nowIso(),
    });
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Could not create member");
  }
  revalidatePath(dest);
  ok(dest, "Member created.");
}

export async function setMemberStatusAction(formData: FormData) {
  const dest = "/dashboard/members";
  try {
    const p = await requirePrincipal();
    requirePermission(p, "members.deactivate");
    const memberId = str(formData, "memberId");
    const status = str(formData, "status");
    await db
      .update(members)
      .set({ status, updatedAt: nowIso() })
      .where(and(eq(members.id, memberId), eq(members.organisationId, p.organisationId)));
    await writeAudit(db, p, {
      action: status === "active" ? "member.reactivated" : "member.deactivated",
      entityType: "member",
      entityId: memberId,
      memberId,
      after: { status },
    });
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Could not update member status");
  }
  revalidatePath(dest);
  ok(dest, "Member status updated.");
}

/* ---------------- Plans & membership lifecycle ---------------- */

export async function createPlanAction(formData: FormData) {
  const dest = "/dashboard/plans";
  try {
    const p = await requirePrincipal();
    requirePermission(p, "plans.write");
    const name = str(formData, "name");
    const durationDays = intVal(formData, "durationDays");
    const priceMinor = nairaToKobo(str(formData, "priceNaira"));
    if (!name || !Number.isFinite(durationDays) || durationDays <= 0)
      throw new Error("Plan name and a positive duration are required");
    if (!Number.isFinite(priceMinor)) throw new Error("Enter a valid price in Naira");
    await db.insert(membershipPlans).values({
      id: newId(),
      organisationId: p.organisationId,
      branchId: optStr(formData, "branchId"),
      name,
      durationDays,
      priceMinor,
      currencyCode: "NGN",
      freezeAllowanceDays: intVal(formData, "freezeAllowanceDays") || 0,
      includesClasses: true,
      isActive: true,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    });
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Could not create plan");
  }
  revalidatePath(dest);
  ok(dest, "Plan created.");
}

export async function freezeMembershipAction(formData: FormData) {
  const dest = "/dashboard/members";
  try {
    const p = await requirePrincipal();
    await freezeMembership(
      p,
      str(formData, "membershipId"),
      intVal(formData, "days"),
      str(formData, "reason"),
    );
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Freeze failed");
  }
  revalidatePath(dest);
  ok(dest, "Membership frozen. End date extended by the frozen days.");
}

export async function unfreezeMembershipAction(formData: FormData) {
  const dest = "/dashboard/members";
  try {
    const p = await requirePrincipal();
    await unfreezeMembership(p, str(formData, "membershipId"), str(formData, "reason"));
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Unfreeze failed");
  }
  revalidatePath(dest);
  ok(dest, "Membership unfrozen.");
}

export async function extendMembershipAction(formData: FormData) {
  const dest = "/dashboard/members";
  try {
    const p = await requirePrincipal();
    await extendMembership(
      p,
      str(formData, "membershipId"),
      intVal(formData, "deltaDays"),
      str(formData, "reason"),
    );
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Extension failed");
  }
  revalidatePath(dest);
  ok(dest, "Membership end date adjusted (audited).");
}

/* ---------------- Payments ---------------- */

export async function recordPaymentAction(formData: FormData) {
  const dest = "/dashboard/payments";
  try {
    const p = await requirePrincipal();
    requirePermission(p, "payments.record");
    const memberId = str(formData, "memberId");
    const amountMinor = nairaToKobo(str(formData, "amountNaira"));
    if (!memberId) throw new Error("Choose a member");
    if (!Number.isFinite(amountMinor) || amountMinor <= 0)
      throw new Error("Enter an amount greater than ₦0");
    const [member] = await db
      .select()
      .from(members)
      .where(and(eq(members.id, memberId), eq(members.organisationId, p.organisationId)))
      .limit(1);
    if (!member) throw new Error("Member not found");
    await db.insert(paymentRecords).values({
      id: newId(),
      organisationId: p.organisationId,
      branchId: member.homeBranchId,
      memberId,
      planId: optStr(formData, "planId"),
      ptPackageId: optStr(formData, "ptPackageId"),
      retailProductId: optStr(formData, "retailProductId"),
      retailQty: intVal(formData, "retailQty") || null,
      purpose: str(formData, "purpose") || "membership",
      method: str(formData, "method") || "cash",
      amountMinor,
      currencyCode: "NGN",
      status: "pending_verification",
      recordedBy: p.userId,
      recordedAt: nowIso(),
      externalReference: optStr(formData, "externalReference"),
      proofNote: optStr(formData, "proofNote"),
      createdAt: nowIso(),
      updatedAt: nowIso(),
    });
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Could not record payment");
  }
  revalidatePath(dest);
  ok(dest, "Payment recorded as pending verification. It does not count as revenue yet.");
}

export async function verifyPaymentAction(formData: FormData) {
  const dest = "/dashboard/payments";
  try {
    const p = await requirePrincipal();
    const override = formData.get("overrideSelfVerify") === "on";
    const result = await verifyPayment(
      p,
      str(formData, "paymentId"),
      override,
      str(formData, "overrideReason") || undefined,
    );
    revalidatePath(dest);
    revalidatePath("/dashboard/members");
    revalidatePath("/dashboard/reports");
    ok(dest, `Payment verified. Receipt ${result.receiptNumber} issued.`);
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Verification failed");
  }
}

export async function rejectPaymentAction(formData: FormData) {
  const dest = "/dashboard/payments";
  try {
    const p = await requirePrincipal();
    requirePermission(p, "payments.reject");
    const paymentId = str(formData, "paymentId");
    const reason = str(formData, "reason");
    if (!reason) throw new Error("A rejection reason is required");
    const [payment] = await db
      .select()
      .from(paymentRecords)
      .where(and(eq(paymentRecords.id, paymentId), eq(paymentRecords.organisationId, p.organisationId)))
      .limit(1);
    if (!payment) throw new Error("Payment not found");
    if (payment.status !== "pending_verification") throw new Error("Payment already decided");
    await db
      .update(paymentRecords)
      .set({ status: "rejected", rejectedReason: reason, updatedAt: nowIso() })
      .where(eq(paymentRecords.id, paymentId));
    await writeAudit(db, p, {
      action: "payment.rejected",
      entityType: "payment",
      entityId: paymentId,
      branchId: payment.branchId,
      memberId: payment.memberId,
      before: { status: "pending_verification" },
      after: { status: "rejected" },
      reason,
    });
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Rejection failed");
  }
  revalidatePath(dest);
  ok(dest, "Payment rejected.");
}

/* ---------------- Attendance ---------------- */

export async function checkInTokenAction(formData: FormData) {
  const dest = "/dashboard/check-in";
  try {
    const p = await requirePrincipal();
    const branchId = optStr(formData, "branchId") ?? (await primaryBranchId(p));
    const result = await checkInByToken(p, branchId, str(formData, "token"));
    if (!result.allowed) fail(dest, `Denied: ${result.reason.replaceAll("_", " ")}`);
    ok(dest, `Allowed: ${result.memberName ?? "member"} checked in.`);
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Check-in failed");
  }
}

export async function manualCheckInAction(formData: FormData) {
  const dest = "/dashboard/check-in";
  try {
    const p = await requirePrincipal();
    const branchId = optStr(formData, "branchId") ?? (await primaryBranchId(p));
    const result = await manualCheckIn(p, branchId, str(formData, "memberId"));
    if (!result.allowed) fail(dest, `Denied: ${result.reason.replaceAll("_", " ")}`);
    ok(dest, `Manual check-in allowed: ${result.memberName ?? "member"}.`);
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Manual check-in failed");
  }
}

/* ---------------- Classes & bookings ---------------- */

export async function createClassTypeAction(formData: FormData) {
  const dest = "/dashboard/classes";
  try {
    const p = await requirePrincipal();
    requirePermission(p, "classes.write");
    await db.insert(classTypes).values({
      id: newId(),
      organisationId: p.organisationId,
      name: str(formData, "name"),
      durationMinutes: intVal(formData, "durationMinutes") || 60,
      description: optStr(formData, "description"),
      isActive: true,
    });
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Could not create class type");
  }
  revalidatePath(dest);
  ok(dest, "Class type created.");
}

export async function createSessionAction(formData: FormData) {
  const dest = "/dashboard/classes";
  try {
    const p = await requirePrincipal();
    requirePermission(p, "classes.write");
    const date = str(formData, "sessionDate");
    const time = str(formData, "startTime") || "09:00";
    const duration = intVal(formData, "durationMinutes") || 60;
    const start = new Date(`${date}T${time}:00+01:00`);
    const end = new Date(start.getTime() + duration * 60000);
    await db.insert(classSessions).values({
      id: newId(),
      organisationId: p.organisationId,
      branchId: optStr(formData, "branchId") ?? (await primaryBranchId(p)),
      classTypeId: str(formData, "classTypeId"),
      trainerId: optStr(formData, "trainerId"),
      sessionDate: date,
      startsAt: start.toISOString(),
      endsAt: end.toISOString(),
      roomLabel: optStr(formData, "roomLabel"),
      capacity: Math.max(1, intVal(formData, "capacity") || 20),
      status: "scheduled",
      bookedCountCache: 0,
    });
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Could not create session");
  }
  revalidatePath(dest);
  ok(dest, "Class session scheduled.");
}

export async function bookClassAction(formData: FormData) {
  try {
    const p = await requirePrincipal();
    const result = await bookClass(p, str(formData, "sessionId"), str(formData, "memberId"));
    const dest = p.memberId ? "/portal" : "/dashboard/classes";
    revalidatePath(dest);
    revalidatePath("/dashboard/classes");
    ok(
      dest,
      result.status === "confirmed"
        ? "Booked. See you in class."
        : "Class is full. You are on the waiting list (FIFO).",
    );
  } catch (e) {
    rethrowIfRedirect(e);
    const p = await requirePrincipal().catch(() => null);
    fail(
      p?.memberId ? "/portal" : "/dashboard/classes",
      e instanceof Error ? e.message : "Booking failed",
    );
  }
}

export async function cancelBookingAction(formData: FormData) {
  try {
    const p = await requirePrincipal();
    await cancelBooking(p, str(formData, "bookingId"));
    const dest = p.memberId ? "/portal" : "/dashboard/classes";
    revalidatePath(dest);
    revalidatePath("/dashboard/classes");
    ok(dest, "Booking cancelled. If a seat opened, the waitlist was promoted in order.");
  } catch (e) {
    rethrowIfRedirect(e);
    const p = await requirePrincipal().catch(() => null);
    fail(
      p?.memberId ? "/portal" : "/dashboard/classes",
      e instanceof Error ? e.message : "Cancellation failed",
    );
  }
}

/* ---------------- Trainers & PT ---------------- */

export async function createTrainerAction(formData: FormData) {
  const dest = "/dashboard/trainers";
  try {
    const p = await requirePrincipal();
    requirePermission(p, "trainers.write");
    const existing = await db
      .select()
      .from(trainerProfiles)
      .where(eq(trainerProfiles.userId, str(formData, "userId")))
      .limit(1);
    if (existing.length > 0) throw new Error("That user already has a trainer profile");
    await db.insert(trainerProfiles).values({
      id: newId(),
      organisationId: p.organisationId,
      userId: str(formData, "userId"),
      displayName: str(formData, "displayName"),
      specialisations: optStr(formData, "specialisations"),
      isActive: true,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    });
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Could not create trainer profile");
  }
  revalidatePath(dest);
  ok(dest, "Trainer profile created.");
}

export async function assignTrainerAction(formData: FormData) {
  const dest = "/dashboard/trainers";
  try {
    const p = await requirePrincipal();
    requirePermission(p, "trainers.write");
    await db.insert(trainerAssignments).values({
      id: newId(),
      organisationId: p.organisationId,
      trainerId: str(formData, "trainerId"),
      memberId: str(formData, "memberId"),
      assignedBy: p.userId,
      startsAt: nowIso(),
      endsAt: null,
    });
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Assignment failed (member may already be assigned to this trainer)");
  }
  revalidatePath(dest);
  ok(dest, "Trainer assigned to member.");
}

export async function createPtPackageAction(formData: FormData) {
  const dest = "/dashboard/trainers";
  try {
    const p = await requirePrincipal();
    requirePermission(p, "pt.sell");
    const priceMinor = nairaToKobo(str(formData, "priceNaira"));
    if (!Number.isFinite(priceMinor)) throw new Error("Enter a valid PT price in Naira");
    const memberId = str(formData, "memberId");
    const [member] = await db
      .select()
      .from(members)
      .where(and(eq(members.id, memberId), eq(members.organisationId, p.organisationId)))
      .limit(1);
    if (!member) throw new Error("Member not found");
    await db.insert(ptPackages).values({
      id: newId(),
      organisationId: p.organisationId,
      memberId,
      branchId: member.homeBranchId,
      name: str(formData, "name") || "Personal training package",
      totalCredits: Math.max(1, intVal(formData, "totalCredits") || 1),
      priceMinor,
      currencyCode: "NGN",
      trainerId: optStr(formData, "trainerId"),
      validFrom: str(formData, "validFrom") || todayInTz(),
      validUntil: str(formData, "validUntil") || todayInTz(),
      status: "pending_payment",
      createdAt: nowIso(),
      updatedAt: nowIso(),
    });
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Could not create PT package");
  }
  revalidatePath(dest);
  ok(dest, "PT package created as pending payment. Record its payment on the Payments page, then verify it to grant credits.");
}

export async function completePtAction(formData: FormData) {
  const dest = "/dashboard/trainers";
  try {
    const p = await requirePrincipal();
    await completePtSession(p, str(formData, "ptPackageId"), optStr(formData, "notes") ?? undefined);
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Could not complete PT session");
  }
  revalidatePath(dest);
  ok(dest, "PT session completed. 1 credit spent, recorded in the ledger.");
}

/* ---------------- Assessments ---------------- */

export async function createAssessmentAction(formData: FormData) {
  const dest = "/dashboard/assessments";
  try {
    const p = await requirePrincipal();
    requirePermission(p, "assessments.write");
    const memberId = str(formData, "memberId");
    const parseReal = (k: string) => {
      const v = Number(str(formData, k));
      return Number.isFinite(v) && str(formData, k) !== "" ? v : null;
    };
    const [trainer] = await db
      .select()
      .from(trainerProfiles)
      .where(eq(trainerProfiles.userId, p.userId))
      .limit(1);
    await db.insert(assessments).values({
      id: newId(),
      organisationId: p.organisationId,
      memberId,
      trainerId: trainer?.id ?? null,
      recordedBy: p.userId,
      assessedOn: str(formData, "assessedOn") || todayInTz(),
      weightKg: parseReal("weightKg"),
      bodyFatPct: parseReal("bodyFatPct"),
      muscleMassKg: parseReal("muscleMassKg"),
      notes: optStr(formData, "notes"),
      createdAt: nowIso(),
      updatedAt: nowIso(),
    });
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Could not save assessment");
  }
  revalidatePath(dest);
  ok(dest, "Assessment saved.");
}

/* ---------------- Retention ---------------- */

export async function evaluateRetentionAction() {
  const dest = "/dashboard/retention";
  try {
    const p = await requirePrincipal();
    requirePermission(p, "retention.evaluate");
    const result = await evaluateRetention(p.organisationId, p.userId);
    revalidatePath(dest);
    ok(dest, `Retention evaluated: ${result.created} new flag(s), ${result.resolved} resolved.`);
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Evaluation failed");
  }
}

export async function dismissRetentionAction(formData: FormData) {
  const dest = "/dashboard/retention";
  try {
    const p = await requirePrincipal();
    requirePermission(p, "retention.dismiss");
    const flagId = str(formData, "flagId");
    const reason = str(formData, "reason");
    if (!reason) throw new Error("A dismissal reason is required");
    await db
      .update(retentionFlags)
      .set({ status: "dismissed", reason, resolvedAt: nowIso() })
      .where(and(eq(retentionFlags.id, flagId), eq(retentionFlags.organisationId, p.organisationId)));
    await db
      .update(staffTasks)
      .set({ status: "done", updatedAt: nowIso() })
      .where(eq(staffTasks.retentionFlagId, flagId));
    await writeAudit(db, p, {
      action: "retention.dismissed",
      entityType: "retention_flag",
      entityId: flagId,
      reason,
    });
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Dismissal failed");
  }
  revalidatePath(dest);
  ok(dest, "Retention flag dismissed (reason recorded).");
}

/* ---------------- Operations: equipment & retail ---------------- */

export async function createEquipmentAction(formData: FormData) {
  const dest = "/dashboard/operations";
  try {
    const p = await requirePrincipal();
    requirePermission(p, "equipment.write");
    await db.insert(equipment).values({
      id: newId(),
      organisationId: p.organisationId,
      branchId: optStr(formData, "branchId") ?? (await primaryBranchId(p)),
      name: str(formData, "name"),
      category: optStr(formData, "category"),
      locationLabel: optStr(formData, "locationLabel"),
      status: "in_service",
    });
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Could not add equipment");
  }
  revalidatePath(dest);
  ok(dest, "Equipment added.");
}

export async function createTicketAction(formData: FormData) {
  const dest = "/dashboard/operations";
  try {
    const p = await requirePrincipal();
    requirePermission(p, "tickets.write");
    const [eqRow] = await db.select().from(equipment).where(eq(equipment.id, str(formData, "equipmentId"))).limit(1);
    if (!eqRow) throw new Error("Equipment not found");
    await db.insert(maintenanceTickets).values({
      id: newId(),
      organisationId: p.organisationId,
      branchId: eqRow.branchId,
      equipmentId: eqRow.id,
      reportedBy: p.userId,
      issue: str(formData, "issue"),
      status: "open",
      priority: str(formData, "priority") || "normal",
      createdAt: nowIso(),
      updatedAt: nowIso(),
    });
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Could not open ticket");
  }
  revalidatePath(dest);
  ok(dest, "Maintenance ticket opened.");
}

export async function updateTicketAction(formData: FormData) {
  const dest = "/dashboard/operations";
  try {
    const p = await requirePrincipal();
    requirePermission(p, "tickets.write");
    const ticketId = str(formData, "ticketId");
    const status = str(formData, "status");
    const [ticket] = await db.select().from(maintenanceTickets).where(eq(maintenanceTickets.id, ticketId)).limit(1);
    if (!ticket) throw new Error("Ticket not found");
    await db
      .update(maintenanceTickets)
      .set({ status, resolvedAt: status === "resolved" ? nowIso() : ticket.resolvedAt, updatedAt: nowIso() })
      .where(eq(maintenanceTickets.id, ticketId));
    if (status === "resolved") {
      await db.update(equipment).set({ status: "in_service" }).where(eq(equipment.id, ticket.equipmentId));
    }
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Could not update ticket");
  }
  revalidatePath(dest);
  ok(dest, "Ticket updated.");
}

export async function createRetailAction(formData: FormData) {
  const dest = "/dashboard/operations";
  try {
    const p = await requirePrincipal();
    requirePermission(p, "retail.write");
    const priceMinor = nairaToKobo(str(formData, "priceNaira"));
    if (!Number.isFinite(priceMinor)) throw new Error("Enter a valid price in Naira");
    await db.insert(retailProducts).values({
      id: newId(),
      organisationId: p.organisationId,
      branchId: optStr(formData, "branchId") ?? (await primaryBranchId(p)),
      sku: str(formData, "sku"),
      name: str(formData, "name"),
      priceMinor,
      currencyCode: "NGN",
      isActive: true,
    });
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Could not create product (SKU may already exist at this branch)");
  }
  revalidatePath(dest);
  ok(dest, "Retail product created. Add stock below.");
}

export async function adjustInventoryAction(formData: FormData) {
  const dest = "/dashboard/operations";
  try {
    const p = await requirePrincipal();
    requirePermission(p, "inventory.adjust");
    const productId = str(formData, "productId");
    const delta = intVal(formData, "delta");
    if (!Number.isInteger(delta) || delta === 0) throw new Error("Enter a non-zero whole-number adjustment");
    const reason = str(formData, "reason");
    if (!reason) throw new Error("A reason is required for stock adjustments");
    const [product] = await db.select().from(retailProducts).where(eq(retailProducts.id, productId)).limit(1);
    if (!product) throw new Error("Product not found");
    const movements = await db.select().from(inventoryMovements).where(eq(inventoryMovements.productId, productId));
    const stock = movements.reduce((s, m) => s + m.delta, 0);
    if (stock + delta < 0) throw new Error(`Adjustment would take stock negative (current ${stock})`);
    await db.transaction(async (tx) => {
      await tx.insert(inventoryMovements).values({
        id: newId(),
        organisationId: p.organisationId,
        branchId: product.branchId,
        productId,
        delta,
        type: "adjustment",
        reason,
        performedBy: p.userId,
        occurredAt: nowIso(),
      });
      await writeAudit(tx, p, {
        action: "inventory.adjusted",
        entityType: "retail_product",
        entityId: productId,
        branchId: product.branchId,
        before: { stock },
        after: { stock: stock + delta },
        reason,
      });
    });
  } catch (e) {
    rethrowIfRedirect(e);
    fail(dest, e instanceof Error ? e.message : "Stock adjustment failed");
  }
  revalidatePath(dest);
  ok(dest, "Stock adjusted.");
}
