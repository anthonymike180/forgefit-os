"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Dumbbell } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";

export default function SignInPage() {
  const router = useRouter();
  const [email, setEmail] = useState("manager@forgefit.demo");
  const [password, setPassword] = useState("forgefit123");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const result = await authClient.signIn.email({ email, password });
    setPending(false);
    if (result.error) {
      setError(result.error.message ?? "Sign-in failed. Check the demo credentials.");
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <div className="page-in grid min-h-screen lg:grid-cols-2">
      {/* Brand panel (desktop) */}
      <aside className="relative hidden flex-col justify-between bg-pass p-10 text-pass-foreground lg:flex xl:p-14">
        <span className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-lime-accent text-lime-accent-foreground">
            <Dumbbell className="size-5" aria-hidden="true" />
          </span>
          <span className="font-bold tracking-tight">ForgeFit OS</span>
        </span>
        <div>
          <h2 className="text-display max-w-md font-bold tracking-tight">
            Payments, check-ins and classes, without the paperwork
          </h2>
          <p className="mt-4 max-w-md leading-relaxed text-white/75">
            Memberships, verified NGN payments, QR check-in, classes, and
            retention in one workspace for the whole team.
          </p>
        </div>
        <p className="text-caption text-white/60">
          Built by{" "}
          <a
            href="https://www.asynexdigital.com"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-white/80 underline-offset-4 hover:text-white hover:underline"
          >
            ASYNEX DIGITAL
          </a>
        </p>
      </aside>

      {/* Form side */}
      <main className="flex flex-col items-center justify-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-md">
          {/* Mobile brand */}
          <div className="mb-6 flex items-center justify-center gap-2.5 lg:hidden">
            <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
              <Dumbbell className="size-5" aria-hidden="true" />
            </span>
            <span className="text-lg font-bold tracking-tight">ForgeFit OS</span>
          </div>

          <Card className="shadow-overlay">
            <CardHeader className="gap-1.5">
              <CardTitle className="text-section font-semibold">Welcome back</CardTitle>
              <CardDescription>
                Sign in to ForgeFit OS with your demo account to continue.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={onSubmit} className="space-y-5" noValidate={false}>
                <div className="space-y-2">
                  <Label htmlFor="email" className="text-label font-medium">
                    Email
                  </Label>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="h-11 sm:h-10"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="password" className="text-label font-medium">
                    Password
                  </Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="h-11 sm:h-10"
                    required
                  />
                </div>
                {error ? (
                  <p
                    role="alert"
                    className="rounded-xl bg-danger/10 px-3.5 py-2.5 text-sm text-danger ring-1 ring-danger/25"
                  >
                    {error}
                  </p>
                ) : null}
                <Button type="submit" size="lg" className="min-h-11 w-full font-semibold" disabled={pending}>
                  {pending ? "Signing in…" : "Sign in"}
                </Button>
              </form>
              <p className="mt-5 text-center text-caption text-muted-foreground">
                Demo accounts are listed on the{" "}
                <Link href="/#demo-accounts" className="font-medium text-primary underline-offset-4 hover:underline">
                  home page
                </Link>
                .
              </p>
            </CardContent>
          </Card>

          <Button asChild variant="ghost" size="sm" className="mt-5">
            <Link href="/">
              <ArrowLeft aria-hidden="true" /> Back to home
            </Link>
          </Button>
        </div>
      </main>
    </div>
  );
}
