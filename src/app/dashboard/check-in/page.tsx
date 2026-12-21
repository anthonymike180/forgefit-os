import { desc, eq } from "drizzle-orm";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { attendanceCheckins, branches, members, user } from "@/db/schema";
import { EmptyState, PageHeader, Panel, StatusBadge, flash } from "@/components/ui-helpers";
import { checkInTokenAction, manualCheckInAction } from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";
import { NativeSelect } from "@/components/native-select";

export default async function CheckInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const p = (await getPrincipal())!;
  if (!hasPermission(p, "attendance.checkin")) redirect(staffHomePath(p));
  const today = todayInTz();
  const [rows, memberRows, branchRows, userRows] = await Promise.all([
    db.select().from(attendanceCheckins).where(eq(attendanceCheckins.organisationId, p.organisationId)).orderBy(desc(attendanceCheckins.checkedInAt)),
    db.select().from(members).where(eq(members.organisationId, p.organisationId)),
    db.select().from(branches).where(eq(branches.organisationId, p.organisationId)),
    db.select().from(user),
  ]);
  const memberName = new Map(memberRows.map((m) => [m.id, `${m.fullName} (${m.memberCode})`]));
  const userName = new Map(userRows.map((u) => [u.id, u.name]));
  const canCheck = hasPermission(p, "attendance.checkin");
  const todays = rows.filter((r) => r.checkedInAt.slice(0, 10) === today);
  const siteBranch = branchRows[0];

  return (
    <>
      <PageHeader
        title="QR Check-in & Access"
        description="Paste a member's portal QR token, or use manual check-in when a phone is unavailable. Frozen, suspended, and expired memberships are denied with a reason."
      />
      {await flash(searchParams)}

      {canCheck ? (
        <>
          <Panel title="Scan / paste QR token">
            <form action={checkInTokenAction} className="space-y-3">
              {siteBranch ? <input type="hidden" name="branchId" value={siteBranch.id} /> : null}
              <div className="space-y-1">
                <Label htmlFor="token">Member QR token</Label>
                <Textarea
                  id="token"
                  name="token"
                  required
                  rows={3}
                  placeholder="Ask the member to open their portal QR page and copy the token under the QR code, then paste it here."
                />
                <p className="text-xs text-muted-foreground">
                  Demo tip: sign in as member@forgefit.demo → Member Portal → copy the token shown under the QR code (valid 2 minutes), then paste it here as Front Desk.
                </p>
              </div>
              <SubmitButton pendingText="Validating…">Validate &amp; check in</SubmitButton>
            </form>
          </Panel>

          <Panel title="Manual check-in (audited)">
            <form action={manualCheckInAction} className="flex flex-wrap items-end gap-2">
              {siteBranch ? <input type="hidden" name="branchId" value={siteBranch.id} /> : null}
              <div className="space-y-1">
                <Label htmlFor="memberId">Member</Label>
                <NativeSelect id="memberId" name="memberId" required className="h-11 w-full rounded-md border bg-background px-2 text-sm sm:h-9 sm:w-72">
                  {memberRows.map((m) => (
                    <option key={m.id} value={m.id}>{m.fullName} ({m.memberCode})</option>
                  ))}
                </NativeSelect>
              </div>
              <SubmitButton variant="outline" pendingText="Checking in…">Manual check-in</SubmitButton>
            </form>
            <p className="mt-2 text-xs text-muted-foreground">
              Try Chidi Nwosu (FG-1002, frozen) or Fatima Bello (FG-1003, expired) to see a denial with its reason.
            </p>
          </Panel>
        </>
      ) : (
        <Panel title="Check-in">
          <p className="text-sm text-muted-foreground">Your role cannot perform check-ins.</p>
        </Panel>
      )}

      <Panel title={`Today's attendance (${todays.length})`}>
        {todays.length === 0 ? (
          <EmptyState text="No check-in attempts today yet." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Time</TableHead>
                <TableHead>Member</TableHead>
                <TableHead>Decision</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead className="hidden md:table-cell">By</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {todays.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>{new Date(r.checkedInAt).toLocaleTimeString()}</TableCell>
                  <TableCell>{memberName.get(r.memberId)}</TableCell>
                  <TableCell><StatusBadge value={r.decision} /></TableCell>
                  <TableCell>{r.denialReason ? r.denialReason.replaceAll("_", " ") : "—"}</TableCell>
                  <TableCell className="hidden md:table-cell">{r.scannedBy ? userName.get(r.scannedBy) ?? "—" : "Self-scan"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>

      <Panel title={`Recent attempts (${rows.slice(0, 10).length} of ${rows.length})`}>
        {rows.length === 0 ? (
          <EmptyState text="No attendance records yet." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Member</TableHead>
                <TableHead>Decision</TableHead>
                <TableHead>Reason</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.slice(0, 10).map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap">
                    <span className="md:hidden">{new Date(r.checkedInAt).toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit" })}</span>
                    <span className="hidden md:inline">{new Date(r.checkedInAt).toLocaleString()}</span>
                  </TableCell>
                  <TableCell>{memberName.get(r.memberId)}</TableCell>
                  <TableCell><StatusBadge value={r.decision} /></TableCell>
                  <TableCell>{r.denialReason ? r.denialReason.replaceAll("_", " ") : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
    </>
  );
}
