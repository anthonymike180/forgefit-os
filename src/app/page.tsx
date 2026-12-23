import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Dumbbell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getPrincipal, staffHomePath } from "@/lib/principal";

const DEMO_ACCOUNTS = [
  { email: "owner@forgefit.demo", role: "Oreoluwa Adeyemi · Founder / Owner" },
  { email: "manager@forgefit.demo", role: "Chiamaka Obi · Branch Manager, Lekki" },
  { email: "manager2@forgefit.demo", role: "Emeka Nwachukwu · Branch Manager, Yaba" },
  { email: "frontdesk@forgefit.demo", role: "Blessing Egwu · Front Desk Lead" },
  { email: "frontdesk2@forgefit.demo", role: "Yusuf Abdullahi · Front Desk, Yaba" },
  { email: "trainer@forgefit.demo", role: "Tunde Bello · Head Trainer (Coach Tunde)" },
  { email: "trainer2@forgefit.demo", role: "Fatima Lawal · Trainer, Yoga & Mobility (Coach Fatima)" },
  { email: "trainer3@forgefit.demo", role: "Chinedu Okonkwo · Trainer, Boxing & HIIT (Coach Chinedu)" },
  { email: "finance@forgefit.demo", role: "Funke Adeleke · Finance Officer" },
  { email: "member@forgefit.demo", role: "Adaeze Okafor · Member (FG-1001)" },
];

export default async function HomePage() {
  const principal = await getPrincipal();
  if (principal) {
    const memberOnly =
      principal.memberId &&
      principal.roleCodes.length === 1 &&
      principal.roleCodes[0] === "member";
    redirect(memberOnly ? "/portal" : staffHomePath(principal));
  }

  return (
    <div className="page-in flex min-h-screen flex-col">
      {/* Header */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5">
        <span className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
            <Dumbbell className="size-5" aria-hidden="true" />
          </span>
          <span className="font-bold tracking-tight">ForgeFit OS</span>
        </span>
        <span className="text-caption font-medium tracking-wide text-muted-foreground uppercase">
          ASYNEX DIGITAL
        </span>
      </header>

      {/* Introduction */}
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center px-5 pt-8 pb-4 text-center sm:pt-12">
        <span className="grid size-14 place-items-center rounded-2xl bg-primary text-primary-foreground">
          <Dumbbell className="size-7" aria-hidden="true" />
        </span>
        <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-balance sm:text-5xl lg:text-6xl">
          ForgeFit OS
        </h1>
        <p className="mt-4 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
          Gym operations in one place: enquiries, members, memberships,
          verified NGN payments and receipts, QR check-in, classes with
          waiting lists, personal training credits, assessments, retention
          alerts, equipment, retail, and reports.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button asChild size="lg" className="min-h-11 px-6">
            <Link href="/sign-in">
              Sign in to the demo <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="min-h-11 bg-white/70 px-6">
            <a href="#demo-accounts">View demo accounts</a>
          </Button>
        </div>

        <Card id="demo-accounts" className="mt-12 w-full max-w-2xl scroll-mt-6 text-left">
          <CardHeader className="flex-row items-center justify-between gap-3">
            <CardTitle className="text-card-title font-semibold">
              Seeded demo accounts
            </CardTitle>
            <Badge variant="neutral">Local demo</Badge>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Password for all seeded users:{" "}
              <code className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[13px] text-foreground">
                forgefit123
              </code>
            </p>
            <ul className="mt-3 divide-y divide-border">
              {DEMO_ACCOUNTS.map((account) => (
                <li
                  key={account.email}
                  className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2.5"
                >
                  <span className="text-sm font-medium">{account.email}</span>
                  <span className="text-sm text-muted-foreground">{account.role}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-sm text-muted-foreground">
              The other 99 member accounts (FG-1002 to FG-1100) use the same
              password with logins in the form{" "}
              <code className="font-mono text-[13px] text-foreground">
                firstname.lastname@forgefit.demo
              </code>
              .
            </p>
            <p className="mt-4 border-t border-border pt-4 text-sm text-muted-foreground">
              Run <code className="font-mono text-[13px] text-foreground">npm run db:migrate</code>{" "}
              then <code className="font-mono text-[13px] text-foreground">npm run db:seed</code>{" "}
              once before first sign-in.
            </p>
          </CardContent>
        </Card>
      </main>

      <footer className="px-5 py-6 text-center text-caption text-muted-foreground">
        Built by{" "}
        <a
          href="https://www.asynexdigital.com"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium underline-offset-4 hover:text-foreground hover:underline"
        >
          ASYNEX DIGITAL
        </a>
      </footer>
    </div>
  );
}
