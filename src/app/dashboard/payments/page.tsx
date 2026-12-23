import { and, count, desc, eq } from "drizzle-orm";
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
import { getPrincipal, hasPermission, isOwner, staffHomePath } from "@/lib/principal";
import { redirect } from "next/navigation";
import {
  members,
  membershipPlans,
  paymentRecords,
  ptPackages,
  receipts,
  retailProducts,
  user,
} from "@/db/schema";
import { EmptyState, PageHeader, Panel, StatusBadge, flash } from "@/components/ui-helpers";
import {
  recordPaymentAction,
  rejectPaymentAction,
  verifyPaymentAction,
} from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";
import { NativeSelect } from "@/components/native-select";

const METHOD_LABELS: Record<string, string> = {
  cash: "Cash",
  pos_card: "Card / POS",
  bank_transfer: "Bank Transfer",
  ussd: "USSD",
  mobile_money: "Mobile Money / Fintech",
  other: "Other",
};

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const p = (await getPrincipal())!;
  if (!hasPermission(p, "payments.read")) redirect(staffHomePath(p));
  const sp = await searchParams;
  const PAGE_SIZE = 50;
  const parsePage = (v: string | string[] | undefined) => {
    const n = Number(Array.isArray(v) ? v[0] : v);
    return Number.isInteger(n) && n >= 1 ? n : 1;
  };
  const paymentsPage = parsePage(sp.paymentsPage);
  const receiptsPage = parsePage(sp.receiptsPage);
  const orgWhere = eq(paymentRecords.organisationId, p.organisationId);
  const [
    pending,
    payments,
    paymentsTotalRows,
    receiptRows,
    receiptsTotalRows,
    memberRows,
    planRows,
    ptRows,
    retailRows,
    userRows,
  ] = await Promise.all([
    db
      .select()
      .from(paymentRecords)
      .where(and(orgWhere, eq(paymentRecords.status, "pending_verification")))
      .orderBy(desc(paymentRecords.recordedAt)),
    db
      .select()
      .from(paymentRecords)
      .where(orgWhere)
      .orderBy(desc(paymentRecords.recordedAt))
      .limit(PAGE_SIZE)
      .offset((paymentsPage - 1) * PAGE_SIZE),
    db.select({ value: count() }).from(paymentRecords).where(orgWhere),
    db
      .select({ receipt: receipts, amountMinor: paymentRecords.amountMinor, memberId: paymentRecords.memberId })
      .from(receipts)
      .innerJoin(paymentRecords, eq(receipts.paymentId, paymentRecords.id))
      .where(eq(receipts.organisationId, p.organisationId))
      .orderBy(desc(receipts.issuedAt))
      .limit(PAGE_SIZE)
      .offset((receiptsPage - 1) * PAGE_SIZE),
    db.select({ value: count() }).from(receipts).where(eq(receipts.organisationId, p.organisationId)),
    db.select().from(members).where(eq(members.organisationId, p.organisationId)),
    db.select().from(membershipPlans).where(eq(membershipPlans.organisationId, p.organisationId)),
    db.select().from(ptPackages).where(eq(ptPackages.organisationId, p.organisationId)),
    db.select().from(retailProducts).where(eq(retailProducts.organisationId, p.organisationId)),
    db.select().from(user),
  ]);
  const paymentsTotal = paymentsTotalRows[0]?.value ?? 0;
  const receiptsTotal = receiptsTotalRows[0]?.value ?? 0;
  const paymentsPages = Math.max(1, Math.ceil(paymentsTotal / PAGE_SIZE));
  const receiptsPages = Math.max(1, Math.ceil(receiptsTotal / PAGE_SIZE));
  const memberName = new Map(memberRows.map((m) => [m.id, `${m.fullName} (${m.memberCode})`]));
  const userName = new Map(userRows.map((u) => [u.id, u.name]));
  const canRecord = hasPermission(p, "payments.record");
  const canVerify = hasPermission(p, "payments.verify");
  const pendingPt = ptRows.filter((x) => x.status === "pending_payment");
  const pagerLink = (param: "paymentsPage" | "receiptsPage", page: number) => {
    const params = new URLSearchParams();
    const pp = param === "paymentsPage" ? page : paymentsPage;
    const rp = param === "receiptsPage" ? page : receiptsPage;
    if (pp > 1) params.set("paymentsPage", String(pp));
    if (rp > 1) params.set("receiptsPage", String(rp));
    const qs = params.toString();
    return qs ? `?${qs}` : "/dashboard/payments";
  };
  const pager = (param: "paymentsPage" | "receiptsPage", page: number, pages: number, total: number) => (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
      <span>
        Showing {total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
      </span>
      <div className="flex items-center gap-2">
        <Button asChild size="sm" variant="outline" disabled={page <= 1}>
          <a href={pagerLink(param, page - 1)} aria-disabled={page <= 1}>Previous</a>
        </Button>
        <span>Page {page} of {pages}</span>
        <Button asChild size="sm" variant="outline" disabled={page >= pages}>
          <a href={pagerLink(param, page + 1)} aria-disabled={page >= pages}>Next</a>
        </Button>
      </div>
    </div>
  );

  return (
    <>
      <PageHeader
        title="Payments & Receipts (₦ NGN)"
        description="Recorded payments stay pending until a different authorised user verifies them. Only verified payments count as revenue, activate memberships/credits, or produce receipts."
        action={
          pending.length > 0 ? (
            <Button asChild variant="outline" className="bg-white">
              <a href="#pending">
                {pending.length} pending — Review
              </a>
            </Button>
          ) : undefined
        }
      />
      {await flash(searchParams)}

      {canRecord ? (
        <Panel title="Record a payment (pending verification)">
          <form action={recordPaymentAction} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="memberId">Member *</Label>
              <NativeSelect id="memberId" name="memberId" required className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                {memberRows.map((m) => (
                  <option key={m.id} value={m.id}>{m.fullName} ({m.memberCode})</option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label htmlFor="purpose">Purpose</Label>
              <NativeSelect id="purpose" name="purpose" className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="membership">Membership / renewal</option>
                <option value="pt_package">Personal training package</option>
                <option value="retail">Retail sale</option>
                <option value="other">Other</option>
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label htmlFor="planId">Plan (for membership payments)</Label>
              <NativeSelect id="planId" name="planId" className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="">None</option>
                {planRows.map((pl) => (
                  <option key={pl.id} value={pl.id}>{pl.name} — {formatNgn(pl.priceMinor)}</option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ptPackageId">PT package awaiting payment</Label>
              <NativeSelect id="ptPackageId" name="ptPackageId" className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="">None</option>
                {pendingPt.map((pkg) => (
                  <option key={pkg.id} value={pkg.id}>
                    {memberName.get(pkg.memberId) ?? "Member"} — {pkg.name} ({pkg.totalCredits} credits, {formatNgn(pkg.priceMinor)})
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label htmlFor="retailProductId">Retail product + qty (for retail sales)</Label>
              <NativeSelect id="retailProductId" name="retailProductId" className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="">None</option>
                {retailRows.map((r) => (
                  <option key={r.id} value={r.id}>{r.name} — {formatNgn(r.priceMinor)}</option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label htmlFor="retailQty">Retail quantity</Label>
              <Input id="retailQty" name="retailQty" type="number" min="0" defaultValue={0} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="method">Method</Label>
              <NativeSelect id="method" name="method" className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                {Object.entries(METHOD_LABELS).map(([v, label]) => (
                  <option key={v} value={v}>{label}</option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label htmlFor="amountNaira">Amount (₦) *</Label>
              <Input id="amountNaira" name="amountNaira" type="number" min="0" step="0.01" required placeholder="35000" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="externalReference">Bank / POS / transfer reference</Label>
              <Input id="externalReference" name="externalReference" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="proofNote">Proof note</Label>
              <Input id="proofNote" name="proofNote" placeholder="e.g. alert seen, POS slip no." />
            </div>
            <div className="flex items-end">
              <SubmitButton pendingText="Recording…">Record as pending</SubmitButton>
            </div>
          </form>
        </Panel>
      ) : null}

      <span id="pending" className="block scroll-mt-24" aria-hidden="true" />
      <Panel title={`Pending verification (${pending.length})`}>
        {pending.length === 0 ? (
          <EmptyState text="Nothing pending. Record a payment above, then verify it here as Finance (the recorder cannot verify their own payment)." />
        ) : (
          <div className="space-y-3">
            {pending.map((pay) => (
              <div key={pay.id} className="rounded-md border p-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium">{memberName.get(pay.memberId)}</span>
                  <StatusBadge value={pay.status} />
                  <span>{formatNgn(pay.amountMinor)} · {METHOD_LABELS[pay.method] ?? pay.method}</span>
                  <span className="text-muted-foreground">
                    {pay.purpose} · recorded by {userName.get(pay.recordedBy) ?? "—"} · {new Date(pay.recordedAt).toLocaleString()}
                  </span>
                </div>
                {pay.externalReference ? (
                  <p className="mt-1 text-xs text-muted-foreground">Reference: {pay.externalReference}</p>
                ) : null}
                {canVerify ? (
                  pay.recordedBy === p.userId && !isOwner(p) ? (
                    <p className="mt-2 text-xs text-amber-700">
                      You recorded this payment, so you cannot verify it (segregation of duties). Ask Finance/a manager — or the owner can override below with a reason.
                    </p>
                  ) : (
                    <div className="mt-3 flex flex-wrap gap-3">
                      <form action={verifyPaymentAction} className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-end">
                        <input type="hidden" name="paymentId" value={pay.id} />
                        {pay.recordedBy === p.userId && isOwner(p) ? (
                          <>
                            <label className="flex items-center gap-1 text-xs">
                              <input type="checkbox" name="overrideSelfVerify" /> Owner override (I recorded this)
                            </label>
                            <Input name="overrideReason" placeholder="Override reason (required)" aria-label="Owner override reason" className="h-11 w-full text-sm sm:h-8 sm:w-52 sm:text-xs" />
                          </>
                        ) : null}
                        <SubmitButton size="sm" pendingText="Verifying…">Verify &amp; issue receipt</SubmitButton>
                      </form>
                      <form action={rejectPaymentAction} className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-end">
                        <input type="hidden" name="paymentId" value={pay.id} />
                        <Input name="reason" placeholder="Rejection reason (required)" aria-label="Rejection reason" required className="h-11 w-full text-sm sm:h-8 sm:w-52 sm:text-xs" />
                        <Button type="submit" size="sm" variant="outline">Reject</Button>
                      </form>
                    </div>
                  )
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">Your role cannot verify payments.</p>
                )}
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Panel title={`All payments (${paymentsTotal})`}>
        {payments.length === 0 ? (
          <EmptyState text="No payments recorded yet." />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="hidden lg:table-cell">Purpose</TableHead>
                  <TableHead className="hidden md:table-cell">Method</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden md:table-cell">Recorded / Verified by</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((pay) => (
                  <TableRow key={pay.id}>
                    <TableCell>{memberName.get(pay.memberId)}</TableCell>
                    <TableCell className="text-right font-medium">{formatNgn(pay.amountMinor)}</TableCell>
                    <TableCell className="hidden capitalize lg:table-cell">{pay.purpose.replaceAll("_", " ")}</TableCell>
                    <TableCell className="hidden md:table-cell">{METHOD_LABELS[pay.method] ?? pay.method}</TableCell>
                    <TableCell><StatusBadge value={pay.status} /></TableCell>
                    <TableCell className="hidden text-xs md:table-cell">
                      {userName.get(pay.recordedBy) ?? "—"}
                      {pay.verifiedBy ? ` → verified by ${userName.get(pay.verifiedBy)}` : ""}
                      {pay.rejectedReason ? <div className="text-red-700">{pay.rejectedReason}</div> : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {pager("paymentsPage", paymentsPage, paymentsPages, paymentsTotal)}
      </Panel>

      <Panel title={`Receipts (${receiptsTotal})`}>
        {receiptRows.length === 0 ? (
          <EmptyState text="No receipts yet — verify a payment to issue one." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Receipt No.</TableHead>
                <TableHead>Member</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="hidden md:table-cell">Issued by</TableHead>
                <TableHead className="hidden md:table-cell">Issued at</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {receiptRows.map((r) => (
                <TableRow key={r.receipt.id}>
                  <TableCell>{r.receipt.receiptNumber}</TableCell>
                  <TableCell>{memberName.get(r.memberId) ?? "—"}</TableCell>
                  <TableCell className="text-right font-medium">{formatNgn(r.amountMinor)}</TableCell>
                  <TableCell className="hidden md:table-cell">{userName.get(r.receipt.issuedBy) ?? "—"}</TableCell>
                  <TableCell className="hidden md:table-cell">{new Date(r.receipt.issuedAt).toLocaleString()}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {pager("receiptsPage", receiptsPage, receiptsPages, receiptsTotal)}
      </Panel>
    </>
  );
}
