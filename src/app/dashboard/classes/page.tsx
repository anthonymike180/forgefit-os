import { asc, eq } from "drizzle-orm";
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
import { todayInTz } from "@/lib/core";
import { getPrincipal, hasPermission, staffHomePath } from "@/lib/principal";
import { redirect } from "next/navigation";
import {
  branches,
  classBookings,
  classSessions,
  classTypes,
  members,
  trainerProfiles,
} from "@/db/schema";
import { EmptyState, PageHeader, Panel, StatusBadge, flash } from "@/components/ui-helpers";
import {
  bookClassAction,
  cancelBookingAction,
  createClassTypeAction,
  createSessionAction,
} from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { NativeSelect } from "@/components/native-select";

export default async function ClassesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const p = (await getPrincipal())!;
  if (!hasPermission(p, "classes.read")) redirect(staffHomePath(p));
  const today = todayInTz();
  const [types, sessions, bookings, memberRows, trainerRows, branchRows] =
    await Promise.all([
      db.select().from(classTypes).where(eq(classTypes.organisationId, p.organisationId)),
      db.select().from(classSessions).where(eq(classSessions.organisationId, p.organisationId)).orderBy(asc(classSessions.sessionDate), asc(classSessions.startsAt)),
      db.select().from(classBookings).where(eq(classBookings.organisationId, p.organisationId)).orderBy(asc(classBookings.createdAt)),
      db.select().from(members).where(eq(members.organisationId, p.organisationId)),
      db.select().from(trainerProfiles).where(eq(trainerProfiles.organisationId, p.organisationId)),
      db.select().from(branches).where(eq(branches.organisationId, p.organisationId)),
    ]);
  const typeName = new Map(types.map((t) => [t.id, t.name]));
  const trainerName = new Map(trainerRows.map((t) => [t.id, t.displayName]));
  const memberName = new Map(memberRows.map((m) => [m.id, `${m.fullName} (${m.memberCode})`]));
  const canWrite = hasPermission(p, "classes.write");
  const canBook = hasPermission(p, "bookings.create");
  const upcoming = sessions.filter((s) => s.sessionDate >= today);

  return (
    <>
      <PageHeader
        title="Group Classes & Bookings"
        description="Capacity is enforced. When a class fills, members join a first-come waiting list. Cancelling a confirmed seat promotes the earliest eligible person."
      />
      {await flash(searchParams)}

      {canWrite ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="New class type">
            <form action={createClassTypeAction} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="typeName">Name *</Label>
                <Input id="typeName" name="name" required />
              </div>
              <div className="space-y-1">
                <Label htmlFor="durationMinutes">Duration (minutes)</Label>
                <Input id="durationMinutes" name="durationMinutes" type="number" min="5" defaultValue={60} />
              </div>
              <SubmitButton pendingText="Creating…">Create class type</SubmitButton>
            </form>
          </Panel>
          <Panel title="Schedule a session">
            <form action={createSessionAction} className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="classTypeId">Class *</Label>
                <NativeSelect id="classTypeId" name="classTypeId" required className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                  {types.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1">
                <Label htmlFor="trainerId">Trainer</Label>
                <NativeSelect id="trainerId" name="trainerId" className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                  <option value="">None</option>
                  {trainerRows.map((t) => (
                    <option key={t.id} value={t.id}>{t.displayName}</option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1">
                <Label htmlFor="sessionDate">Date *</Label>
                <Input id="sessionDate" name="sessionDate" type="date" required defaultValue={today} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="startTime">Start time</Label>
                <Input id="startTime" name="startTime" type="time" defaultValue="09:00" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="durationMinutes2">Duration (minutes)</Label>
                <Input id="durationMinutes2" name="durationMinutes" type="number" min="5" defaultValue={60} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="capacity">Capacity *</Label>
                <Input id="capacity" name="capacity" type="number" min="1" defaultValue={20} required />
              </div>
              <div className="space-y-1">
                <Label htmlFor="roomLabel">Room / location</Label>
                <Input id="roomLabel" name="roomLabel" placeholder="Main Hall" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="branchId">Branch</Label>
                <NativeSelect id="branchId" name="branchId" className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                  {branchRows.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </NativeSelect>
              </div>
              <div className="flex items-end sm:col-span-2">
                <SubmitButton pendingText="Scheduling…">Schedule session</SubmitButton>
              </div>
            </form>
          </Panel>
        </div>
      ) : null}

      <Panel title={`Upcoming sessions (${upcoming.length})`}>
        {upcoming.length === 0 ? (
          <EmptyState text="No upcoming sessions. Schedule one above." />
        ) : (
          <div className="space-y-4">
            {upcoming.map((s) => {
              const sessionBookings = bookings.filter((b) => b.sessionId === s.id);
              const confirmed = sessionBookings.filter((b) => b.status === "confirmed");
              const waitlisted = sessionBookings.filter((b) => b.status === "waitlisted");
              return (
                <div key={s.id} className="rounded-md border p-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">{typeName.get(s.classTypeId)}</span>
                    <span>{s.sessionDate} {new Date(s.startsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                    <span className="text-muted-foreground">
                      {trainerName.get(s.trainerId ?? "") ?? "No trainer"} · {s.roomLabel ?? "—"}
                    </span>
                    <span className="tabular-nums">Confirmed {confirmed.length}/{s.capacity}</span>
                    {waitlisted.length > 0 ? (
                      <span className="font-medium text-warning">Waitlist: {waitlisted.length}</span>
                    ) : null}
                    <StatusBadge value={s.status} />
                  </div>
                  <div
                    className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-secondary"
                    role="img"
                    aria-label={`Capacity ${confirmed.length} of ${s.capacity} booked`}
                  >
                    <div
                      className={
                        confirmed.length >= s.capacity
                          ? "h-full rounded-full bg-warning"
                          : "h-full rounded-full bg-primary"
                      }
                      style={{
                        width: `${s.capacity > 0 ? Math.min(100, Math.round((confirmed.length / s.capacity) * 100)) : 0}%`,
                      }}
                    />
                  </div>
                  <div className="mt-2 text-xs text-muted-foreground">
                    {confirmed.length > 0
                      ? `Confirmed: ${confirmed.map((b) => memberName.get(b.memberId)).join(", ")}`
                      : "No confirmed bookings yet."}
                    {waitlisted.length > 0
                      ? ` · Waiting (in order): ${waitlisted.map((b) => memberName.get(b.memberId)).join(", ")}`
                      : ""}
                  </div>
                  {canBook ? (
                    <form action={bookClassAction} className="mt-3 flex flex-wrap items-end gap-2">
                      <input type="hidden" name="sessionId" value={s.id} />
                      <div className="space-y-1">
                        <Label htmlFor={`member-${s.id}`}>Book member</Label>
                        <NativeSelect id={`member-${s.id}`} name="memberId" required className="h-11 w-full rounded-md border bg-background px-2 text-sm sm:h-9 sm:w-72">
                          {memberRows.map((m) => (
                            <option key={m.id} value={m.id}>{m.fullName} ({m.memberCode})</option>
                          ))}
                        </NativeSelect>
                      </div>
                      <Button type="submit" size="sm">Book / join waitlist</Button>
                    </form>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </Panel>

      <Panel title="Bookings (live + recent)">
        {bookings.length === 0 ? (
          <EmptyState text="No bookings yet." />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Session</TableHead>
                  <TableHead>Member</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden md:table-cell">Booked</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...bookings]
                  .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                  .slice(0, 30)
                  .map((b) => {
                    const s = sessions.find((x) => x.id === b.sessionId);
                    return (
                      <TableRow key={b.id}>
                        <TableCell>
                          {s ? `${typeName.get(s.classTypeId)} · ${s.sessionDate}` : "—"}
                        </TableCell>
                        <TableCell>{memberName.get(b.memberId)}</TableCell>
                        <TableCell><StatusBadge value={b.status} /></TableCell>
                        <TableCell className="hidden md:table-cell">{new Date(b.createdAt).toLocaleString()}</TableCell>
                        <TableCell>
                          {["confirmed", "waitlisted"].includes(b.status) && hasPermission(p, "bookings.cancel") ? (
                            <ConfirmDialog
                              trigger={<Button type="button" size="sm" variant="outline">Cancel</Button>}
                              title="Cancel this booking?"
                              description="The place will be released. If someone is waiting, the first eligible person will be promoted automatically."
                            >
                              <form action={cancelBookingAction} className="flex justify-end gap-2">
                                <input type="hidden" name="bookingId" value={b.id} />
                                <SubmitButton variant="destructive" size="sm" pendingText="Cancelling…">Yes, cancel booking</SubmitButton>
                              </form>
                            </ConfirmDialog>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
              </TableBody>
            </Table>
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          Demo tip: the seeded Strength Circuit tomorrow is full (2/2) with Ibrahim confirmed and Segun waitlisted. Cancel a confirmed booking above and watch Segun promote automatically.
        </p>
      </Panel>
    </>
  );
}
