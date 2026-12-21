import { desc, eq } from "drizzle-orm";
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
import { getPrincipal, hasPermission, staffHomePath } from "@/lib/principal";
import { redirect } from "next/navigation";
import { branches, leads, members } from "@/db/schema";
import { EmptyState, PageHeader, Panel, StatusBadge, flash } from "@/components/ui-helpers";
import { convertLeadAction, createLeadAction, updateLeadStatusAction } from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";
import { NativeSelect } from "@/components/native-select";

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const p = (await getPrincipal())!;
  if (!hasPermission(p, "leads.read")) redirect(staffHomePath(p));
  const [rows, branchRows, memberRows] = await Promise.all([
    db.select().from(leads).where(eq(leads.organisationId, p.organisationId)).orderBy(desc(leads.createdAt)),
    db.select().from(branches).where(eq(branches.organisationId, p.organisationId)),
    db.select().from(members).where(eq(members.organisationId, p.organisationId)),
  ]);
  const memberPhones = new Set(memberRows.map((m) => m.phone));
  const canWrite = hasPermission(p, "leads.create");
  const sp = await searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").trim().toLowerCase();
  const leadRows = q
    ? rows.filter((l) =>
        [l.fullName, l.phone, l.email ?? ""].join(" ").toLowerCase().includes(q),
      )
    : rows;

  return (
    <>
      <PageHeader
        title="Enquiries & Leads"
        description="Capture enquiries, follow up, then convert to a member. Duplicate phones trigger a warning. Leads are never merged automatically."
        action={
          <form action="/dashboard/leads" method="get" role="search" className="flex w-full gap-2 sm:w-auto">
            <Input
              name="q"
              type="search"
              defaultValue={q}
              placeholder="Search name, phone or email…"
              aria-label="Search leads"
              className="h-10 w-full sm:w-64"
            />
            <Button type="submit" variant="outline" className="shrink-0">
              Search
            </Button>
          </form>
        }
      />
      {await flash(searchParams)}

      {canWrite ? (
        <Panel title="Capture a new enquiry">
          <form action={createLeadAction} className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="fullName">Full name *</Label>
              <Input id="fullName" name="fullName" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="phone">Phone *</Label>
              <Input id="phone" name="phone" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="email">Email (optional)</Label>
              <Input id="email" name="email" type="email" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="source">Source</Label>
              <NativeSelect id="source" name="source" className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="walk_in">Walk-in</option>
                <option value="referral">Referral</option>
                <option value="social">Social media</option>
                <option value="website">Website</option>
                <option value="other">Other</option>
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label htmlFor="interestedIn">Interested in</Label>
              <Input id="interestedIn" name="interestedIn" placeholder="e.g. Monthly Flex, PT, Yoga" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="branchId">Branch</Label>
              <NativeSelect id="branchId" name="branchId" className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                {branchRows.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label htmlFor="nextFollowUpAt">Next follow-up</Label>
              <Input id="nextFollowUpAt" name="nextFollowUpAt" type="datetime-local" />
            </div>
            <div className="flex items-end">
              <SubmitButton pendingText="Capturing…">Capture lead</SubmitButton>
            </div>
          </form>
        </Panel>
      ) : null}

      <Panel title={`Leads (${leadRows.length})`}>
        {leadRows.length === 0 ? (
          <EmptyState text={q ? `No leads match “${sp.q}”. Try a different search.` : "No leads yet. Capture your first enquiry above."} />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead className="hidden md:table-cell">Phone</TableHead>
                  <TableHead className="hidden md:table-cell">Source / Interest</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {leadRows.map((lead) => (
                  <TableRow key={lead.id}>
                    <TableCell>
                      <div className="font-medium">{lead.fullName}</div>
                      <div className="text-xs text-muted-foreground md:hidden">{lead.phone}</div>
                      {memberPhones.has(lead.phone) ? (
                        <div className="text-xs text-amber-700">Phone matches an existing member</div>
                      ) : null}
                      {lead.nextFollowUpAt ? (
                        <div
                          className={
                            new Date(lead.nextFollowUpAt) < new Date()
                              ? "text-xs font-medium text-danger"
                              : "text-xs text-muted-foreground"
                          }
                        >
                          {new Date(lead.nextFollowUpAt) < new Date() ? "Follow-up overdue: " : "Follow-up: "}
                          {new Date(lead.nextFollowUpAt).toLocaleString()}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">{lead.phone}</TableCell>
                    <TableCell className="hidden md:table-cell">
                      {lead.source}
                      <div className="text-xs text-muted-foreground">{lead.interestedIn ?? "—"}</div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge value={lead.status} />
                      {lead.lostReason ? (
                        <div className="mt-1 text-xs text-muted-foreground">{lead.lostReason}</div>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      {canWrite && lead.status !== "converted" ? (
                        <div className="space-y-2">
                          <form action={updateLeadStatusAction} className="flex flex-col items-stretch gap-1.5 sm:flex-row sm:flex-wrap sm:items-center">
                            <input type="hidden" name="leadId" value={lead.id} />
                            <NativeSelect name="status" defaultValue={lead.status} className="h-8 rounded-md border bg-background px-1 text-xs" aria-label="Lead status">
                              <option value="new">New</option>
                              <option value="contacted">Contacted</option>
                              <option value="trial_booked">Trial booked</option>
                              <option value="qualified">Qualified</option>
                              <option value="lost">Lost</option>
                            </NativeSelect>
                            <Input name="lostReason" placeholder="Lost reason (if Lost)" aria-label="Lost reason" className="h-11 w-full text-sm sm:h-8 sm:w-36 sm:text-xs" />
                            <Button type="submit" size="sm" variant="outline">Update</Button>
                          </form>
                          {lead.status !== "lost" ? (
                            <form action={convertLeadAction}>
                              <input type="hidden" name="leadId" value={lead.id} />
                              <Button type="submit" size="sm">Convert to member</Button>
                            </form>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          {lead.status === "converted" ? "Converted" : "Read only"}
                        </span>
                      )}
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
