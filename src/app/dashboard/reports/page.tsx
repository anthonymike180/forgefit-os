import { eq } from "drizzle-orm";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { db } from "@/lib/db";
import { formatNgn, todayInTz, diffDays } from "@/lib/core";
import { getPrincipal, hasPermission, staffHomePath } from "@/lib/principal";
import { redirect } from "next/navigation";
import {
  attendanceCheckins,
  classBookings,
  classSessions,
  equipment,
  leads,
  memberMemberships,
  members,
  paymentRecords,
  paymentReversals,
  ptCreditLedger,
  ptPackages,
  retentionFlags,
} from "@/db/schema";
import { PageHeader, Panel, StatusBadge, flash } from "@/components/ui-helpers";

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const p = (await getPrincipal())!;
  if (!hasPermission(p, "reports.read_org") && !hasPermission(p, "reports.read_branch"))
    redirect(staffHomePath(p));
  const org = p.organisationId;
  const today = todayInTz();
  const [payments, reversals, memberships, checkins, sessions, bookings, packages, ledger, flags, equipmentRows, leadRows, memberRows] =
    await Promise.all([
      db.select().from(paymentRecords).where(eq(paymentRecords.organisationId, org)),
      db.select().from(paymentReversals).where(eq(paymentReversals.organisationId, org)),
      db.select().from(memberMemberships).where(eq(memberMemberships.organisationId, org)),
      db.select().from(attendanceCheckins).where(eq(attendanceCheckins.organisationId, org)),
      db.select().from(classSessions).where(eq(classSessions.organisationId, org)),
      db.select().from(classBookings).where(eq(classBookings.organisationId, org)),
      db.select().from(ptPackages).where(eq(ptPackages.organisationId, org)),
      db.select().from(ptCreditLedger),
      db.select().from(retentionFlags).where(eq(retentionFlags.organisationId, org)),
      db.select().from(equipment).where(eq(equipment.organisationId, org)),
      db.select().from(leads).where(eq(leads.organisationId, org)),
      db.select().from(members).where(eq(members.organisationId, org)),
    ]);

  const verified = payments.filter((x) => x.status === "verified");
  const pending = payments.filter((x) => x.status === "pending_verification");
  const revenueMinor =
    verified.reduce((s, x) => s + x.amountMinor, 0) -
    reversals.reduce((s, x) => s + x.amountMinor, 0);
  const byMethod = new Map<string, number>();
  for (const v of verified) byMethod.set(v.method, (byMethod.get(v.method) ?? 0) + v.amountMinor);
  const pendingStale = pending.filter((x) => diffDays(x.recordedAt.slice(0, 10), today) >= 2).length;
  const expiring7 = memberships.filter((m) => m.lifecycleStatus === "active" && diffDays(today, m.endsOn) >= 0 && diffDays(today, m.endsOn) <= 7).length;
  const expiring30 = memberships.filter((m) => m.lifecycleStatus === "active" && diffDays(today, m.endsOn) >= 0 && diffDays(today, m.endsOn) <= 30).length;
  const allowedToday = checkins.filter((c) => c.decision === "allowed" && c.checkedInAt.slice(0, 10) === today).length;
  const deniedToday = checkins.filter((c) => c.decision === "denied" && c.checkedInAt.slice(0, 10) === today).length;
  const ptLiability = packages
    .filter((pkg) => pkg.status === "active")
    .reduce((s, pkg) => s + ledger.filter((l) => l.ptPackageId === pkg.id).reduce((a, l) => a + l.delta, 0), 0);
  const upcomingSessions = sessions.filter((s) => s.sessionDate >= today);
  const memberName = new Map(memberRows.map((m) => [m.id, m.fullName]));
  const canExport = hasPermission(p, "reports.export");

  const cards = [
    { label: "Verified revenue (NGN)", value: formatNgn(revenueMinor) },
    { label: "Pending payments", value: `${pending.length} (${formatNgn(pending.reduce((s, x) => s + x.amountMinor, 0))})` },
    { label: "Pending ≥2 days", value: String(pendingStale) },
    { label: "Expiring ≤7 days", value: String(expiring7) },
    { label: "Expiring ≤30 days", value: String(expiring30) },
    { label: "Check-ins today (allowed)", value: String(allowedToday) },
    { label: "Denials today", value: String(deniedToday) },
    { label: "PT credits liability (active)", value: String(ptLiability) },
    { label: "Open retention flags", value: String(flags.filter((f) => f.status === "open").length) },
    { label: "Equipment out of service", value: String(equipmentRows.filter((e) => e.status === "out_of_service").length) },
  ];

  return (
    <>
      <PageHeader
        title="Reports & Business Intelligence"
        description="Every number below is calculated live from database records. Revenue means verified payments (by verification) minus reversals. Pending payments are shown separately and never counted as revenue."
      />
      {await flash(searchParams)}

      <div className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-[20px] bg-border ring-1 ring-border lg:grid-cols-5">
        {cards.map((c) => (
          <div key={c.label} className="bg-card p-4 sm:p-5">
            <p className="text-[13px] text-muted-foreground">{c.label}</p>
            <p
              className={
                c.value.length > 14
                  ? "mt-1 text-base font-semibold tabular-nums sm:text-lg"
                  : "mt-1 text-xl font-semibold tabular-nums"
              }
            >
              {c.value}
            </p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {canExport ? (
          <Button asChild className="w-full sm:w-auto">
            <a href="/api/reports/export">Download verified payments CSV (₦)</a>
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">Your role cannot export reports (Finance/Owner/Manager only).</p>
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Verified revenue by method">
          {byMethod.size === 0 ? (
            <p className="text-sm text-muted-foreground">No verified payments yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Method</TableHead>
                  <TableHead className="text-right">Verified total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...byMethod.entries()].map(([method, total]) => (
                  <TableRow key={method}>
                    <TableCell>
                      {(
                        {
                          cash: "Cash",
                          pos_card: "Card / POS",
                          bank_transfer: "Bank Transfer",
                          ussd: "USSD",
                          mobile_money: "Mobile Money",
                          other: "Other",
                        } as Record<string, string>
                      )[method] ?? method.replaceAll("_", " ")}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatNgn(total)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>

        <Panel title="Lead funnel">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Count</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {["new", "contacted", "trial_booked", "qualified", "converted", "lost"].map((st) => (
                <TableRow key={st}>
                  <TableCell><StatusBadge value={st} /></TableCell>
                  <TableCell className="text-right tabular-nums">{leadRows.filter((l) => l.status === st).length}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Panel>

        <Panel title="Class occupancy (upcoming)">
          {upcomingSessions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No upcoming sessions.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead className="text-right">Confirmed / Capacity</TableHead>
                  <TableHead className="text-right">Waitlist</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {upcomingSessions.slice(0, 10).map((s) => {
                  const confirmed = bookings.filter((b) => b.sessionId === s.id && b.status === "confirmed").length;
                  const wait = bookings.filter((b) => b.sessionId === s.id && b.status === "waitlisted").length;
                  return (
                    <TableRow key={s.id}>
                      <TableCell>{s.sessionDate}</TableCell>
                      <TableCell className="text-right tabular-nums">{confirmed} / {s.capacity}</TableCell>
                      <TableCell className={`text-right tabular-nums ${wait > 0 ? "font-semibold text-warning" : ""}`}>{wait}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Panel>

        <Panel title="Pending payments (excluded from revenue)">
          {pending.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing pending.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right">Age (days)</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pending.map((x) => (
                  <TableRow key={x.id}>
                    <TableCell>{memberName.get(x.memberId) ?? "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatNgn(x.amountMinor)}</TableCell>
                    <TableCell
                      className={
                        diffDays(x.recordedAt.slice(0, 10), today) >= 2
                          ? "text-right font-semibold text-warning tabular-nums"
                          : "text-right tabular-nums"
                      }
                    >
                      {diffDays(x.recordedAt.slice(0, 10), today)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>
      </div>
    </>
  );
}
