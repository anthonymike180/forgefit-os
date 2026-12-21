import { desc, eq, inArray } from "drizzle-orm";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { db } from "@/lib/db";
import { todayInTz } from "@/lib/core";
import { getPrincipal, hasPermission, isOwner, staffHomePath } from "@/lib/principal";
import { redirect } from "next/navigation";
import {
  assessments,
  members,
  trainerAssignments,
  trainerProfiles,
} from "@/db/schema";
import { EmptyState, PageHeader, Panel, flash } from "@/components/ui-helpers";
import { createAssessmentAction } from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";
import { NativeSelect } from "@/components/native-select";

export default async function AssessmentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const p = (await getPrincipal())!;
  if (!hasPermission(p, "assessments.read")) redirect(staffHomePath(p));
  const isTrainerOnly =
    p.roleCodes.includes("trainer") &&
    !p.roleCodes.includes("branch_manager") &&
    !isOwner(p);

  let allowedMemberIds: string[] | null = null;
  if (isTrainerOnly) {
    const [trainer] = await db
      .select()
      .from(trainerProfiles)
      .where(eq(trainerProfiles.userId, p.userId))
      .limit(1);
    if (trainer) {
      const rows = await db
        .select({ memberId: trainerAssignments.memberId })
        .from(trainerAssignments)
        .where(eq(trainerAssignments.trainerId, trainer.id));
      allowedMemberIds = rows.map((r) => r.memberId);
    } else {
      allowedMemberIds = [];
    }
  }

  const memberRows = allowedMemberIds
    ? allowedMemberIds.length > 0
      ? await db.select().from(members).where(inArray(members.id, allowedMemberIds))
      : []
    : await db.select().from(members).where(eq(members.organisationId, p.organisationId));

  const assessmentRows = allowedMemberIds
    ? allowedMemberIds.length > 0
      ? await db.select().from(assessments).where(inArray(assessments.memberId, allowedMemberIds)).orderBy(desc(assessments.assessedOn))
      : []
    : await db.select().from(assessments).where(eq(assessments.organisationId, p.organisationId)).orderBy(desc(assessments.assessedOn));

  const memberName = new Map(memberRows.map((m) => [m.id, m.fullName]));
  const canWrite = hasPermission(p, "assessments.write");

  return (
    <>
      <PageHeader
        title="Fitness Assessments"
        description={
          isTrainerOnly
            ? "You see assessments only for members assigned to you."
            : "Assessment history per member. Trainers are restricted to their assigned clients on the server."
        }
      />
      {await flash(searchParams)}

      {canWrite ? (
        <Panel title="Record an assessment">
          <form action={createAssessmentAction} className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="memberId">Member *</Label>
              <NativeSelect id="memberId" name="memberId" required className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                {memberRows.map((m) => (
                  <option key={m.id} value={m.id}>{m.fullName} ({m.memberCode})</option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1">
              <Label htmlFor="assessedOn">Date</Label>
              <Input id="assessedOn" name="assessedOn" type="date" defaultValue={todayInTz()} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="weightKg">Weight (kg)</Label>
              <Input id="weightKg" name="weightKg" type="number" step="0.1" min="0" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="bodyFatPct">Body fat (%)</Label>
              <Input id="bodyFatPct" name="bodyFatPct" type="number" step="0.1" min="0" max="100" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="muscleMassKg">Muscle mass (kg)</Label>
              <Input id="muscleMassKg" name="muscleMassKg" type="number" step="0.1" min="0" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="notes">Notes</Label>
              <Textarea id="notes" name="notes" rows={2} />
            </div>
            <div className="flex items-end sm:col-span-2">
              <SubmitButton pendingText="Saving…">Save assessment</SubmitButton>
            </div>
          </form>
        </Panel>
      ) : null}

      <Panel title={`Assessments (${assessmentRows.length})`}>
        {assessmentRows.length === 0 ? (
          <EmptyState text={isTrainerOnly ? "No assessments for your assigned clients yet." : "No assessments recorded yet."} />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead className="text-right">Weight</TableHead>
                  <TableHead className="text-right">Body fat</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Muscle</TableHead>
                  <TableHead className="hidden md:table-cell">Notes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {assessmentRows.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>{memberName.get(a.memberId) ?? a.memberId.slice(0, 8)}</TableCell>
                    <TableCell>{a.assessedOn}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.weightKg ?? "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.bodyFatPct ?? "—"}</TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">{a.muscleMassKg ?? "—"}</TableCell>
                    <TableCell className="hidden max-w-xs text-xs whitespace-normal md:table-cell">{a.notes ?? "—"}</TableCell>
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
