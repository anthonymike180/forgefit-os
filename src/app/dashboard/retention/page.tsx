import { desc, eq } from "drizzle-orm";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { db } from "@/lib/db";
import { getPrincipal, hasPermission, staffHomePath } from "@/lib/principal";
import { redirect } from "next/navigation";
import { members, retentionFlags, staffTasks, user } from "@/db/schema";
import { EmptyState, PageHeader, Panel, StatusBadge, flash } from "@/components/ui-helpers";
import { dismissRetentionAction, evaluateRetentionAction } from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";

const RULE_PLAIN: Record<string, string> = {
  expiring_soon: "Membership expires soon",
  dormant: "Has not checked in for a while",
  freeze_ending: "Freeze/membership ending soon",
  pt_expiring_unused: "PT credits expire soon (unused)",
  payment_pending_stale: "Payment waiting too long to be verified",
};

function describeFlag(ruleCode: string, factsJson: string, threshold: number): string {
  try {
    const facts = JSON.parse(factsJson) as Record<string, unknown>;
    const parts = Object.entries(facts)
      .filter(([k]) => k !== "ptPackageId" && k !== "pendingPaymentIds")
      .map(([k, v]) => `${k}: ${String(v)}`);
    return `Rule threshold: ${threshold}. Observed — ${parts.join(", ")}`;
  } catch {
    return `Rule threshold: ${threshold}`;
  }
}

export default async function RetentionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const p = (await getPrincipal())!;
  if (!hasPermission(p, "retention.read")) redirect(staffHomePath(p));
  const [flags, memberRows, tasks, userRows] = await Promise.all([
    db.select().from(retentionFlags).where(eq(retentionFlags.organisationId, p.organisationId)).orderBy(desc(retentionFlags.evaluatedAt)),
    db.select().from(members).where(eq(members.organisationId, p.organisationId)),
    db.select().from(staffTasks).where(eq(staffTasks.organisationId, p.organisationId)).orderBy(desc(staffTasks.createdAt)),
    db.select().from(user),
  ]);
  const memberName = new Map(memberRows.map((m) => [m.id, `${m.fullName} (${m.memberCode})`]));
  const userName = new Map(userRows.map((u) => [u.id, u.name]));
  const canEvaluate = hasPermission(p, "retention.evaluate");
  const canDismiss = hasPermission(p, "retention.dismiss");
  const openFlags = flags.filter((f) => ["open", "acknowledged"].includes(f.status));

  return (
    <>
      <PageHeader
        title="Retention Alerts & Tasks"
        description="Transparent rules-based flags. Every alert shows the rule, threshold, and observed facts that caused it."
      />
      {await flash(searchParams)}

      <Panel title="Run evaluation now">
        <p className="mb-3 text-sm text-muted-foreground">
          Rules (defaults): expiring ≤14 days · dormant ≥21 days without check-in · freeze ending ≤7 days ·
          PT credits expiring ≤14 days · payment pending ≥2 days. Re-running it is safe, and it will not duplicate open flags.
        </p>
        {canEvaluate ? (
          <form action={evaluateRetentionAction}>
            <SubmitButton pendingText="Evaluating…">Evaluate retention rules</SubmitButton>
          </form>
        ) : (
          <p className="text-sm text-muted-foreground">Your role cannot run evaluations. Managers can.</p>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          You can also run <code>npm run retention:evaluate</code> in a terminal.
        </p>
      </Panel>

      <Panel title={`Open flags (${openFlags.length})`}>
        {openFlags.length === 0 ? (
          <EmptyState text="No open retention flags. Run an evaluation above." />
        ) : (
          <div className="space-y-3">
            {openFlags.map((f) => (
              <div key={f.id} className="rounded-md border p-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium">{memberName.get(f.memberId)}</span>
                  <StatusBadge value={f.status} />
                  <span>{RULE_PLAIN[f.ruleCode] ?? f.ruleCode}</span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  Why flagged: {describeFlag(f.ruleCode, f.observedFacts, f.thresholdValue)}
                </p>
                <p className="text-xs text-muted-foreground">
                  Evaluated {new Date(f.evaluatedAt).toLocaleString()}
                  {f.assignedTo ? ` · assigned to ${userName.get(f.assignedTo)}` : ""}
                </p>
                {canDismiss ? (
                  <form action={dismissRetentionAction} className="mt-2 flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-end">
                    <input type="hidden" name="flagId" value={f.id} />
                    <Input name="reason" required placeholder="Dismissal reason (required)" aria-label="Dismissal reason" className="h-11 w-full text-sm sm:h-8 sm:w-64 sm:text-xs" />
                    <SubmitButton size="sm" variant="outline" pendingText="Dismissing…">Dismiss with reason</SubmitButton>
                  </form>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Panel title={`All flags (${flags.length})`}>
        {flags.length === 0 ? (
          <EmptyState text="No flags have been generated yet." />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Rule</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Why</TableHead>
                  <TableHead className="hidden md:table-cell">Evaluated</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {flags.slice(0, 30).map((f) => (
                  <TableRow key={f.id}>
                    <TableCell>{memberName.get(f.memberId)}</TableCell>
                    <TableCell>{RULE_PLAIN[f.ruleCode] ?? f.ruleCode}</TableCell>
                    <TableCell><StatusBadge value={f.status} /></TableCell>
                    <TableCell className="max-w-md text-xs whitespace-normal">
                      {describeFlag(f.ruleCode, f.observedFacts, f.thresholdValue)}
                      {f.reason ? <div className="text-muted-foreground">Note: {f.reason}</div> : null}
                    </TableCell>
                    <TableCell className="hidden whitespace-normal md:table-cell">{new Date(f.evaluatedAt).toLocaleString()}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Panel>

      <Panel title={`Staff tasks (${tasks.length})`}>
        {tasks.length === 0 ? (
          <EmptyState text="No staff tasks yet. Retention flags create tasks automatically." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Task</TableHead>
                <TableHead>Member</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Assigned to</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tasks.slice(0, 20).map((t) => (
                <TableRow key={t.id}>
                  <TableCell>{t.title}</TableCell>
                  <TableCell>{t.memberId ? memberName.get(t.memberId) : "—"}</TableCell>
                  <TableCell><StatusBadge value={t.status} /></TableCell>
                  <TableCell>{t.assignedTo ? userName.get(t.assignedTo) : "Unassigned"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
    </>
  );
}
