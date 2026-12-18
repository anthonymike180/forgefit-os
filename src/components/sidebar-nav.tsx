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
  ScanLine,
  ScrollText,
  Target,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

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
    <nav aria-label="Staff" className="space-y-5">
      {groups.map((group) => (
        <div key={group.label}>
          <p className="mb-1.5 hidden px-3 text-[13px] text-muted-foreground lg:block">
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
                          "flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm transition-[background-color,color] duration-200",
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
                              "ms-auto hidden rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums lg:inline",
                              active ? "bg-white/25 text-white" : "bg-primary/15 text-primary",
                            )}
                          >
                            {item.count}
                          </span>
                        ) : null}
                      </Link>
                    </TooltipTrigger>
                    <TooltipContent side="right">{item.label}</TooltipContent>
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
