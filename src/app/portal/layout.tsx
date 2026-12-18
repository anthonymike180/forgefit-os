import Link from "next/link";
import { redirect } from "next/navigation";
import { Dumbbell, LayoutDashboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getPrincipal } from "@/lib/principal";
import { signOutAction } from "@/app/actions";
import { AvatarInitials } from "@/components/visual";
import { FlashToaster } from "@/components/flash-toaster";
import { Toaster } from "@/components/ui/sonner";

export default async function PortalLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const principal = await getPrincipal();
  if (!principal) redirect("/sign-in");
  if (!principal.memberId) redirect("/dashboard");
  const hasStaffRole = principal.roleCodes.some((r) => r !== "member");

  return (
    <div className="min-h-screen bg-background">
      <header className="flex h-12 items-center gap-3 px-4">
        <Link href="/portal" className="flex items-center gap-2" aria-label="ForgeFit OS member portal home">
          <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
            <Dumbbell className="size-4" aria-hidden="true" />
          </span>
          <span className="font-bold">ForgeFit OS</span>
          <span className="hidden text-sm text-muted-foreground sm:inline">Member Portal</span>
        </Link>
        <div className="ms-auto flex items-center gap-2">
          {hasStaffRole ? (
            <Button asChild variant="outline" size="sm" className="bg-white/80">
              <Link href="/dashboard">
                <LayoutDashboard aria-hidden="true" /> Staff Area
              </Link>
            </Button>
          ) : null}
          <AvatarInitials name={principal.name} size="sm" />
          <form action={signOutAction}>
            <Button type="submit" variant="outline" size="sm" className="bg-white/80">
              Sign out
            </Button>
          </form>
        </div>
      </header>

      <div className="bg-card ring-1 ring-border md:mx-2 md:mb-2 md:rounded-[20px]">
        <main className="page-in mx-auto w-full max-w-(--container-content) px-4 py-6 sm:px-6">{children}</main>
      </div>
      <Toaster position="top-center" />
      <FlashToaster />
    </div>
  );
}
