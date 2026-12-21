import { asc, desc, eq } from "drizzle-orm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { db } from "@/lib/db";
import { todayInTz } from "@/lib/core";
import { getPrincipal, hasPermission, staffHomePath } from "@/lib/principal";
import { redirect } from "next/navigation";
import {
  branches,
  memberMemberships,
  members,
} from "@/db/schema";
import { EmptyState, PageHeader, Panel, StatusBadge, flash } from "@/components/ui-helpers";
import {
  createMemberAction,
  extendMembershipAction,
  freezeMembershipAction,
  setMemberStatusAction,
  unfreezeMembershipAction,
} from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { NativeSelect } from "@/components/native-select";
import { effectiveStatus } from "@/lib/services";

export default async function MembersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const p = (await getPrincipal())!;
  // Trainers work from their assigned clients (Trainers/Assessments), not
  // the full member directory.
  if (
    p.roleCodes.includes("trainer") &&
    !p.roleCodes.some((r) => ["org_owner", "branch_manager", "front_desk", "finance"].includes(r))
  )
    redirect(staffHomePath(p));
  const today = todayInTz();
  const sp = await searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").trim().toLowerCase();
  const [allMemberRows, membershipRows, branchRows] = await Promise.all([
    db.select().from(members).where(eq(members.organisationId, p.organisationId)).orderBy(asc(members.memberCode)),
    db.select().from(memberMemberships).where(eq(memberMemberships.organisationId, p.organisationId)).orderBy(desc(memberMemberships.createdAt)),
    db.select().from(branches).where(eq(branches.organisationId, p.organisationId)),
  ]);
  const memberRows = q
    ? allMemberRows.filter((m) =>
        [m.fullName, m.phone, m.memberCode, m.email ?? ""]
          .join(" ")
          .toLowerCase()
          .includes(q),
      )
    : allMemberRows;
  const statusFilter = typeof sp.status === "string" ? sp.status : "";
  const visibleMembers = statusFilter
    ? memberRows.filter((m) => m.status === statusFilter)
    : memberRows;
  const filterHref = (status: string) =>
    `/dashboard/members?${new URLSearchParams({
      ...(q ? { q } : {}),
      ...(status ? { status } : {}),
    }).toString()}`;
  const liveByMember = new Map<string, (typeof membershipRows)[number]>();
  for (const m of membershipRows) {
    if (!liveByMember.has(m.memberId)) liveByMember.set(m.memberId, m);
  }
  const branchName = new Map(branchRows.map((b) => [b.id, b.name]));
  const canCreate = hasPermission(p, "members.create");
  const canFreeze = hasPermission(p, "memberships.freeze");
  const canExtend = hasPermission(p, "memberships.extend");
  const canDeactivate = hasPermission(p, "members.deactivate");

  return (
    <>
      <PageHeader
        title="Members"
        description="Member profiles and membership lifecycle. Frozen, suspended, and expired memberships cannot check in or book."
      />
      {await flash(searchParams)}
      {q ? (
        <p className="mb-4 text-sm text-muted-foreground">
          Showing members matching “{sp.q}” ({memberRows.length} found).{" "}
          <a href="/dashboard/members" className="font-medium text-primary underline-offset-4 hover:underline">
            Clear search
          </a>
        </p>
      ) : null}

      <nav aria-label="Filter members by profile status" className="mb-4 flex flex-wrap gap-2">
        {[
          { value: "", label: "All profiles" },
          { value: "active", label: "Active" },
          { value: "inactive", label: "Inactive" },
        ].map((f) => (
          <a
            key={f.label}
            href={filterHref(f.value)}
            aria-current={statusFilter === f.value ? "true" : undefined}
            className={
              statusFilter === f.value
                ? "inline-flex min-h-9 items-center rounded-full bg-primary px-3.5 text-[13px] font-medium text-primary-foreground"
                : "inline-flex min-h-9 items-center rounded-full bg-secondary px-3.5 text-[13px] font-medium transition-colors hover:bg-accent"
            }
          >
            {f.label}
          </a>
        ))}
      </nav>

      {canCreate ? (
        <Panel title="Register a member (walk-in)">
          <form action={createMemberAction} className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="fullName">Full name *</Label>
              <Input id="fullName" name="fullName" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="phone">Phone *</Label>
              <Input id="phone" name="phone" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="email">Email</Label>
              <Input id="email" name="email" type="email" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="branchId">Home branch</Label>
              <NativeSelect id="branchId" name="branchId" className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                {branchRows.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label htmlFor="dateOfBirth">Date of birth</Label>
              <Input id="dateOfBirth" name="dateOfBirth" type="date" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="emergencyContactPhone">Emergency contact phone</Label>
              <Input id="emergencyContactPhone" name="emergencyContactPhone" />
            </div>
            <div className="flex items-end">
              <SubmitButton pendingText="Creating…">Create member</SubmitButton>
            </div>
          </form>
          <p className="mt-3 text-xs text-muted-foreground">
            Creating a member does not grant gym access. Record and verify a payment for a plan to activate membership.
          </p>
        </Panel>
      ) : null}

      <Panel title={`Members (${visibleMembers.length})`}>
        {visibleMembers.length === 0 ? (
          <EmptyState text={q || statusFilter ? "No members match this search and filter." : "No members yet."} />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead className="hidden md:table-cell">Branch</TableHead>
                  <TableHead>Membership</TableHead>
                  <TableHead className="hidden md:table-cell">Ends</TableHead>
                  <TableHead className="hidden md:table-cell">Profile</TableHead>
                  {canDeactivate ? <TableHead>Action</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleMembers.map((m) => {
                  const ms = liveByMember.get(m.id);
                  const eff = ms ? effectiveStatus(ms, today) : "none";
                  return (
                    <TableRow key={m.id}>
                      <TableCell>
                        <div className="font-medium">{m.fullName}</div>
                        <div className="text-xs text-muted-foreground">{m.memberCode} · {m.phone}</div>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">{branchName.get(m.homeBranchId) ?? "—"}</TableCell>
                      <TableCell>
                        <StatusBadge value={eff} />
                        {ms ? (
                          <div className="mt-1 text-xs text-muted-foreground">
                            {ms.planNameSnapshot} · freeze used {ms.freezeDaysUsed}d
                            <span className="block md:hidden">Ends {ms.endsOn}</span>
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">{ms?.endsOn ?? "—"}</TableCell>
                      <TableCell className="hidden md:table-cell"><StatusBadge value={m.status} /></TableCell>
                      {canDeactivate ? (
                        <TableCell>
                          {m.status === "active" ? (
                            <ConfirmDialog
                              trigger={<Button type="button" size="sm" variant="outline">Deactivate</Button>}
                              title="Deactivate this member?"
                              description={`${m.fullName} will be blocked from check-in and new bookings until reactivated. Their history and payments stay intact.`}
                            >
                              <form action={setMemberStatusAction} className="flex justify-end gap-2">
                                <input type="hidden" name="memberId" value={m.id} />
                                <input type="hidden" name="status" value="inactive" />
                                <SubmitButton variant="destructive" size="sm" pendingText="Deactivating…">Yes, deactivate</SubmitButton>
                              </form>
                            </ConfirmDialog>
                          ) : (
                            <form action={setMemberStatusAction}>
                              <input type="hidden" name="memberId" value={m.id} />
                              <input type="hidden" name="status" value="active" />
                              <Button type="submit" size="sm" variant="outline">
                                Reactivate
                              </Button>
                            </form>
                          )}
                        </TableCell>
                      ) : null}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Panel>

      {(canFreeze || canExtend) ? (
        <Panel title="Membership lifecycle actions (manager+)">
          <div className="space-y-4">
            {membershipRows
              .filter((m) => ["active", "frozen"].includes(m.lifecycleStatus))
              .map((ms) => {
                const member = allMemberRows.find((x) => x.id === ms.memberId);
                return (
                  <div key={ms.id} className="rounded-md border p-3">
                    <p className="text-sm font-medium">
                      {member?.fullName ?? "Member"} — {ms.planNameSnapshot} · ends {ms.endsOn} ·{" "}
                      <StatusBadge value={ms.lifecycleStatus} />
                    </p>
                    <div className="mt-3 grid gap-3 lg:grid-cols-3">
                      {canFreeze && ms.lifecycleStatus === "active" ? (
                        <form action={freezeMembershipAction} className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-end">
                          <input type="hidden" name="membershipId" value={ms.id} />
                          <div>
                            <Label htmlFor={`freeze-days-${ms.id}`}>Freeze days</Label>
                            <Input id={`freeze-days-${ms.id}`} name="days" type="number" min="1" required className="w-full sm:w-24" />
                          </div>
                          <div>
                            <Label htmlFor={`freeze-reason-${ms.id}`}>Reason</Label>
                            <Input id={`freeze-reason-${ms.id}`} name="reason" required className="w-full sm:w-44" />
                          </div>
                          <Button type="submit" size="sm" variant="outline">Freeze</Button>
                        </form>
                      ) : null}
                      {canFreeze && ms.lifecycleStatus === "frozen" ? (
                        <form action={unfreezeMembershipAction} className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-end">
                          <input type="hidden" name="membershipId" value={ms.id} />
                          <div>
                            <Label htmlFor={`unfreeze-reason-${ms.id}`}>Reason</Label>
                            <Input id={`unfreeze-reason-${ms.id}`} name="reason" className="w-full sm:w-44" />
                          </div>
                          <Button type="submit" size="sm" variant="outline">Unfreeze</Button>
                        </form>
                      ) : null}
                      {canExtend ? (
                        <form action={extendMembershipAction} className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-end">
                          <input type="hidden" name="membershipId" value={ms.id} />
                          <div>
                            <Label htmlFor={`extend-days-${ms.id}`}>± Days</Label>
                            <Input id={`extend-days-${ms.id}`} name="deltaDays" type="number" required className="w-full sm:w-24" />
                          </div>
                          <div>
                            <Label htmlFor={`extend-reason-${ms.id}`}>Reason</Label>
                            <Input id={`extend-reason-${ms.id}`} name="reason" required className="w-full sm:w-44" />
                          </div>
                          <Button type="submit" size="sm">Extend / adjust</Button>
                        </form>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            {membershipRows.filter((m) => ["active", "frozen"].includes(m.lifecycleStatus)).length === 0 ? (
              <p className="text-sm text-muted-foreground">No active/frozen memberships to adjust.</p>
            ) : null}
          </div>
        </Panel>
      ) : null}
    </>
  );
}
