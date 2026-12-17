import Link from "next/link";
import { redirect } from "next/navigation";
import { Dumbbell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getPrincipal } from "@/lib/principal";

export default async function HomePage() {
  const principal = await getPrincipal();
  if (principal) {
    const memberOnly =
      principal.memberId &&
      principal.roleCodes.length === 1 &&
      principal.roleCodes[0] === "member";
    redirect(memberOnly ? "/portal" : "/dashboard");
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col items-center justify-center px-4 py-12">
      <span className="mb-4 grid size-12 place-items-center rounded-2xl bg-primary text-primary-foreground">
        <Dumbbell className="size-6" aria-hidden="true" />
      </span>
      <p className="text-sm font-medium text-muted-foreground">
        ASYNEX DIGITAL · Local demo · Prices in Nigerian Naira (₦)
      </p>
      <h1 className="mt-3 text-center text-4xl font-semibold tracking-tight">
        ForgeFit OS
      </h1>
      <p className="mt-4 max-w-xl text-center text-muted-foreground">
        Gym operations in one place: enquiries, members, memberships,
        verified NGN payments and receipts, QR check-in, classes with
        waiting lists, personal training credits, assessments, retention
        alerts, equipment, retail, and reports.
      </p>
      <div className="mt-8 flex gap-3">
        <Button asChild size="lg">
          <Link href="/sign-in">Sign in to the demo</Link>
        </Button>
      </div>
      <Card className="mt-10 w-full">
        <CardHeader>
          <CardTitle>Seeded demo accounts (local only)</CardTitle>
        </CardHeader>
        <CardContent className="text-sm leading-6">
          <p>
            Password for all seeded users:{" "}
            <code className="rounded bg-muted px-1">ForgeFit123!</code>
          </p>
          <ul className="mt-2 list-inside list-disc text-muted-foreground">
            <li>owner@forgefit.demo — Organisation Owner</li>
            <li>manager@forgefit.demo — Branch Manager</li>
            <li>frontdesk@forgefit.demo — Front Desk</li>
            <li>trainer@forgefit.demo — Trainer (Coach Tunde)</li>
            <li>finance@forgefit.demo — Finance Officer</li>
            <li>member@forgefit.demo — Member (Adaeze Okafor)</li>
          </ul>
          <p className="mt-3 text-muted-foreground">
            Run <code>npm run db:migrate</code> then{" "}
            <code>npm run db:seed</code> once before first sign-in.
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
