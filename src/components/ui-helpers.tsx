import Link from "next/link";
import { ChevronRight, PackageOpen } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  action,
  breadcrumb = true,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  breadcrumb?: boolean;
}) {
  return (
    <div className="mb-5">
      {breadcrumb ? (
        <nav aria-label="Breadcrumb" className="mb-1.5">
          <ol className="flex items-center gap-1 text-label text-muted-foreground">
            <li>
              <Link href="/dashboard" className="rounded-sm transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none">
                Dashboard
              </Link>
            </li>
            <li aria-hidden="true">
              <ChevronRight className="size-3.5" />
            </li>
            <li aria-current="page" className="font-medium text-foreground">
              {title}
            </li>
          </ol>
        </nav>
      ) : null}
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-full sm:basis-auto">
          <h1 className="text-page font-semibold tracking-tight">{title}</h1>
          {description ? (
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{description}</p>
          ) : null}
        </div>
        {action ? <div className="flex shrink-0 flex-wrap gap-2">{action}</div> : null}
      </div>
    </div>
  );
}

/**
 * Redirect feedback (?message= / ?error=) is now delivered as toasts by
 * <FlashToaster/> (mounted in the staff/portal layouts), which strips the
 * query params after showing the toast. This server-side placeholder is
 * kept so existing `await flash(searchParams)` call sites stay unchanged.
 */
export async function flash(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _searchParams: Promise<Record<string, string | string[] | undefined>>,
) {
  return null;
}

const SUCCESS_VALUES = new Set([
  "active", "verified", "confirmed", "allowed", "completed", "resolved",
  "in_service", "converted",
]);
const WARNING_VALUES = new Set([
  "pending_verification", "pending_payment", "waitlisted", "open",
  "scheduled", "frozen", "in_progress",
]);
const DANGER_VALUES = new Set([
  "rejected", "expired", "denied", "cancelled", "out_of_service",
  "suspended", "lost", "voided",
]);
const INFO_VALUES = new Set([
  "new", "contacted", "trial_booked", "qualified", "acknowledged",
]);

export function badgeVariantFor(value: string) {
  if (SUCCESS_VALUES.has(value)) return "success" as const;
  if (WARNING_VALUES.has(value)) return "warning" as const;
  if (DANGER_VALUES.has(value)) return "danger" as const;
  if (INFO_VALUES.has(value)) return "info" as const;
  return "neutral" as const;
}

export function StatusBadge({ value }: { value: string }) {
  return (
    <Badge variant={badgeVariantFor(value)}>{value.replaceAll("_", " ")}</Badge>
  );
}

export function Panel({
  title,
  description,
  action,
  className,
  children,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Card className={cn("mb-6", className)}>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div>
          <CardTitle className="text-card-title font-semibold">{title}</CardTitle>
          {description ? <CardDescription className="mt-0.5">{description}</CardDescription> : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function EmptyState({
  text,
  action,
}: {
  text: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 py-8 text-center">
      <span className="grid size-10 place-items-center rounded-full bg-secondary text-muted-foreground">
        <PackageOpen className="size-5" aria-hidden="true" />
      </span>
      <p className="max-w-md text-sm text-muted-foreground">{text}</p>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}

export function fieldClass() {
  return "w-full";
}
