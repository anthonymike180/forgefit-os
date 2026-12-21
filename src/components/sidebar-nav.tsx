"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  CalendarDays,
  ClipboardList,
  CreditCard,
  Dumbbell,
  HeartPulse,
  LayoutDashboard,
  Menu,
  ScanLine,
  ScrollText,
  Search,
  Target,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type NavItem = {
  href: string;
  label: string;
  icon: string;
  count?: number;
};

const ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  leads: Target,
  members: Users,
  plans: CreditCard,
  payments: Wallet,
  checkin: ScanLine,
  classes: CalendarDays,
  trainers: Dumbbell,
  assessments: ClipboardList,
  retention: HeartPulse,
  operations: Wrench,
  reports: BarChart3,
  audit: ScrollText,
};

export function SidebarNav({
  groups,
}: {
  groups: { label: string; items: NavItem[] }[];
}) {
  const pathname = usePathname();

  const isActive = (href: string) =>
    href === "/dashboard"
      ? pathname === "/dashboard"
      : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav aria-label="Staff" className="space-y-6">
      {groups.map((group) => (
        <div key={group.label}>
          <p className="mb-2 hidden px-3 text-label text-muted-foreground lg:block">
            {group.label}
          </p>
          <ul className="space-y-1">
            {group.items.map((item) => {
              const Icon = ICONS[item.icon] ?? LayoutDashboard;
              const active = isActive(item.href);
              return (
                <li key={item.href}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Link
                        href={item.href}
                        aria-label={item.label}
                        aria-current={active ? "page" : undefined}
                        title={item.label}
                        className={cn(
                          "flex min-h-9 items-center gap-3 rounded-xl px-3 py-2 text-sm transition-[background-color,color] duration-200",
                          active
                            ? "bg-primary font-semibold text-primary-foreground"
                            : "text-foreground/80 hover:bg-white/70 hover:text-foreground",
                        )}
                      >
                        <Icon className="size-[18px] shrink-0" aria-hidden="true" />
                        <span className="hidden lg:inline">{item.label}</span>
                        {typeof item.count === "number" && item.count > 0 ? (
                          <span
                            className={cn(
                              "ms-auto hidden font-mono text-caption tabular-nums lg:inline",
                              active ? "text-white/70" : "text-muted-foreground",
                            )}
                          >
                            {item.count}
                          </span>
                        ) : null}
                      </Link>
                    </TooltipTrigger>
                    <TooltipContent side="right" className="lg:hidden">
                      {item.label}
                    </TooltipContent>
                  </Tooltip>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function MobileBottomNav({ groups }: { groups: { label: string; items: NavItem[] }[] }) {
  const pathname = usePathname();
  const wanted = ["/dashboard", "/dashboard/payments", "/dashboard/check-in", "/dashboard/classes", "/dashboard/members"];
  const items = wanted
    .map((href) => groups.flatMap((g) => g.items).find((i) => i.href === href))
    .filter((i): i is NavItem => Boolean(i));

  return (
    <nav
      aria-label="Staff mobile"
      className="fixed inset-x-0 bottom-0 z-40 flex items-stretch justify-around border-t border-border bg-white/95 pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {items.map((item) => {
        const Icon = ICONS[item.icon] ?? LayoutDashboard;
        const active =
          item.href === "/dashboard"
            ? pathname === "/dashboard"
            : pathname.startsWith(item.href);
        const isCheckIn = item.href.includes("check-in");
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px]",
              isCheckIn
                ? "font-semibold text-primary"
                : active
                  ? "font-semibold text-foreground"
                  : "text-muted-foreground",
            )}
          >
            <span
              className={cn(
                "grid size-9 place-items-center rounded-full",
                isCheckIn && "bg-primary text-primary-foreground",
              )}
            >
              <Icon className="size-[18px]" aria-hidden="true" />
            </span>
            {item.label.replace("QR ", "")}
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * Phone/tablet menu button for the top bar: full navigation (all 13 staff
 * sections) plus member search, for viewports where the sidebar is hidden.
 */
export function MobileMenuButton({
  groups,
}: {
  groups: { label: string; items: NavItem[] }[];
}) {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/dashboard"
      ? pathname === "/dashboard"
      : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Open navigation menu"
          className="bg-white/80"
        >
          <Menu aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-[75vh] w-72 overflow-y-auto"
      >
        <div className="p-2">
          <form action="/dashboard/members" method="get" role="search" className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              name="q"
              type="search"
              placeholder="Search members"
              aria-label="Search members"
              className="h-10 rounded-full ps-9"
            />
          </form>
        </div>
        <DropdownMenuSeparator />
        {groups.map((group) => (
          <div key={group.label}>
            <DropdownMenuLabel className="text-label text-muted-foreground">
              {group.label}
            </DropdownMenuLabel>
            {group.items.map((item) => {
              const Icon = ICONS[item.icon] ?? LayoutDashboard;
              const active = isActive(item.href);
              return (
                <DropdownMenuItem
                  key={item.href}
                  asChild
                  className={cn(
                    "min-h-11 py-2.5",
                    active && "bg-accent font-medium text-accent-foreground",
                  )}
                >
                  <Link href={item.href} aria-current={active ? "page" : undefined}>
                    <Icon aria-hidden="true" />
                    {item.label}
                    {typeof item.count === "number" && item.count > 0 ? (
                      <span className="ms-auto font-mono text-caption text-muted-foreground tabular-nums">
                        {item.count}
                      </span>
                    ) : null}
                  </Link>
                </DropdownMenuItem>
              );
            })}
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
