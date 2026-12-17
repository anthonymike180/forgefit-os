import { asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { formatNgn } from "@/lib/core";
import { getPrincipal, hasPermission, writeAudit } from "@/lib/principal";
import { members, paymentRecords } from "@/db/schema";

export async function GET() {
  const principal = await getPrincipal();
  if (!principal) return new Response("Unauthorized", { status: 401 });
  if (!hasPermission(principal, "reports.export")) {
    return new Response("Forbidden: reports.export required", { status: 403 });
  }

  const rows = await db
    .select({
      id: paymentRecords.id,
      memberId: paymentRecords.memberId,
      purpose: paymentRecords.purpose,
      method: paymentRecords.method,
      amountMinor: paymentRecords.amountMinor,
      currencyCode: paymentRecords.currencyCode,
      verifiedAt: paymentRecords.verifiedAt,
    })
    .from(paymentRecords)
    .where(eq(paymentRecords.organisationId, principal.organisationId))
    .orderBy(asc(paymentRecords.verifiedAt));

  const memberRows = await db
    .select({ id: members.id, fullName: members.fullName, memberCode: members.memberCode })
    .from(members)
    .where(eq(members.organisationId, principal.organisationId));
  const memberName = new Map(memberRows.map((m) => [m.id, `${m.fullName} (${m.memberCode})`]));

  const verified = rows.filter((r) => r.verifiedAt);
  const lines = [
    "payment_id,member,purpose,method,amount_ngn,amount_minor,currency,verified_at",
    ...verified.map((r) =>
      [
        r.id,
        `"${(memberName.get(r.memberId) ?? "").replaceAll('"', "'")}"`,
        r.purpose,
        r.method,
        (r.amountMinor / 100).toFixed(2),
        r.amountMinor,
        r.currencyCode,
        r.verifiedAt ?? "",
      ].join(","),
    ),
  ];

  await writeAudit(db, principal, {
    action: "report.exported",
    entityType: "report",
    entityId: "verified_payments_csv",
    after: { rows: verified.length, totalNgn: formatNgn(verified.reduce((s, r) => s + r.amountMinor, 0)) },
  }).catch(() => undefined);

  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="forgefit-verified-payments-ngn.csv"',
    },
  });
}
