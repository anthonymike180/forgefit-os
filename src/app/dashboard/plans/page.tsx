import { asc, eq } from "drizzle-orm";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { db } from "@/lib/db";
import { formatNgn } from "@/lib/core";
import { getPrincipal, hasPermission } from "@/lib/principal";
import { branches, membershipPlans } from "@/db/schema";
import { EmptyState, PageHeader, Panel, flash } from "@/components/ui-helpers";
import { createPlanAction } from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";
import { NativeSelect } from "@/components/native-select";

export default async function PlansPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const p = (await getPrincipal())!;
  const [plans, branchRows] = await Promise.all([
    db.select().from(membershipPlans).where(eq(membershipPlans.organisationId, p.organisationId)).orderBy(asc(membershipPlans.durationDays)),
    db.select().from(branches).where(eq(branches.organisationId, p.organisationId)),
  ]);
  const canWrite = hasPermission(p, "plans.write");

  return (
    <>
      <PageHeader
        title="Membership Plans (₦)"
        description="Prices are in Nigerian Naira. Sold memberships snapshot the plan terms, so editing plans later never changes existing members."
      />
      {await flash(searchParams)}

      {canWrite ? (
        <Panel title="Create a plan">
          <form action={createPlanAction} className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="name">Plan name *</Label>
              <Input id="name" name="name" required placeholder="e.g. Monthly Flex" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="priceNaira">Price (₦) *</Label>
              <Input id="priceNaira" name="priceNaira" type="number" min="0" step="0.01" required placeholder="35000" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="durationDays">Duration (days) *</Label>
              <Input id="durationDays" name="durationDays" type="number" min="1" required placeholder="30" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="freezeAllowanceDays">Freeze allowance (days)</Label>
              <Input id="freezeAllowanceDays" name="freezeAllowanceDays" type="number" min="0" defaultValue={0} />
              <p className="text-xs text-muted-foreground">Demo defaults: Monthly 0 · Quarterly 14 · Annual 30</p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="branchId">Branch (blank = all branches)</Label>
              <NativeSelect id="branchId" name="branchId" className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="">All branches</option>
                {branchRows.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </NativeSelect>
            </div>
            <div className="flex items-end">
              <SubmitButton pendingText="Creating…">Create plan</SubmitButton>
            </div>
          </form>
        </Panel>
      ) : null}

      <Panel title={`Plans (${plans.length})`}>
        {plans.length === 0 ? (
          <EmptyState text="No plans yet." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Plan</TableHead>
                <TableHead>Duration</TableHead>
                <TableHead>Price</TableHead>
                <TableHead className="hidden md:table-cell">Freeze allowance</TableHead>
                <TableHead className="hidden md:table-cell">Active</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {plans.map((plan) => (
                <TableRow key={plan.id}>
                  <TableCell className="font-medium">{plan.name}</TableCell>
                  <TableCell>{plan.durationDays} days</TableCell>
                  <TableCell className="font-semibold whitespace-nowrap tabular-nums">
                    {formatNgn(plan.priceMinor)} {plan.currencyCode}
                    <div className="text-xs font-normal text-muted-foreground">
                      ≈ {formatNgn(Math.round(plan.priceMinor / plan.durationDays))}/day
                    </div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{plan.freezeAllowanceDays} days</TableCell>
                  <TableCell className="hidden md:table-cell">{plan.isActive ? "Yes" : "No"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
    </>
  );
}
