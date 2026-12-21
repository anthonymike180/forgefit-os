import Link from "next/link";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import {
  Bell,
  Dumbbell,
  LogOut,
  ScanLine,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { db } from "@/lib/db";
import { todayInTz } from "@/lib/core";
import { getPrincipal, hasPermission } from "@/lib/principal";
import {
  attendanceCheckins,
  branches,
  retentionFlags,
} from "@/db/schema";
import { signOutAction } from "@/app/actions";
import { AvatarInitials } from "@/components/visual";
import { MobileBottomNav, MobileMenuButton, SidebarNav, type NavItem } from "@/components/sidebar-nav";
import { UserMenu } from "@/components/user-menu";
import { FlashToaster } from "@/components/flash-toaster";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const principal = await getPrincipal();
  if (!principal) redirect("/sign-in");
  const memberOnly =
    principal.memberId &&
    principal.roleCodes.length === 1 &&
    principal.roleCodes[0] === "member";
  if (memberOnly) redirect("/portal");

  const today = todayInTz("Africa/Lagos");
  const [openFlags, todaysCheckins, branchRows] = await Promise.all([
    db
      .select({ id: retentionFlags.id })
      .from(retentionFlags)
      .where(
        and(
          eq(retentionFlags.organisationId, principal.organisationId),
          eq(retentionFlags.status, "open"),
        ),
      ),
    db
      .select()
      .from(attendanceCheckins)
      .where(eq(attendanceCheckins.organisationId, principal.organisationId)),
    db
      .select()
      .from(branches)
      .where(eq(branches.organisationId, principal.organisationId)),
  ]);
  const allowedToday = todaysCheckins.filter(
    (c) => c.decision === "allowed" && c.checkedInAt.slice(0, 10) === today,
  ).length;
  const deniedToday = todaysCheckins.filter(
    (c) => c.decision === "denied" && c.checkedInAt.slice(0, 10) === today,
  ).length;
  const branchName = branchRows[0]?.name ?? "Main branch";
  const dateLabel = new Intl.DateTimeFormat("en-NG", {
    timeZone: "Africa/Lagos",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date());

  const ALL_GROUPS: { label: string; items: NavItem[] }[] = [
    {
      label: "Main",
      items: [
        { href: "/dashboard", label: "Overview", icon: "dashboard" },
        { href: "/dashboard/leads", label: "Leads", icon: "leads" },
        { href: "/dashboard/members", label: "Members", icon: "members" },
        { href: "/dashboard/plans", label: "Plans", icon: "plans" },
      ],
    },
    {
      label: "Operations",
      items: [
        { href: "/dashboard/payments", label: "Payments", icon: "payments" },
        { href: "/dashboard/check-in", label: "QR Check-in", icon: "checkin" },
        { href: "/dashboard/classes", label: "Classes", icon: "classes" },
        { href: "/dashboard/trainers", label: "Trainers & PT", icon: "trainers" },
      ],
    },
    {
      label: "Manage",
      items: [
        { href: "/dashboard/assessments", label: "Assessments", icon: "assessments" },
        {
          href: "/dashboard/retention",
          label: "Retention",
          icon: "retention",
          count: openFlags.length,
        },
        { href: "/dashboard/operations", label: "Equipment & Retail", icon: "operations" },
        { href: "/dashboard/reports", label: "Reports", icon: "reports" },
        { href: "/dashboard/audit", label: "Audit Log", icon: "audit" },
      ],
    },
  ];

  // Role-based navigation: staff only see the sections their job needs.
  // The full Overview is Owner/Manager only; Finance has no front-desk
  // workspaces (check-in/classes); Trainers have no leads/payments/reports.
  const NAV_VISIBILITY: Record<string, string[]> = {
    "/dashboard": ["org_owner", "branch_manager"],
    "/dashboard/leads": ["org_owner", "branch_manager", "front_desk"],
    "/dashboard/members": ["org_owner", "branch_manager", "front_desk", "finance"],
    "/dashboard/plans": ["org_owner", "branch_manager", "front_desk", "trainer", "finance"],
    "/dashboard/payments": ["org_owner", "branch_manager", "front_desk", "finance"],
    "/dashboard/check-in": ["org_owner", "branch_manager", "front_desk", "trainer"],
    "/dashboard/classes": ["org_owner", "branch_manager", "front_desk", "trainer"],
    "/dashboard/trainers": ["org_owner", "branch_manager", "front_desk", "trainer", "finance"],
    "/dashboard/assessments": ["org_owner", "branch_manager", "trainer"],
    "/dashboard/retention": ["org_owner", "branch_manager", "front_desk", "trainer"],
    "/dashboard/operations": ["org_owner", "branch_manager", "front_desk", "finance"],
    "/dashboard/reports": ["org_owner", "branch_manager", "finance"],
    "/dashboard/audit": ["org_owner", "branch_manager", "finance"],
  };
  const groups = ALL_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((item) =>
      (NAV_VISIBILITY[item.href] ?? []).some((r) => principal.roleCodes.includes(r)),
    ),
  })).filter((g) => g.items.length > 0);
  const showFrontDeskCard = principal.roleCodes.some((r) =>
    ["org_owner", "branch_manager", "front_desk"].includes(r),
  );
  const canViewRetention = hasPermission(principal, "retention.read");
  const canSearchMembers = principal.roleCodes.some((r) =>
    ["org_owner", "branch_manager", "front_desk", "finance"].includes(r),
  );

  return (
    <div className="min-h-screen bg-background">
      <div className="flex min-h-screen">
        {/* Sidebar — labelled on desktop, icon rail on tablet, hidden on phone */}
        <aside className="sticky top-0 hidden h-screen w-[76px] shrink-0 flex-col px-3 py-4 md:flex lg:w-[248px] lg:px-4">
          <Link href="/dashboard" className="mb-6 flex shrink-0 items-center gap-2.5 px-1" aria-label="ForgeFit OS home">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
              <Dumbbell className="size-5" aria-hidden="true" />
            </span>
            <span className="hidden leading-tight lg:block">
              <span className="block font-bold">ForgeFit OS</span>
              <span className="block text-xs text-muted-foreground">{branchName} · Demo gym</span>
            </span>
          </Link>

          <div className="min-h-0 flex-1 overflow-y-auto pe-1 [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-border">
            <TooltipProvider delayDuration={300}>
              <SidebarNav groups={groups} />
            </TooltipProvider>
          </div>

          <div className="mt-3 shrink-0 space-y-3">
            {showFrontDeskCard ? (
            <div className="hidden rounded-[20px] bg-pass p-4 text-pass-foreground lg:block">
              <p className="text-sm font-semibold">Front desk today</p>
              <p className="mt-1 text-sm text-white/80 tabular-nums">
                {allowedToday} checked in · {deniedToday} denied
              </p>
              <Button asChild variant="lime" className="mt-3 w-full font-semibold">
                <Link href="/dashboard/check-in">
                  <ScanLine aria-hidden="true" /> QR check-in
                </Link>
              </Button>
            </div>
            ) : null}
            <div className="flex flex-col items-center gap-2 border-t border-border pt-3 lg:flex-row">
              <AvatarInitials name={principal.name} />
              <span className="hidden min-w-0 flex-1 leading-tight lg:block">
                <span className="block truncate text-sm font-medium">{principal.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {principal.roleCodes.join(", ")}
                </span>
              </span>
              <form action={signOutAction} className="lg:ms-0">
                <Button type="submit" variant="ghost" size="icon" title="Sign out" aria-label="Sign out">
                  <LogOut aria-hidden="true" />
                </Button>
              </form>
            </div>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top bar on the tinted frame */}
          <header className="flex h-12 items-center gap-3 px-4">
            <span className="md:hidden">
              <MobileMenuButton groups={groups} />
            </span>
            <Link href="/dashboard" className="flex items-center gap-2 md:hidden" aria-label="ForgeFit OS home">
              <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
                <Dumbbell className="size-4" aria-hidden="true" />
              </span>
              <span className="font-bold">ForgeFit OS</span>
            </Link>

            {canSearchMembers ? (
            <form
              action="/dashboard/members"
              method="get"
              className="relative mx-auto hidden w-full max-w-md sm:block"
              role="search"
            >
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                name="q"
                type="search"
                placeholder="Search"
                aria-label="Search members"
                className="h-9 rounded-full border-transparent bg-white/80 ps-9 shadow-none"
              />
            </form>
            ) : null}

            <div className="ms-auto flex items-center gap-2 sm:ms-0">
              <span className="hidden text-xs text-muted-foreground xl:block">{dateLabel}</span>
              {canViewRetention ? (
              <Link
                href="/dashboard/retention"
                aria-label={`Retention alerts (${openFlags.length} open)`}
                title="Retention alerts"
                className="relative grid size-9 place-items-center rounded-full bg-white/80 text-foreground transition-colors hover:bg-white"
              >
                <Bell className="size-[18px]" aria-hidden="true" />
                {openFlags.length > 0 ? (
                  <span className="absolute -top-1 -right-1 grid min-w-5 place-items-center rounded-full bg-primary px-1 text-[11px] font-bold text-primary-foreground tabular-nums">
                    {openFlags.length}
                  </span>
                ) : null}
              </Link>
              ) : null}
              <span className="hidden md:block">
                <UserMenu
                  name={principal.name}
                  email={principal.email}
                  roleCodes={principal.roleCodes}
                  memberId={principal.memberId}
                  signOutAction={signOutAction}
                />
              </span>
              <span className="md:hidden">
                <AvatarInitials name={principal.name} size="sm" />
              </span>
              <form action={signOutAction} className="md:hidden">
                <Button type="submit" variant="ghost" size="icon" aria-label="Sign out" title="Sign out">
                  <LogOut aria-hidden="true" />
                </Button>
              </form>
            </div>
          </header>

          {/* White sheet inset on the tinted frame (framed-sheet shell) */}
          <div className="flex-1 overflow-hidden bg-card ring-1 ring-border md:mr-2 md:mb-2 md:rounded-[20px]">
            <main className="page-in mx-auto w-full max-w-[1600px] px-4 py-6 pb-24 sm:px-6 md:pb-6">
              {children}
            </main>
          </div>
        </div>
      </div>

      <MobileBottomNav groups={groups} />
      <Toaster position="top-center" />
      <FlashToaster />
    </div>
  );
}
