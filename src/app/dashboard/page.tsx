import Link from "next/link";
import { and, asc, desc, eq } from "drizzle-orm";
import {
  ArrowRight,
  CheckCircle2,
  Plus,
  ScanLine,
  UserPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { db } from "@/lib/db";
import { addDays, diffDays, formatNgn, todayInTz } from "@/lib/core";
import { getPrincipal, hasPermission } from "@/lib/principal";
import {
  attendanceCheckins,
  classBookings,
  classSessions,
  classTypes,
  leads,
  members,
  memberMemberships,
  paymentRecords,
  paymentReversals,
  retentionFlags,
  trainerProfiles,
} from "@/db/schema";
import { flash } from "@/components/ui-helpers";
import { AvatarInitials, BarChart } from "@/components/visual";
import { effectiveStatus } from "@/lib/services";

const TZ = "Africa/Lagos";

function monthBuckets(today: string) {
  const [y, m] = today.split("-").map(Number);
  const buckets: { key: string; label: string }[] = [];
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    const key = d.toISOString().slice(0, 7);
    const label = d.toLocaleString("en-NG", { month: "short", timeZone: "UTC" });
    buckets.push({ key, label });
  }
  return buckets;
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const p = (await getPrincipal())!;
  const sp = await searchParams;
  const metric = sp.metric === "checkins" ? "checkins" : "revenue";
  const today = todayInTz(TZ);
  const org = p.organisationId;
  const buckets = monthBuckets(today);

  const [
    payments,
    reversals,
    memberships,
    memberRows,
    checkins,
    sessions,
    bookings,
    types,
    trainers,
    flags,
    leadRows,
  ] = await Promise.all([
    db.select().from(paymentRecords).where(eq(paymentRecords.organisationId, org)),
    db.select().from(paymentReversals).where(eq(paymentReversals.organisationId, org)),
    db.select().from(memberMemberships).where(eq(memberMemberships.organisationId, org)).orderBy(desc(memberMemberships.createdAt)),
    db.select().from(members).where(eq(members.organisationId, org)),
    db.select().from(attendanceCheckins).where(eq(attendanceCheckins.organisationId, org)).orderBy(desc(attendanceCheckins.checkedInAt)),
    db.select().from(classSessions).where(eq(classSessions.organisationId, org)).orderBy(asc(classSessions.sessionDate), asc(classSessions.startsAt)),
    db.select().from(classBookings).where(eq(classBookings.organisationId, org)),
    db.select().from(classTypes).where(eq(classTypes.organisationId, org)),
    db.select().from(trainerProfiles).where(eq(trainerProfiles.organisationId, org)),
    db.select().from(retentionFlags).where(and(eq(retentionFlags.organisationId, org), eq(retentionFlags.status, "open"))),
    db.select().from(leads).where(eq(leads.organisationId, org)),
  ]);

  const memberName = new Map(memberRows.map((m) => [m.id, m.fullName]));
  const memberCode = new Map(memberRows.map((m) => [m.id, m.memberCode]));
  const typeName = new Map(types.map((t) => [t.id, t.name]));
  const trainerName = new Map(trainers.map((t) => [t.id, t.displayName]));

  const verified = payments.filter((x) => x.status === "verified");
  const pending = payments
    .filter((x) => x.status === "pending_verification")
    .sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  const totalRevenueMinor =
    verified.reduce((s, x) => s + x.amountMinor, 0) -
    reversals.reduce((s, x) => s + x.amountMinor, 0);
  const sumInWindow = (from: string, to: string) =>
    verified
      .filter((x) => {
        const d = (x.verifiedAt ?? "").slice(0, 10);
        return d >= from && d <= to;
      })
      .reduce((s, x) => s + x.amountMinor, 0);
  const last30 = sumInWindow(addDays(today, -29), today);
  const prior30 = sumInWindow(addDays(today, -59), addDays(today, -30));
  const revenueCaption =
    prior30 === 0
      ? last30 > 0
        ? `${formatNgn(last30)} in the last 30 days`
        : "No verified revenue in the last 30 days"
      : `${last30 >= prior30 ? "+" : "−"}${Math.abs(Math.round(((last30 - prior30) / prior30) * 100))}% vs prior 30 days`;

  const allowedToday = checkins.filter(
    (c) => c.decision === "allowed" && c.checkedInAt.slice(0, 10) === today,
  );
  const deniedToday = checkins.filter(
    (c) => c.decision === "denied" && c.checkedInAt.slice(0, 10) === today,
  );
  const activeMemberships = memberships.filter(
    (m) => effectiveStatus(m, today) === "active",
  );
  const expiring7 = memberships.filter(
    (m) =>
      effectiveStatus(m, today) === "active" &&
      diffDays(today, m.endsOn) >= 0 &&
      diffDays(today, m.endsOn) <= 7,
  );
  const newLeads = leadRows.filter((l) => l.status === "new").length;

  // Chart series (last 6 calendar months, bucketed from real records)
  const chartData = buckets.map((b) => {
    if (metric === "checkins") {
      const value = checkins.filter(
        (c) => c.decision === "allowed" && c.checkedInAt.slice(0, 7) === b.key,
      ).length;
      return { label: b.label, value, display: `${value} check-ins` };
    }
    const value =
      verified
        .filter((x) => (x.verifiedAt ?? "").slice(0, 7) === b.key)
        .reduce((s, x) => s + x.amountMinor, 0) -
      reversals
        .filter((x) => x.occurredAt.slice(0, 7) === b.key)
        .reduce((s, x) => s + x.amountMinor, 0);
    // Axis works in naira units (value is stored in kobo minor units).
    return {
      label: b.label,
      value: Math.max(value, 0) / 100,
      display: formatNgn(Math.max(value, 0)),
    };
  });

  const hourLagos = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", hourCycle: "h23" }).format(new Date()),
  );
  const greeting = hourLagos < 12 ? "Good morning" : hourLagos < 17 ? "Good afternoon" : "Good evening";
  const firstName = p.name.split(" ")[0];

  const findingParts: string[] = [];
  if (pending.length > 0)
    findingParts.push(
      `${pending.length} payment${pending.length === 1 ? "" : "s"} waiting verification (${formatNgn(pending.reduce((s, x) => s + x.amountMinor, 0))})`,
    );
  if (expiring7.length > 0)
    findingParts.push(`${expiring7.length} membership${expiring7.length === 1 ? "" : "s"} expiring this week`);
  if (deniedToday.length > 0)
    findingParts.push(`${deniedToday.length} denied check-in${deniedToday.length === 1 ? "" : "s"} today`);
  if (flags.length > 0)
    findingParts.push(`${flags.length} retention flag${flags.length === 1 ? "" : "s"} open`);
  if (newLeads > 0) findingParts.push(`${newLeads} new lead${newLeads === 1 ? "" : "s"} to contact`);

  const nextSession =
    sessions.find((s) => s.sessionDate >= today && s.status === "scheduled") ?? null;
  const nextSessionBookings = nextSession
    ? bookings.filter((b) => b.sessionId === nextSession.id)
    : [];
  const nextConfirmed = nextSessionBookings.filter((b) => b.status === "confirmed").length;
  const nextWaitlist = nextSessionBookings.filter((b) => b.status === "waitlisted").length;

  const recentPayments = [...payments]
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
    .slice(0, 5);

  const attention: { dot: string; title: string; detail: string; href: string; cta: string }[] = [
    ...pending.slice(0, 3).map((pay) => ({
      dot: "bg-amber-500",
      title: `Verify ${formatNgn(pay.amountMinor)} — ${memberName.get(pay.memberId) ?? "Member"}`,
      detail: `${pay.method.replaceAll("_", " ")} · waiting ${diffDays(pay.recordedAt.slice(0, 10), today)}d`,
      href: "/dashboard/payments",
      cta: "Review",
    })),
    ...expiring7.slice(0, 2).map((m) => ({
      dot: "bg-orange-500",
      title: `${memberName.get(m.memberId) ?? "Member"} expires ${m.endsOn}`,
      detail: `${m.planNameSnapshot} · ${diffDays(today, m.endsOn)}d left`,
      href: "/dashboard/members",
      cta: "View",
    })),
    ...(deniedToday.length > 0
      ? [
          {
            dot: "bg-red-500",
            title: `${deniedToday.length} denied check-in${deniedToday.length === 1 ? "" : "s"} today`,
            detail: "Latest reasons are on the check-in page",
            href: "/dashboard/check-in",
            cta: "View",
          },
        ]
      : []),
    ...(flags.length > 0
      ? [
          {
            dot: "bg-sky-500",
            title: `${flags.length} retention flag${flags.length === 1 ? "" : "s"} need follow-up`,
            detail: "Each flag shows the rule and facts behind it",
            href: "/dashboard/retention",
            cta: "Review",
          },
        ]
      : []),
  ].slice(0, 6);

  const kpis = [
    {
      label: "Verified revenue",
      value: formatNgn(totalRevenueMinor).replace(/\.00$/, ""),
      caption: revenueCaption,
      lead: true,
    },
    {
      label: "Pending verification",
      value: String(pending.length),
      caption:
        pending.length > 0
          ? `${formatNgn(pending.reduce((s, x) => s + x.amountMinor, 0))} waiting — not revenue yet`
          : "Nothing waiting",
    },
    {
      label: "Active memberships",
      value: String(activeMemberships.length),
      caption: `${memberRows.length} members total · ${newLeads} new leads`,
    },
    {
      label: "Check-ins today",
      value: String(allowedToday.length),
      caption: deniedToday.length > 0 ? `${deniedToday.length} denied today` : "No denials today",
    },
  ];

  return (
    <>
      {await flash(searchParams)}

      {/* Title row */}
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-[28px] leading-tight font-bold tracking-tight">
            {greeting}, {firstName}
          </h1>
          <p className="mt-1 text-[15px] text-muted-foreground">
            {findingParts.length > 0
              ? findingParts.join(" · ")
              : "Everything is quiet today — no payments, expiries, or alerts need attention."}
          </p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline" className="bg-white">
            <Link href="/dashboard/check-in">
              <ScanLine aria-hidden="true" /> QR check-in
            </Link>
          </Button>
          <Button asChild>
            <Link href="/dashboard/payments">
              <Plus aria-hidden="true" /> Record payment
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
        {/* Main column */}
        <div className="min-w-0 space-y-5">
          {/* KPI strip: one container split into equal cells */}
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[20px] bg-border ring-1 ring-border 2xl:grid-cols-4">
            {kpis.map((kpi) => (
              <div key={kpi.label} className="bg-card p-5">
                <p className="text-[13px] text-muted-foreground">{kpi.label}</p>
                <p
                  className={cn(
                    "mt-1 font-semibold whitespace-nowrap tabular-nums",
                    kpi.lead
                      ? "text-[clamp(1.1rem,1.9vw,1.65rem)] leading-tight"
                      : "text-2xl leading-tight",
                  )}
                >
                  {kpi.value}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{kpi.caption}</p>
              </div>
            ))}
          </div>

          {/* Main chart */}
          <Card className="py-0">
            <CardHeader className="flex-row items-center justify-between gap-3 pt-5 pb-0">
              <div>
                <CardTitle className="text-base font-semibold">
                  {metric === "checkins" ? "Check-ins" : "Verified revenue"}
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  {metric === "checkins"
                    ? "Allowed check-ins · last 6 months"
                    : "NGN · verified payments minus reversals · last 6 months"}
                </p>
              </div>
              <div className="flex w-fit shrink-0 rounded-full bg-secondary p-1" role="tablist" aria-label="Chart metric">
                <Link
                  href="/dashboard?metric=revenue"
                  aria-current={metric === "revenue" ? "true" : undefined}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-medium",
                    metric === "revenue" ? "bg-white" : "text-muted-foreground",
                  )}
                >
                  Revenue
                </Link>
                <Link
                  href="/dashboard?metric=checkins"
                  aria-current={metric === "checkins" ? "true" : undefined}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-medium",
                    metric === "checkins" ? "bg-white" : "text-muted-foreground",
                  )}
                >
                  Check-ins
                </Link>
              </div>
            </CardHeader>
            <CardContent className="px-3 pb-4">
              <BarChart data={chartData} kind={metric === "checkins" ? "count" : "money"} />
            </CardContent>
          </Card>

          {/* Attention queue */}
          <Card className="py-0">
            <CardHeader className="pt-5 pb-2">
              <CardTitle className="text-base font-semibold">Needs attention today</CardTitle>
            </CardHeader>
            <CardContent className="pb-4">
              {attention.length === 0 ? (
                <div className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
                  <CheckCircle2 className="size-5 text-primary" aria-hidden="true" />
                  Nothing is waiting on you right now.
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {attention.map((item, i) => (
                    <li key={i} className="flex items-center gap-3 py-3">
                      <span className={cn("size-2.5 shrink-0 rounded-full", item.dot)} aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{item.title}</p>
                        <p className="text-xs text-muted-foreground">{item.detail}</p>
                      </div>
                      <Button asChild variant="ghost" size="sm" className="shrink-0">
                        <Link href={item.href}>
                          {item.cta} <ArrowRight aria-hidden="true" />
                        </Link>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right rail */}
        <div className="space-y-5">
          <div>
            <h2 className="mb-2 text-sm font-semibold">Quick actions</h2>
            <div className="grid grid-cols-3 gap-2">
              {[
                { href: "/dashboard/payments", label: "Record payment", icon: Plus },
                { href: "/dashboard/check-in", label: "QR check-in", icon: ScanLine },
                { href: "/dashboard/leads", label: "New lead", icon: UserPlus },
              ].map((a) => (
                <Link
                  key={a.href}
                  href={a.href}
                  className="flex flex-col items-center gap-1.5 rounded-2xl bg-secondary px-2 py-4 text-center text-xs font-medium transition-colors hover:bg-accent"
                >
                  <a.icon className="size-5 text-primary" aria-hidden="true" />
                  {a.label}
                </Link>
              ))}
            </div>
          </div>

          <div className="rounded-[20px] bg-[#0C3B26] p-5 text-white">
            <p className="text-sm text-white/70">Next class</p>
            {nextSession ? (
              <>
                <p className="mt-1 text-xl font-bold">{typeName.get(nextSession.classTypeId)}</p>
                <p className="mt-1 text-sm text-white/80">
                  {nextSession.sessionDate} ·{" "}
                  {new Date(nextSession.startsAt).toLocaleTimeString("en-NG", {
                    hour: "numeric",
                    minute: "2-digit",
                    timeZone: TZ,
                  })}
                  {nextSession.roomLabel ? ` · ${nextSession.roomLabel}` : ""}
                </p>
                <div className="mt-3 flex items-center gap-2 text-sm">
                  <AvatarInitials
                    name={nextSession.trainerId ? trainerName.get(nextSession.trainerId) ?? "Trainer" : "Front desk"}
                    size="sm"
                  />
                  <span className="text-white/85">
                    {nextSession.trainerId ? trainerName.get(nextSession.trainerId) : "Front desk led"}
                  </span>
                </div>
                <div className="mt-4">
                  <div className="flex justify-between text-xs text-white/70 tabular-nums">
                    <span>
                      {nextConfirmed} of {nextSession.capacity} booked
                    </span>
                    {nextWaitlist > 0 ? <span>{nextWaitlist} waiting</span> : null}
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/20">
                    <div
                      className="h-full rounded-full bg-[#A3E635]"
                      style={{
                        width: `${nextSession.capacity > 0 ? Math.min(100, Math.round((nextConfirmed / nextSession.capacity) * 100)) : 0}%`,
                      }}
                    />
                  </div>
                </div>
                <Button asChild className="mt-4 w-full bg-[#A3E635] font-semibold text-[#14532D] hover:bg-[#BCEB5A]">
                  <Link href="/dashboard/classes">View class &amp; bookings</Link>
                </Button>
              </>
            ) : (
              <p className="mt-1 text-sm text-white/80">No upcoming sessions scheduled.</p>
            )}
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-semibold">Recent payments</h2>
              <Button asChild variant="ghost" size="sm">
                <Link href="/dashboard/payments">View all</Link>
              </Button>
            </div>
            {recentPayments.length === 0 ? (
              <p className="rounded-2xl bg-secondary px-4 py-5 text-sm text-muted-foreground">
                No payments recorded yet.
              </p>
            ) : (
              <ul className="divide-y divide-border rounded-[20px] bg-card px-4 ring-1 ring-border">
                {recentPayments.map((pay) => (
                  <li key={pay.id} className="flex items-center gap-3 py-3">
                    <AvatarInitials name={memberName.get(pay.memberId) ?? "Member"} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{memberName.get(pay.memberId)}</p>
                      <p className="text-xs text-muted-foreground">
                        {pay.method.replaceAll("_", " ")} · {pay.recordedAt.slice(0, 10)}
                      </p>
                    </div>
                    <div className="text-end">
                      <p className="text-sm font-semibold tabular-nums">{formatNgn(pay.amountMinor)}</p>
                      <p className="flex items-center justify-end gap-1 text-[11px] text-muted-foreground">
                        <span
                          className={cn(
                            "size-1.5 rounded-full",
                            pay.status === "verified" ? "bg-emerald-500" : pay.status === "pending_verification" ? "bg-amber-500" : "bg-red-500",
                          )}
                          aria-hidden="true"
                        />
                        {hasPermission(p, "payments.read")
                          ? pay.status === "verified"
                            ? "Verified"
                            : pay.status === "pending_verification"
                              ? "Pending"
                              : "Rejected"
                          : pay.purpose}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              Showing {memberCode.size} members on file · amounts in NGN (₦).
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
