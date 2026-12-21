import { asc, desc, eq } from "drizzle-orm";
import { Button } from "@/components/ui/button";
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
import { getPrincipal, hasPermission, staffHomePath } from "@/lib/principal";
import { redirect } from "next/navigation";
import {
  branches,
  equipment,
  inventoryMovements,
  maintenanceTickets,
  retailProducts,
  user,
} from "@/db/schema";
import { EmptyState, PageHeader, Panel, StatusBadge, flash } from "@/components/ui-helpers";
import {
  adjustInventoryAction,
  createEquipmentAction,
  createRetailAction,
  createTicketAction,
  updateTicketAction,
} from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";
import { NativeSelect } from "@/components/native-select";

export default async function OperationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const p = (await getPrincipal())!;
  // Equipment/retail operations are not part of a trainer-only workspace.
  if (
    p.roleCodes.includes("trainer") &&
    !p.roleCodes.some((r) => ["org_owner", "branch_manager", "front_desk", "finance"].includes(r))
  )
    redirect(staffHomePath(p));
  const [equipmentRows, ticketRows, productRows, movements, branchRows, userRows] =
    await Promise.all([
      db.select().from(equipment).where(eq(equipment.organisationId, p.organisationId)).orderBy(asc(equipment.name)),
      db.select().from(maintenanceTickets).where(eq(maintenanceTickets.organisationId, p.organisationId)).orderBy(desc(maintenanceTickets.createdAt)),
      db.select().from(retailProducts).where(eq(retailProducts.organisationId, p.organisationId)),
      db.select().from(inventoryMovements),
      db.select().from(branches).where(eq(branches.organisationId, p.organisationId)),
      db.select().from(user),
    ]);
  const stockOf = (productId: string) =>
    movements.filter((m) => m.productId === productId).reduce((s, m) => s + m.delta, 0);
  const equipmentName = new Map(equipmentRows.map((e) => [e.id, e.name]));
  const userName = new Map(userRows.map((u) => [u.id, u.name]));
  const canTickets = hasPermission(p, "tickets.write");
  const canEquipment = hasPermission(p, "equipment.write");
  const canRetail = hasPermission(p, "retail.write");
  const canAdjust = hasPermission(p, "inventory.adjust");

  return (
    <>
      <PageHeader
        title="Equipment & Retail Operations"
        description="Track gym equipment faults and small retail stock. Stock is a ledger. It can never silently go negative, and adjustments need a reason."
      />
      {await flash(searchParams)}

      <Panel title={`Equipment (${equipmentRows.length})`}>
        {equipmentRows.length === 0 ? (
          <EmptyState text="No equipment registered yet." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Equipment</TableHead>
                <TableHead className="hidden md:table-cell">Category</TableHead>
                <TableHead className="hidden md:table-cell">Location</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {equipmentRows.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="font-medium">{e.name}</TableCell>
                  <TableCell className="hidden md:table-cell">{e.category ?? "—"}</TableCell>
                  <TableCell className="hidden md:table-cell">{e.locationLabel ?? "—"}</TableCell>
                  <TableCell><StatusBadge value={e.status} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {canEquipment ? (
          <form action={createEquipmentAction} className="mt-4 grid gap-3 border-t pt-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="eqName">New equipment *</Label>
              <Input id="eqName" name="name" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="eqCategory">Category</Label>
              <Input id="eqCategory" name="category" placeholder="Cardio / Weights" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="eqLocation">Location</Label>
              <Input id="eqLocation" name="locationLabel" placeholder="Cardio zone" />
            </div>
            <div className="flex items-end">
              <SubmitButton pendingText="Adding…">Add equipment</SubmitButton>
            </div>
          </form>
        ) : null}
      </Panel>

      <Panel title={`Maintenance tickets (${ticketRows.length})`}>
        {ticketRows.length === 0 ? (
          <EmptyState text="No maintenance tickets." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Equipment</TableHead>
                <TableHead>Issue</TableHead>
                <TableHead className="hidden md:table-cell">Priority</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Reported by</TableHead>
                {canTickets ? <TableHead>Update</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {ticketRows.map((t) => (
                <TableRow key={t.id}>
                  <TableCell>{equipmentName.get(t.equipmentId)}</TableCell>
                  <TableCell className="max-w-xs text-sm">{t.issue}</TableCell>
                  <TableCell className="hidden md:table-cell">{t.priority}</TableCell>
                  <TableCell><StatusBadge value={t.status} /></TableCell>
                  <TableCell className="hidden md:table-cell">{userName.get(t.reportedBy) ?? "—"}</TableCell>
                  {canTickets ? (
                    <TableCell>
                      <form action={updateTicketAction} className="flex flex-col items-stretch gap-1.5 sm:flex-row sm:items-center">
                        <input type="hidden" name="ticketId" value={t.id} />
                        <NativeSelect name="status" defaultValue={t.status} className="h-11 w-full rounded-md border bg-background px-2 text-sm sm:h-8 sm:w-auto sm:text-xs" aria-label="Ticket status">
                          <option value="open">Open</option>
                          <option value="in_progress">In progress</option>
                          <option value="resolved">Resolved</option>
                          <option value="cancelled">Cancelled</option>
                        </NativeSelect>
                        <Button type="submit" size="sm" variant="outline">Save</Button>
                      </form>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {canTickets ? (
          <form action={createTicketAction} className="mt-4 grid gap-3 border-t pt-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="equipmentId">Equipment *</Label>
              <NativeSelect id="equipmentId" name="equipmentId" required className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                {equipmentRows.map((e) => (
                  <option key={e.id} value={e.id}>{e.name}</option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="issue">Issue *</Label>
              <Input id="issue" name="issue" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="priority">Priority</Label>
              <NativeSelect id="priority" name="priority" className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
              </NativeSelect>
            </div>
            <div className="flex items-end">
              <SubmitButton pendingText="Opening…">Open ticket</SubmitButton>
            </div>
          </form>
        ) : null}
      </Panel>

      <Panel title={`Retail products & stock (${productRows.length})`}>
        {productRows.length === 0 ? (
          <EmptyState text="No retail products yet." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Product</TableHead>
                <TableHead className="hidden md:table-cell">SKU</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead className="text-right">Stock (ledger)</TableHead>
                <TableHead className="hidden md:table-cell">Branch</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {productRows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell className="hidden md:table-cell">{r.sku}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{formatNgn(r.priceMinor)}</TableCell>
                  <TableCell
                    className={`text-right tabular-nums ${
                      stockOf(r.id) === 0
                        ? "font-semibold text-danger"
                        : stockOf(r.id) <= 5
                          ? "font-semibold text-warning"
                          : ""
                    }`}
                  >
                    {stockOf(r.id) === 0 ? "0 · out" : stockOf(r.id)}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{branchRows.find((b) => b.id === r.branchId)?.name ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {canRetail ? (
          <form action={createRetailAction} className="mt-4 grid gap-3 border-t pt-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="sku">SKU *</Label>
              <Input id="sku" name="sku" required placeholder="WATER-500" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rname">Name *</Label>
              <Input id="rname" name="name" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="rprice">Price (₦) *</Label>
              <Input id="rprice" name="priceNaira" type="number" min="0" step="0.01" required />
            </div>
            <div className="flex items-end">
              <SubmitButton pendingText="Adding…">Add product</SubmitButton>
            </div>
          </form>
        ) : null}
        {canAdjust ? (
          <form action={adjustInventoryAction} className="mt-4 grid gap-3 border-t pt-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="productId">Product</Label>
              <NativeSelect id="productId" name="productId" required className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                {productRows.map((r) => (
                  <option key={r.id} value={r.id}>{r.name} (stock {stockOf(r.id)})</option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label htmlFor="delta">Adjustment (+restock / −damage)</Label>
              <Input id="delta" name="delta" type="number" required placeholder="e.g. 24 or -2" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="adjReason">Reason (required)</Label>
              <Input id="adjReason" name="reason" required />
            </div>
            <div className="flex items-end">
              <SubmitButton variant="outline" pendingText="Adjusting…">Adjust stock</SubmitButton>
            </div>
          </form>
        ) : null}
        <p className="mt-3 text-xs text-muted-foreground">
          To sell retail: use the Payments page (purpose Retail, choose product + quantity). Stock only decreases when that payment is verified.
        </p>
      </Panel>
    </>
  );
}
