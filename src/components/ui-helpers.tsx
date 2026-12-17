import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-start gap-3">
      <div className="min-w-0 flex-1 basis-full sm:basis-auto">
        <h1 className="text-[26px] leading-tight font-semibold tracking-tight">{title}</h1>
        {description ? (
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action ? <div className="flex shrink-0 flex-wrap gap-2">{action}</div> : null}
    </div>
  );
}

export async function flash(searchParams: Promise<Record<string, string | string[] | undefined>>) {
  const sp = await searchParams;
  const message = typeof sp.message === "string" ? sp.message : null;
  const error = typeof sp.error === "string" ? sp.error : null;
  return (
    <>
      {message ? (
        <div className="mb-4 rounded-md border border-green-300 bg-green-50 px-4 py-3 text-sm text-green-900">
          {message}
        </div>
      ) : null}
      {error ? (
        <div className="mb-4 rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">
          {error}
        </div>
      ) : null}
    </>
  );
}

export function StatusBadge({ value }: { value: string }) {
  const variant =
    value === "active" || value === "verified" || value === "confirmed" || value === "allowed" || value === "completed" || value === "resolved"
      ? "default"
      : value === "pending_verification" || value === "pending_payment" || value === "waitlisted" || value === "open" || value === "scheduled"
        ? "secondary"
        : "outline";
  return <Badge variant={variant}>{value.replaceAll("_", " ")}</Badge>;
}

export function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export function EmptyState({ text }: { text: string }) {
  return <p className="py-6 text-sm text-muted-foreground">{text}</p>;
}

export function fieldClass() {
  return "w-full";
}
