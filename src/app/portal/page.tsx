import QRCode from "qrcode";
import { asc, desc, eq } from "drizzle-orm";
import { Dumbbell } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { diffDays, formatNgn, todayInTz } from "@/lib/core";
import { getPrincipal } from "@/lib/principal";
import {
  assessments,
  attendanceCheckins,
  classBookings,
  classSessions,
  classTypes,
  members,
  memberMemberships,
  paymentRecords,
  ptCreditLedger,
  ptPackages,
  receipts,
} from "@/db/schema";
import { EmptyState, Panel, StatusBadge, flash } from "@/components/ui-helpers";
import { Sparkline } from "@/components/visual";
import { effectiveStatus, issueQrToken } from "@/lib/services";
import { bookClassAction, cancelBookingAction } from "@/app/actions";
import { StatCard } from "@/components/stat-card";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { SubmitButton } from "@/components/submit-button";
import { cn } from "@/lib/utils";

export default async function PortalPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const p = (await getPrincipal())!;
  const memberId = p.memberId!;
  const today = todayInTz("Africa/Lagos");
  const [member] = await db.select().from(members).where(eq(members.id, memberId)).limit(1);
  const memberships = await db
    .select()
    .from(memberMemberships)
    .where(eq(memberMemberships.memberId, memberId))
    .orderBy(desc(memberMemberships.createdAt));
  const membership =
    memberships.find((m) =>
      ["active", "frozen", "suspended", "pending_payment"].includes(m.lifecycleStatus),
    ) ?? memberships[0] ?? null;
  const eff = membership ? effectiveStatus(membership, today) : "none";

  const payments = await db
    .select()
    .from(paymentRecords)
    .where(eq(paymentRecords.memberId, memberId))
    .orderBy(desc(paymentRecords.recordedAt));
  const receiptRows = await db.select().from(receipts);
  const receiptByPayment = new Map(receiptRows.map((r) => [r.paymentId, r.receiptNumber]));

  const bookings = await db
    .select()
    .from(classBookings)
    .where(eq(classBookings.memberId, memberId))
    .orderBy(desc(classBookings.createdAt));
  const allBookings = await db
    .select()
    .from(classBookings)
    .where(eq(classBookings.organisationId, p.organisationId));
  const sessions = await db
    .select()
    .from(classSessions)
    .where(eq(classSessions.organisationId, p.organisationId))
    .orderBy(asc(classSessions.sessionDate), asc(classSessions.startsAt));
  const types = await db.select().from(classTypes);
  const typeName = new Map(types.map((t) => [t.id, t.name]));
  const upcoming = sessions.filter((s) => s.sessionDate >= today && s.status === "scheduled");

  const ptPkgs = await db.select().from(ptPackages).where(eq(ptPackages.memberId, memberId));
  const ledger = await db.select().from(ptCreditLedger);
  const balanceOf = (pkgId: string) =>
    ledger.filter((l) => l.ptPackageId === pkgId).reduce((s, l) => s + l.delta, 0);
  const activePt = ptPkgs.filter((x) => x.status === "active");
  const creditsLeft = activePt.reduce((s, x) => s + Math.max(balanceOf(x.id), 0), 0);

  const myAssessments = await db
    .select()
    .from(assessments)
    .where(eq(assessments.memberId, memberId))
    .orderBy(asc(assessments.assessedOn));

  const history = await db
    .select()
    .from(attendanceCheckins)
    .where(eq(attendanceCheckins.memberId, memberId))
    .orderBy(desc(attendanceCheckins.checkedInAt));
  const checkinsThisMonth = history.filter(
    (h) => h.decision === "allowed" && h.checkedInAt.slice(0, 7) === today.slice(0, 7),
  ).length;
  const daysLeft = membership ? diffDays(today, membership.endsOn) : null;

  const nextBooking = bookings.find(
    (b) =>
      ["confirmed", "waitlisted"].includes(b.status) &&
      (upcoming.some((s) => s.id === b.sessionId)),
  );
  const nextSession = nextBooking
    ? upcoming.find((s) => s.id === nextBooking.sessionId)
    : upcoming[0] ?? null;

  const token = await issueQrToken(p.organisationId, memberId);
  const qrDataUrl = await QRCode.toDataURL(token, { width: 420, margin: 2 });

  return (
    <>
      <div className="mb-5">
        <h1 className="text-display font-bold tracking-tight">
          Hello, {member?.fullName.split(" ")[0] ?? "Member"}
        </h1>
        <p className="mt-1 text-body text-muted-foreground">
          {membership
            ? `${membership.planNameSnapshot} · ${eff.replaceAll("_", " ")} until ${membership.endsOn}${daysLeft !== null && daysLeft >= 0 ? ` (${daysLeft} days left)` : ""} · ${creditsLeft} PT credits left`
            : "Your membership, payments, bookings, PT credits, and progress — only your own information is shown here."}
        </p>
      </div>
      {await flash(searchParams)}

      <div className="grid items-start gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
        {/* Membership pass — the dark card, with the live QR inside it */}
        <div className="space-y-4">
          <div className="rounded-[20px] bg-pass p-5 text-pass-foreground">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-2 font-bold">
                <span className="grid size-8 place-items-center rounded-lg bg-lime-accent text-lime-accent-foreground">
                  <Dumbbell className="size-4" aria-hidden="true" />
                </span>
                ForgeFit OS
              </span>
              <span className="text-xs text-white/70">Lekki Main</span>
            </div>

            <p className="mt-6 text-2xl font-bold">{member?.fullName}</p>
            <p className="mt-0.5 font-mono text-sm text-white/75">{member?.memberCode}</p>

            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium">{membership?.planNameSnapshot ?? "No active plan"}</span>
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-xs font-bold",
                  eff === "active" ? "bg-lime-accent text-lime-accent-foreground" : "bg-white/20 text-white",
                )}
              >
                {eff.replaceAll("_", " ")}
              </span>
            </div>
            {membership ? (
              <p className="mt-1 text-sm text-white/75">
                Valid {membership.startsOn} → {membership.endsOn}
                {membership.freezeDaysUsed > 0 ? ` · freeze used ${membership.freezeDaysUsed}d` : ""}
              </p>
            ) : null}

            <div className="mx-auto mt-5 w-fit rounded-2xl bg-white p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qrDataUrl} alt="Your gym check-in QR code" width={210} height={210} />
            </div>
            <p className="mt-3 text-center text-xs text-white/70">
              Show this at the front desk. It refreshes often for safety — reload this page for a fresh code.
            </p>
          </div>

          <div className="rounded-[20px] bg-card p-4 ring-1 ring-border">
            <Label htmlFor="qrToken" className="text-xs text-muted-foreground">
              Check-in token (demo: copy this into the staff QR box)
            </Label>
            <textarea
              id="qrToken"
              readOnly
              rows={5}
              value={token}
              className="mt-1.5 w-full rounded-lg bg-secondary px-2 py-1.5 font-mono text-[11px] break-all"
            />
          </div>
        </div>

        {/* Right column */}
        <div className="min-w-0 space-y-5">
          <div className="grid grid-cols-3 gap-px overflow-hidden rounded-[20px] bg-border ring-1 ring-border">
            <StatCard
              label="PT credits left"
              value={String(creditsLeft)}
              caption={activePt.length > 0 ? `until ${activePt[0].validUntil}` : "No active PT package"}
            />
            <StatCard
              label="Check-ins this month"
              value={String(checkinsThisMonth)}
              caption="Allowed entries"
            />
            <StatCard
              label="Classes booked"
              value={String(bookings.filter((b) => ["confirmed", "waitlisted"].includes(b.status)).length)}
              caption="Upcoming & waitlisted"
            />
          </div>

          <Panel title="Next class">
            {nextSession ? (
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {typeName.get(nextSession.classTypeId)}
                    {nextBooking ? (
                      <span className="ms-2 align-middle">
                        <StatusBadge value={nextBooking.status} />
                      </span>
                    ) : null}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {nextSession.sessionDate} ·{" "}
                    {new Date(nextSession.startsAt).toLocaleTimeString("en-NG", {
                      hour: "numeric",
                      minute: "2-digit",
                      timeZone: "Africa/Lagos",
                    })}
                    {nextSession.roomLabel ? ` · ${nextSession.roomLabel}` : ""}
                  </p>
                </div>
                {nextBooking ? (
                  <ConfirmDialog
                    trigger={<Button type="button" variant="outline" size="sm">Cancel booking</Button>}
                    title="Cancel this booking?"
                    description="Your place will be released. If someone is waiting, the first eligible person will be promoted automatically."
                  >
                    <form action={cancelBookingAction} className="flex justify-end gap-2">
                      <input type="hidden" name="bookingId" value={nextBooking.id} />
                      <SubmitButton variant="destructive" size="sm" pendingText="Cancelling…">Yes, cancel booking</SubmitButton>
                    </form>
                  </ConfirmDialog>
                ) : (
                  <form action={bookClassAction}>
                    <input type="hidden" name="sessionId" value={nextSession.id} />
                    <input type="hidden" name="memberId" value={memberId} />
                    <Button type="submit" size="sm">Book this class</Button>
                  </form>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No upcoming classes right now.</p>
            )}
          </Panel>

          <Panel title="Your PT packages">
            {ptPkgs.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No PT packages yet. Ask the front desk — credits appear here after your payment is verified.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {ptPkgs.map((pkg) => (
                  <li key={pkg.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
                    <span className="font-medium">{pkg.name}</span>
                    <StatusBadge value={pkg.status} />
                    <span className="tabular-nums">
                      {balanceOf(pkg.id)} of {pkg.totalCredits} credits left
                    </span>
                    <span className="text-muted-foreground">until {pkg.validUntil}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Recent check-ins">
            {history.length === 0 ? (
              <p className="text-sm text-muted-foreground">No check-ins yet — show your pass at the front desk.</p>
            ) : (
              <ul className="divide-y divide-border">
                {history.slice(0, 5).map((h) => (
                  <li key={h.id} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className="flex-1">{new Date(h.checkedInAt).toLocaleString("en-NG")}</span>
                    <StatusBadge value={h.decision} />
                    {h.denialReason ? (
                      <span className="text-xs text-muted-foreground">{h.denialReason.replaceAll("_", " ")}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <div className="mt-5">
        <Panel title="Book a class">
          {upcoming.length === 0 ? (
            <EmptyState text="No upcoming classes right now." />
          ) : (
            <div className="space-y-2">
              {upcoming.map((s) => {
                const mine = bookings.find(
                  (b) => b.sessionId === s.id && ["confirmed", "waitlisted"].includes(b.status),
                );
                const confirmedCount = allBookings.filter(
                  (b) => b.sessionId === s.id && b.status === "confirmed",
                ).length;
                const waitlist = allBookings
                  .filter((b) => b.sessionId === s.id && b.status === "waitlisted")
                  .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
                const waitPos = mine ? waitlist.findIndex((b) => b.id === mine.id) : -1;
                return (
                  <div key={s.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-secondary/60 px-4 py-3">
                    <div className="min-w-0 flex-1 text-sm">
                      <span className="font-medium">{typeName.get(s.classTypeId)}</span>{" "}
                      · {s.sessionDate}{" "}
                      {new Date(s.startsAt).toLocaleTimeString("en-NG", {
                        hour: "numeric",
                        minute: "2-digit",
                        timeZone: "Africa/Lagos",
                      })}
                      <span className="text-muted-foreground tabular-nums">
                        {" "}· {confirmedCount}/{s.capacity} booked
                        {mine?.status === "waitlisted" && waitPos >= 0
                          ? ` · you are #${waitPos + 1} on the waiting list`
                          : ""}
                      </span>
                      {mine ? (
                        <span className="ms-2 align-middle"><StatusBadge value={mine.status} /></span>
                      ) : null}
                    </div>
                    {mine ? (
                      <ConfirmDialog
                        trigger={<Button type="button" size="sm" variant="outline">Cancel</Button>}
                        title="Cancel this booking?"
                        description="Your place will be released. If someone is waiting, the first eligible person will be promoted automatically."
                      >
                        <form action={cancelBookingAction} className="flex justify-end gap-2">
                          <input type="hidden" name="bookingId" value={mine.id} />
                          <SubmitButton variant="destructive" size="sm" pendingText="Cancelling…">Yes, cancel</SubmitButton>
                        </form>
                      </ConfirmDialog>
                    ) : (
                      <form action={bookClassAction}>
                        <input type="hidden" name="sessionId" value={s.id} />
                        <input type="hidden" name="memberId" value={memberId} />
                        <Button type="submit" size="sm">
                          {confirmedCount >= s.capacity ? "Join waitlist" : "Book"}
                        </Button>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            Free cancellation until 4 hours before class. If a full class frees a seat, the earliest waiting member is promoted automatically.
          </p>
        </Panel>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Panel title="Your payments & receipts (₦)">
          {payments.length === 0 ? (
            <EmptyState text="No payments recorded for you yet." />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Purpose</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Receipt</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payments.map((pay) => (
                    <TableRow key={pay.id}>
                      <TableCell>{new Date(pay.recordedAt).toLocaleDateString("en-NG")}</TableCell>
                      <TableCell>{pay.purpose.replaceAll("_", " ")}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{formatNgn(pay.amountMinor)}</TableCell>
                      <TableCell><StatusBadge value={pay.status} /></TableCell>
                      <TableCell>{receiptByPayment.get(pay.id) ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </Panel>

        <Panel title="Your fitness progress">
          {myAssessments.length === 0 ? (
            <EmptyState text="No assessments yet — your trainer will record one after your first session." />
          ) : (
            <>
              <div className="mb-3 flex items-center gap-3">
                <span className="text-xs text-muted-foreground">Weight trend</span>
                <Sparkline
                  values={myAssessments
                    .filter((a) => a.weightKg !== null)
                    .map((a) => a.weightKg as number)}
                  width={160}
                  height={36}
                />
                <span className="text-xs text-muted-foreground">
                  {myAssessments.filter((a) => a.weightKg !== null).length >= 2
                    ? "latest vs first recorded"
                    : "one recording so far"}
                </span>
              </div>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right">Weight</TableHead>
                      <TableHead className="text-right">Body fat</TableHead>
                      <TableHead className="text-right">Muscle</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {[...myAssessments].reverse().map((a) => (
                      <TableRow key={a.id}>
                        <TableCell>{a.assessedOn}</TableCell>
                        <TableCell className="text-right tabular-nums">{a.weightKg ?? "—"}</TableCell>
                        <TableCell className="text-right tabular-nums">{a.bodyFatPct ?? "—"}</TableCell>
                        <TableCell className="text-right tabular-nums">{a.muscleMassKg ?? "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </Panel>
      </div>
    </>
  );
}
