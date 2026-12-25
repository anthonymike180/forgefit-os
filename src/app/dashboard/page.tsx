import Link from "next/link";
import { and, asc, desc, eq } from "drizzle-orm";
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  HeartPulse,
  Plus,
  ScanLine,
  ShieldAlert,
  UserPlus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { db } from "@/lib/db";
import { addDays, diffDays, formatNgn, todayInTz } from "@/lib/core";
import { canAccessOverview, getPrincipal, hasPermission, staffHomePath } from "@/lib/principal";
import { redirect } from "next/navigation";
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
import { StatCard } from "@/components/stat-card";
import { effectiveStatus } from "@/lib/services";

const TZ = "Africa/Lagos";

/** One money format across the dashboard: whole naira, no trailing .00 */
function formatNgnWhole(minor: number): string {
  return formatNgn(minor).replace(/\.00$/, "");
}

function monthBuckets(today: string, count: number) {
  const [y, m] = today.split("-").map(Number);
  const buckets: { key: string; label: string }[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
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
  // The full operations overview is Owner/Manager only. Other staff land
  // on the workspace for their job (front desk check-in, finance payments,
  // trainer sessions).
  if (!canAccessOverview(p)) redirect(staffHomePath(p));
  const sp = await searchParams;
  const metric = sp.metric === "checkins" ? "checkins" : "revenue";
  const rangeRaw = Array.isArray(sp.range) ? sp.range[0] : sp.range;
  const range = rangeRaw === "3" || rangeRaw === "12" ? Number(rangeRaw) : 6;
  const today = todayInTz(TZ);
  const org = p.organisationId;
  const buckets = monthBuckets(today, range);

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
        ? `${formatNgnWhole(last30)} in the last 30 days`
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

  // Chart series (last N calendar months by ?range=3|6|12, bucketed from real records)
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
      display: formatNgnWhole(Math.max(value, 0)),
    };
  });

  const findingParts: string[] = [];
  if (pending.length > 0)
    findingParts.push(
      `${pending.length} payment${pending.length === 1 ? "" : "s"} waiting verification (${formatNgnWhole(pending.reduce((s, x) => s + x.amountMinor, 0))})`,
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
  const nextDayLabel = !nextSession
    ? null
    : nextSession.sessionDate === today
      ? "Today"
      : nextSession.sessionDate === addDays(today, 1)
        ? "Tomorrow"
        : new Date(`${nextSession.sessionDate}T00:00:00Z`).toLocaleDateString("en-NG", {
            weekday: "short",
            timeZone: TZ,
          });

  const recentPayments = [...payments]
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
    .slice(0, 5);

  const attention: {
    chip: string;
    icon: typeof CreditCard;
    title: string;
    detail: string;
    href: string;
    cta: string;
  }[] = [
    ...pending.slice(0, 3).map((pay) => ({
      chip: "bg-secondary text-muted-foreground",
      icon: CreditCard,
      title: `Verify ${formatNgnWhole(pay.amountMinor)} — ${memberName.get(pay.memberId) ?? "Member"}`,
      detail: `${pay.method.replaceAll("_", " ")} · waiting ${diffDays(pay.recordedAt.slice(0, 10), today)}d`,
      href: "/dashboard/payments",
      cta: "Review",
    })),
    ...expiring7.slice(0, 2).map((m) => ({
      chip: "bg-secondary text-muted-foreground",
      icon: CalendarClock,
      title: `${memberName.get(m.memberId) ?? "Member"} expires ${m.endsOn}`,
      detail: `${m.planNameSnapshot} · ${diffDays(today, m.endsOn)}d left`,
      href: "/dashboard/members",
      cta: "View",
    })),
    ...(deniedToday.length > 0
      ? [
          {
            chip: "bg-secondary text-muted-foreground",
            icon: ShieldAlert,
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
            chip: "bg-secondary text-muted-foreground",
            icon: HeartPulse,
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
      value: formatNgnWhole(totalRevenueMinor),
      caption: revenueCaption,
      lead: true,
    },
    {
      label: "Pending verification",
      value: String(pending.length),
      valueClassName: pending.length > 0 ? "text-warning" : undefined,
      caption:
        pending.length > 0
          ? `${formatNgnWhole(pending.reduce((s, x) => s + x.amountMinor, 0))} pending, not revenue yet`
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
          <h1 className="text-display font-medium">Overview</h1>
          <p className="mt-1 text-body text-muted-foreground">
            {findingParts.length > 0
              ? findingParts.join(" · ")
              : "Everything is quiet today. No payments, expiries, or alerts need attention."}
          </p>
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(300px,360px)]">
        {/* Main column */}
        <div className="min-w-0 space-y-5">
          {/* KPI strip: one container split into equal cells */}
          <div className="page-in grid grid-cols-2 gap-px overflow-hidden rounded-[20px] bg-border ring-1 ring-border md:grid-cols-4 lg:grid-cols-2 2xl:grid-cols-4">
            {kpis.map((kpi) => (
              <StatCard
                key={kpi.label}
                label={kpi.label}
                value={kpi.value}
                caption={kpi.caption}
                lead={kpi.lead}
                valueClassName={kpi.valueClassName}
              />
            ))}
          </div>

          {/* Main chart */}
          <Card className="page-in py-0" style={{ animationDelay: "60ms" }}>
            <CardHeader className="flex-row flex-wrap items-start justify-between gap-3 pt-5 pb-0">
              <div>
                <CardTitle className="text-base font-medium">
                  {metric === "checkins" ? "Check-ins" : "Verified revenue"}
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  {metric === "checkins"
                    ? `Allowed check-ins · last ${range} months`
                    : `NGN · verified payments minus reversals · last ${range} months`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex w-fit shrink-0 rounded-full bg-secondary p-1" role="tablist" aria-label="Chart range">
                  {[3, 6, 12].map((r) => (
                    <Link
                      key={r}
                      href={`/dashboard?metric=${metric}&range=${r}`}
                      aria-current={range === r ? "true" : undefined}
                      className={cn(
                        "flex min-h-9 items-center rounded-full px-3 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none",
                        range === r ? "bg-white" : "text-muted-foreground",
                      )}
                    >
                      {r}M
                    </Link>
                  ))}
                </div>
                <div className="flex w-fit shrink-0 rounded-full bg-secondary p-1" role="tablist" aria-label="Chart metric">
                  <Link
                    href={`/dashboard?metric=revenue&range=${range}`}
                    aria-current={metric === "revenue" ? "true" : undefined}
                    className={cn(
                      "flex min-h-9 items-center rounded-full px-3 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none",
                      metric === "revenue" ? "bg-white" : "text-muted-foreground",
                    )}
                  >
                    Revenue
                  </Link>
                  <Link
                    href={`/dashboard?metric=checkins&range=${range}`}
                    aria-current={metric === "checkins" ? "true" : undefined}
                    className={cn(
                      "flex min-h-9 items-center rounded-full px-3 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none",
                      metric === "checkins" ? "bg-white" : "text-muted-foreground",
                    )}
                  >
                    Check-ins
                  </Link>
                </div>
              </div>
            </CardHeader>
            <CardContent className="px-3 pb-4">
              <div className="overflow-x-auto">
                <div className="min-w-[540px] sm:min-w-0">
                  <BarChart data={chartData} kind={metric === "checkins" ? "count" : "money"} height={280} />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Attention queue */}
          <Card className="page-in py-0" style={{ animationDelay: "120ms" }}>
            <CardHeader className="pt-5 pb-2">
              <CardTitle className="text-base font-medium">Needs attention today</CardTitle>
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
                    <li
                      key={i}
                      className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-secondary/60"
                    >
                      <span
                        className={cn(
                          "grid size-9 shrink-0 place-items-center rounded-full",
                          item.chip,
                        )}
                        aria-hidden="true"
                      >
                        <item.icon className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{item.title}</p>
                        <p className="text-xs text-muted-foreground">{item.detail}</p>
                      </div>
                      <Button asChild variant="ghost" size="sm" className="shrink-0">
                        <Link href={item.href}>
                          {item.cta}{" "}
                          <ArrowRight
                            aria-hidden="true"
                            className="transition-transform duration-200 group-hover:translate-x-0.5"
                          />
                        </Link>
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right rail — two columns on tablet, stacked single column on desktop rail */}
        <div className="space-y-5 md:grid md:grid-cols-2 md:gap-5 md:space-y-0 lg:block lg:space-y-5">
          <div className="page-in md:col-span-2" style={{ animationDelay: "80ms" }}>
            <h2 className="mb-2 text-sm font-medium">Quick actions</h2>
            <div className="grid grid-cols-3 gap-2">
              {[
                { href: "/dashboard/payments", label: "Record payment", icon: Plus },
                { href: "/dashboard/check-in", label: "QR check-in", icon: ScanLine },
                { href: "/dashboard/leads", label: "New lead", icon: UserPlus },
              ].map((a) => (
                <Link
                  key={a.href}
                  href={a.href}
                  className="flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-2xl bg-secondary px-2 py-4 text-center text-[13px] leading-tight font-medium transition-[background-color,transform] duration-200 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none active:translate-y-px"
                >
                  <a.icon className="size-[18px] text-muted-foreground" aria-hidden="true" />
                  {a.label}
                </Link>
              ))}
            </div>
          </div>

          <div
            className="page-in rounded-[20px] bg-pass p-5 text-pass-foreground"
            style={{ animationDelay: "140ms" }}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-white/70">Next class</p>
              {nextDayLabel ? (
                <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-semibold text-white">
                  {nextDayLabel}
                </span>
              ) : null}
            </div>
            {nextSession ? (
              <>
                <p className="mt-1.5 text-2xl font-semibold">{typeName.get(nextSession.classTypeId)}</p>
                <p className="mt-1 text-sm text-white/80">
                  {new Date(`${nextSession.sessionDate}T00:00:00Z`).toLocaleDateString("en-NG", {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                    timeZone: TZ,
                  })}{" "}
                  ·{" "}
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
                  <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-white/20">
                    <div
                      className="h-full rounded-full bg-lime-accent"
                      style={{
                        width: `${nextSession.capacity > 0 ? Math.min(100, Math.round((nextConfirmed / nextSession.capacity) * 100)) : 0}%`,
                      }}
                    />
                  </div>
                </div>
                <Button asChild variant="lime" className="mt-4 w-full font-semibold">
                  <Link href="/dashboard/classes">View class &amp; bookings</Link>
                </Button>
              </>
            ) : (
              <p className="mt-1 text-sm text-white/80">No upcoming sessions scheduled.</p>
            )}
          </div>

          <div className="page-in" style={{ animationDelay: "200ms" }}>
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-medium">Recent payments</h2>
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
                  <li
                    key={pay.id}
                    className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-secondary/60"
                  >
                    <AvatarInitials name={memberName.get(pay.memberId) ?? "Member"} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{memberName.get(pay.memberId)}</p>
                      <p className="text-xs text-muted-foreground">
                        {pay.method.replaceAll("_", " ")} ·{" "}
                        {new Date(`${pay.recordedAt.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-NG", {
                          day: "numeric",
                          month: "short",
                          timeZone: "UTC",
                        })}
                      </p>
                    </div>
                    <div className="text-end">
                      <p className="text-sm font-medium tabular-nums">{formatNgnWhole(pay.amountMinor)}</p>
                      <p
                        className={cn(
                          "flex items-center justify-end gap-1 text-caption",
                          pay.status === "verified"
                            ? "text-success"
                            : pay.status === "pending_verification"
                              ? "text-warning"
                              : "text-danger",
                        )}
                      >
                        <span
                          className={cn(
                            "size-1.5 rounded-full",
                            pay.status === "verified" ? "bg-success" : pay.status === "pending_verification" ? "bg-warning" : "bg-danger",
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
