import { desc, eq } from "drizzle-orm";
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
import { formatNgn, todayInTz } from "@/lib/core";
import { getPrincipal, hasPermission } from "@/lib/principal";
import {
  members,
  ptCreditLedger,
  ptPackages,
  ptSessions,
  trainerAssignments,
  trainerProfiles,
  user,
} from "@/db/schema";
import { EmptyState, PageHeader, Panel, StatusBadge, flash } from "@/components/ui-helpers";
import {
  assignTrainerAction,
  completePtAction,
  createPtPackageAction,
  createTrainerAction,
} from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";
import { NativeSelect } from "@/components/native-select";

export default async function TrainersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const p = (await getPrincipal())!;
  const today = todayInTz();
  const [trainers, memberRows, packages, ledger, sessions, assignments, userRows] =
    await Promise.all([
      db.select().from(trainerProfiles).where(eq(trainerProfiles.organisationId, p.organisationId)),
      db.select().from(members).where(eq(members.organisationId, p.organisationId)),
      db.select().from(ptPackages).where(eq(ptPackages.organisationId, p.organisationId)).orderBy(desc(ptPackages.createdAt)),
      db.select().from(ptCreditLedger),
      db.select().from(ptSessions).where(eq(ptSessions.organisationId, p.organisationId)).orderBy(desc(ptSessions.scheduledAt)),
      db.select().from(trainerAssignments).where(eq(trainerAssignments.organisationId, p.organisationId)),
      db.select().from(user),
    ]);
  const memberName = new Map(memberRows.map((m) => [m.id, `${m.fullName} (${m.memberCode})`]));
  const trainerName = new Map(trainers.map((t) => [t.id, t.displayName]));
  const balanceOf = (pkgId: string) =>
    ledger.filter((l) => l.ptPackageId === pkgId).reduce((s, l) => s + l.delta, 0);
  const canWriteTrainer = hasPermission(p, "trainers.write");
  const canSell = hasPermission(p, "pt.sell");
  const canDeliver = hasPermission(p, "pt.deliver");
  const usersWithoutProfile = userRows.filter(
    (u) => !trainers.some((t) => t.userId === u.id),
  );

  return (
    <>
      <PageHeader
        title="Trainers & Personal Training"
        description="Trainers only see their assigned clients. PT credits come from a ledger — completing a session spends exactly 1 credit, and expired packages cannot be spent."
      />
      {await flash(searchParams)}

      <Panel title={`Trainers (${trainers.length})`}>
        {trainers.length === 0 ? (
          <EmptyState text="No trainer profiles yet." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Trainer</TableHead>
                <TableHead className="hidden md:table-cell">Specialisations</TableHead>
                <TableHead>Assigned members</TableHead>
                <TableHead>Active</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {trainers.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="font-medium">{t.displayName}</TableCell>
                  <TableCell className="hidden whitespace-normal md:table-cell">{t.specialisations ?? "—"}</TableCell>
                  <TableCell className="whitespace-normal">
                    {assignments
                      .filter((a) => a.trainerId === t.id && !a.endsAt)
                      .map((a) => memberName.get(a.memberId))
                      .join(", ") || "—"}
                  </TableCell>
                  <TableCell>{t.isActive ? "Yes" : "No"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>

      {canWriteTrainer ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Create trainer profile">
            <form action={createTrainerAction} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="userId">Staff user</Label>
                <NativeSelect id="userId" name="userId" required className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                  {usersWithoutProfile.map((u) => (
                    <option key={u.id} value={u.id}>{u.name} ({u.email})</option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1">
                <Label htmlFor="displayName">Display name *</Label>
                <Input id="displayName" name="displayName" required />
              </div>
              <div className="space-y-1">
                <Label htmlFor="specialisations">Specialisations</Label>
                <Input id="specialisations" name="specialisations" placeholder="Strength, Mobility" />
              </div>
              <SubmitButton pendingText="Creating…">Create trainer profile</SubmitButton>
            </form>
          </Panel>
          <Panel title="Assign trainer to member">
            <form action={assignTrainerAction} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="trainerId">Trainer</Label>
                <NativeSelect id="trainerId" name="trainerId" required className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                  {trainers.map((t) => (
                    <option key={t.id} value={t.id}>{t.displayName}</option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1">
                <Label htmlFor="memberId">Member</Label>
                <NativeSelect id="memberId" name="memberId" required className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                  {memberRows.map((m) => (
                    <option key={m.id} value={m.id}>{m.fullName} ({m.memberCode})</option>
                  ))}
                </NativeSelect>
              </div>
              <SubmitButton pendingText="Assigning…">Assign</SubmitButton>
            </form>
          </Panel>
        </div>
      ) : null}

      {canSell ? (
        <Panel title="Sell a PT package (pending payment until verified)">
          <form action={createPtPackageAction} className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="ptMemberId">Member *</Label>
              <NativeSelect id="ptMemberId" name="memberId" required className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                {memberRows.map((m) => (
                  <option key={m.id} value={m.id}>{m.fullName} ({m.memberCode})</option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ptTrainerId">Trainer (blank = any eligible)</Label>
              <NativeSelect id="ptTrainerId" name="trainerId" className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="">Any eligible trainer</option>
                {trainers.map((t) => (
                  <option key={t.id} value={t.id}>{t.displayName}</option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ptName">Package name</Label>
              <Input id="ptName" name="name" defaultValue="10-session PT" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="totalCredits">Credits (sessions)</Label>
              <Input id="totalCredits" name="totalCredits" type="number" min="1" defaultValue={10} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ptPrice">Price (₦)</Label>
              <Input id="ptPrice" name="priceNaira" type="number" min="0" step="0.01" required placeholder="150000" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="validFrom">Valid from</Label>
                <Input id="validFrom" name="validFrom" type="date" defaultValue={today} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="validUntil">Valid until</Label>
                <Input id="validUntil" name="validUntil" type="date" />
              </div>
            </div>
            <div className="flex items-end sm:col-span-2">
              <SubmitButton pendingText="Creating…">Create package (pending payment)</SubmitButton>
            </div>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">
            Next: record the payment on the Payments page (purpose: PT package, select this package), then Finance verifies it to grant the credits.
          </p>
        </Panel>
      ) : null}

      <Panel title={`PT packages (${packages.length})`}>
        {packages.length === 0 ? (
          <EmptyState text="No PT packages yet." />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member / Package</TableHead>
                  <TableHead className="hidden lg:table-cell">Trainer</TableHead>
                  <TableHead className="hidden text-right lg:table-cell">Credits balance</TableHead>
                  <TableHead className="hidden lg:table-cell">Valid</TableHead>
                  <TableHead>Status</TableHead>
                  {canDeliver ? <TableHead>Complete session</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {packages.map((pkg) => (
                  <TableRow key={pkg.id}>
                    <TableCell>
                      <div className="font-medium">{memberName.get(pkg.memberId)}</div>
                      <div className="text-xs text-muted-foreground">
                        {pkg.name} · {formatNgn(pkg.priceMinor)} · {pkg.totalCredits} credits bought
                        <span className="block lg:hidden">
                          {balanceOf(pkg.id)} remaining · until {pkg.validUntil}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">{pkg.trainerId ? trainerName.get(pkg.trainerId) : "Any eligible"}</TableCell>
                    <TableCell className="hidden text-right font-semibold whitespace-normal tabular-nums lg:table-cell">{balanceOf(pkg.id)} remaining</TableCell>
                    <TableCell className="hidden text-xs lg:table-cell">{pkg.validFrom} → {pkg.validUntil}</TableCell>
                    <TableCell><StatusBadge value={pkg.status} /></TableCell>
                    {canDeliver ? (
                      <TableCell>
                        {pkg.status === "active" ? (
                          <form action={completePtAction} className="flex flex-col items-stretch gap-1.5 sm:flex-row sm:items-center">
                            <input type="hidden" name="ptPackageId" value={pkg.id} />
                            <Input name="notes" placeholder="Session note (optional)" aria-label="Session note (optional)" className="hidden h-11 w-full text-sm sm:block sm:h-8 sm:w-36 sm:text-xs" />
                            <SubmitButton size="sm" pendingText="Completing…">Complete (−1 credit)</SubmitButton>
                          </form>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Panel>

      <Panel title={`Recent PT sessions (${sessions.length})`}>
        {sessions.length === 0 ? (
          <EmptyState text="No PT sessions recorded yet." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Member</TableHead>
                <TableHead className="hidden md:table-cell">Trainer</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Credits charged</TableHead>
                <TableHead className="hidden md:table-cell">When</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sessions.slice(0, 10).map((s) => (
                <TableRow key={s.id}>
                  <TableCell>{memberName.get(s.memberId)}</TableCell>
                  <TableCell className="hidden md:table-cell">{trainerName.get(s.trainerId)}</TableCell>
                  <TableCell><StatusBadge value={s.status} /></TableCell>
                  <TableCell className="hidden md:table-cell">{s.creditsCharged}</TableCell>
                  <TableCell className="hidden md:table-cell">{(s.completedAt ?? s.scheduledAt) ? new Date((s.completedAt ?? s.scheduledAt) as string).toLocaleString() : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
    </>
  );
}
