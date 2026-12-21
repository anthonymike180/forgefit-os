import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { getAuth } from "./auth";
import { db } from "./db";
import {
  branchAssignments,
  members,
  roles,
  staffProfiles,
  userRoles,
} from "@/db/schema";
import { auditLogs } from "@/db/schema";
import { newId, nowIso } from "./core";

export type Principal = {
  userId: string;
  name: string;
  email: string;
  organisationId: string;
  branchIds: string[];
  roleCodes: string[];
  memberId: string | null;
};

const PERMISSIONS: Record<string, string[]> = {
  org_owner: ["*"],
  branch_manager: [
    "org.settings.read", "users.read", "users.create", "users.deactivate",
    "leads.read", "leads.create", "leads.update", "leads.convert", "leads.delete",
    "members.read", "members.create", "members.update", "members.deactivate",
    "plans.read", "plans.write",
    "memberships.read", "memberships.freeze", "memberships.unfreeze",
    "memberships.extend", "memberships.suspend", "memberships.cancel", "memberships.adjust_dates",
    "payments.read", "payments.record", "payments.verify", "payments.reject",
    "receipts.read", "receipts.reissue",
    "attendance.checkin", "attendance.manual_checkin", "attendance.read",
    "qr.issue", "qr.revoke",
    "classes.read", "classes.write", "bookings.read", "bookings.create",
    "bookings.cancel", "bookings.force",
    "trainers.read", "trainers.write",
    "pt.read", "pt.sell", "pt.deliver", "pt.adjust_credits",
    "assessments.read", "assessments.write",
    "equipment.read", "equipment.write", "tickets.read", "tickets.write",
    "retail.read", "retail.write", "inventory.adjust",
    "retention.read", "retention.evaluate", "retention.dismiss",
    "tasks.read", "tasks.write",
    "reports.read_branch", "reports.export", "audit.read",
  ],
  front_desk: [
    "leads.read", "leads.create", "leads.update", "leads.convert", "leads.delete",
    "members.read", "members.create", "members.update",
    "plans.read", "memberships.read",
    "payments.read", "payments.record", "receipts.read",
    "attendance.checkin", "attendance.manual_checkin", "attendance.read",
    "qr.issue", "classes.read", "bookings.read", "bookings.create", "bookings.cancel",
    "trainers.read", "pt.read", "pt.sell",
    "equipment.read", "tickets.read", "tickets.write",
    "retail.read", "retention.read", "tasks.read", "tasks.write",
  ],
  trainer: [
    "members.read", "members.update", "plans.read", "memberships.read",
    "attendance.checkin", "attendance.read",
    "classes.read", "bookings.read", "bookings.create", "bookings.cancel",
    "trainers.read", "trainers.write",
    "pt.read", "pt.deliver",
    "assessments.read", "assessments.write",
    "tickets.read", "tickets.write", "retention.read", "tasks.read",
  ],
  finance: [
    "org.settings.read", "users.read",
    "members.read", "plans.read", "memberships.read",
    "payments.read", "payments.record", "payments.verify", "payments.reject",
    "payments.void", "payments.export", "receipts.read", "receipts.reissue",
    "pt.read", "pt.sell", "retail.read", "retail.write", "inventory.adjust",
    "reports.read_branch", "reports.read_org", "reports.export", "audit.read",
  ],
  member: [
    "members.read", "members.update",
    "plans.read", "memberships.read",
    "payments.read", "receipts.read", "attendance.read", "qr.issue",
    "classes.read", "bookings.read", "bookings.create", "bookings.cancel",
    "trainers.read", "pt.read", "assessments.read",
  ],
};

export function hasPermission(p: Principal, permission: string): boolean {
  return p.roleCodes.some((code) => {
    const grants = PERMISSIONS[code] ?? [];
    return grants.includes("*") || grants.includes(permission);
  });
}

export function requirePermission(p: Principal, permission: string): void {
  if (!hasPermission(p, permission)) {
    throw new Error(`Forbidden: missing permission ${permission}`);
  }
}

export function isOwner(p: Principal): boolean {
  return p.roleCodes.includes("org_owner");
}

/**
 * Landing page for a staff user by role. Only Owner and Branch Manager
 * get the full operations Overview; everyone else lands on the workspace
 * their job starts in.
 */
export function staffHomePath(p: Principal): string {
  if (p.roleCodes.includes("org_owner") || p.roleCodes.includes("branch_manager"))
    return "/dashboard";
  if (p.roleCodes.includes("front_desk")) return "/dashboard/check-in";
  if (p.roleCodes.includes("finance")) return "/dashboard/payments";
  if (p.roleCodes.includes("trainer")) return "/dashboard/trainers";
  return "/dashboard/check-in";
}

export function canAccessOverview(p: Principal): boolean {
  return (
    p.roleCodes.includes("org_owner") || p.roleCodes.includes("branch_manager")
  );
}

export function branchAllowed(p: Principal, branchId: string | null | undefined): boolean {
  if (!branchId) return false;
  if (isOwner(p) || p.roleCodes.includes("finance")) return true;
  return p.branchIds.includes(branchId);
}

export async function getPrincipal(): Promise<Principal | null> {
  const session = await getAuth().api.getSession({ headers: await headers() });
  if (!session?.user) return null;
  const userId = session.user.id;

  const [staff] = await db
    .select()
    .from(staffProfiles)
    .where(eq(staffProfiles.userId, userId))
    .limit(1);
  const [member] = await db
    .select()
    .from(members)
    .where(eq(members.userId, userId))
    .limit(1);

  const roleRows = await db
    .select({ code: roles.code, organisationId: roles.organisationId })
    .from(userRoles)
    .innerJoin(roles, eq(userRoles.roleId, roles.id))
    .where(eq(userRoles.userId, userId));

  const organisationId =
    staff?.organisationId ?? member?.organisationId ?? roleRows[0]?.organisationId;
  if (!organisationId) return null;

  const assignments = await db
    .select({ branchId: branchAssignments.branchId })
    .from(branchAssignments)
    .where(eq(branchAssignments.userId, userId));

  return {
    userId,
    name: session.user.name,
    email: session.user.email,
    organisationId,
    branchIds: assignments.map((a) => a.branchId),
    roleCodes: roleRows.map((r) => r.code),
    memberId: member?.id ?? null,
  };
}

export async function requirePrincipal(): Promise<Principal> {
  const p = await getPrincipal();
  if (!p) throw new Error("Unauthorized: not signed in");
  if (p.memberId && p.roleCodes.length === 1 && p.roleCodes[0] === "member") {
    // member-only principals are blocked from staff actions by permissions
  }
  return p;
}

type AuditArgs = {
  action: string;
  entityType: string;
  entityId: string;
  branchId?: string | null;
  memberId?: string | null;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
};

/** Append an audit row. Pass a transaction handle to keep it atomic with the mutation. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function writeAudit(executor: any, p: Principal, args: AuditArgs): Promise<void> {
  await executor.insert(auditLogs).values({
    id: newId(),
    organisationId: p.organisationId,
    branchId: args.branchId ?? null,
    actorUserId: p.userId,
    action: args.action,
    entityType: args.entityType,
    entityId: args.entityId,
    memberId: args.memberId ?? null,
    beforeJson: args.before === undefined ? null : JSON.stringify(args.before),
    afterJson: args.after === undefined ? null : JSON.stringify(args.after),
    reason: args.reason ?? null,
    createdAt: nowIso(),
  });
}
