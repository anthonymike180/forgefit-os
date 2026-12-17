import { desc, eq } from "drizzle-orm";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { db } from "@/lib/db";
import { getPrincipal, hasPermission } from "@/lib/principal";
import { auditLogs, members, user } from "@/db/schema";
import { EmptyState, PageHeader, Panel, flash } from "@/components/ui-helpers";

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const p = (await getPrincipal())!;
  const canRead = hasPermission(p, "audit.read");

  if (!canRead) {
    return (
      <>
        <PageHeader title="Audit Log" description="Append-only record of sensitive actions." />
        <Panel title="Access denied">
          <p className="text-sm text-muted-foreground">
            Your role cannot view the audit log. Owners, branch managers (branch scope), and finance can.
          </p>
        </Panel>
      </>
    );
  }

  const [rows, userRows, memberRows] = await Promise.all([
    db.select().from(auditLogs).where(eq(auditLogs.organisationId, p.organisationId)).orderBy(desc(auditLogs.createdAt)),
    db.select().from(user),
    db.select().from(members),
  ]);
  const userName = new Map(userRows.map((u) => [u.id, u.name]));
  const memberName = new Map(memberRows.map((m) => [m.id, m.fullName]));
  const scoped = p.roleCodes.includes("org_owner") || p.roleCodes.includes("finance")
    ? rows
    : rows.filter((r) => !r.branchId || p.branchIds.includes(r.branchId));

  return (
    <>
      <PageHeader
        title="Audit Log"
        description="Every payment verification, membership adjustment, credit/stock change, dismissal, and export — who did it, when, and why. Rows cannot be edited or deleted in this app."
      />
      {await flash(searchParams)}
      <Panel title={`Audit events (${scoped.length})`}>
        {scoped.length === 0 ? (
          <EmptyState text="No audit events in your scope yet. Verify a payment or freeze a membership to see one appear." />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead className="hidden md:table-cell">Member</TableHead>
                  <TableHead className="hidden lg:table-cell">Reason</TableHead>
                  <TableHead className="hidden lg:table-cell">Before → After</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {scoped.slice(0, 50).map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-xs whitespace-nowrap">
                      <span className="md:hidden">
                        {new Date(r.createdAt).toLocaleDateString("en-NG")}
                      </span>
                      <span className="hidden md:inline">
                        {new Date(r.createdAt).toLocaleString()}
                      </span>
                    </TableCell>
                    <TableCell className="font-medium">{r.action}</TableCell>
                    <TableCell>{userName.get(r.actorUserId) ?? "—"}</TableCell>
                    <TableCell className="hidden md:table-cell">{r.memberId ? memberName.get(r.memberId) ?? "—" : "—"}</TableCell>
                    <TableCell className="hidden max-w-xs text-xs lg:table-cell">{r.reason ?? "—"}</TableCell>
                    <TableCell className="hidden max-w-md text-xs lg:table-cell">
                      {r.beforeJson ? <span className="text-muted-foreground">{r.beforeJson}</span> : null}
                      {r.beforeJson && r.afterJson ? " → " : null}
                      {r.afterJson ?? "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Panel>
    </>
  );
}
