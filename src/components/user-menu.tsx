"use client";

import Link from "next/link";
import { ChevronDown, LayoutDashboard, LogOut } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AvatarInitials } from "@/components/visual";

/**
 * Avatar dropdown for the staff top bar: identity summary, portal
 * shortcut (when the user also has a member profile), and sign out.
 * `signOutAction` is a Server Action passed from the server layout.
 */
export function UserMenu({
  name,
  email,
  roleCodes,
  memberId,
  signOutAction,
}: {
  name: string;
  email: string;
  roleCodes: string[];
  memberId: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  signOutAction: (formData?: FormData) => Promise<any>;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Account menu for ${name}`}
        className="flex items-center gap-1 rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <AvatarInitials name={name} size="sm" />
        <ChevronDown className="hidden size-4 text-muted-foreground lg:block" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="leading-tight">
          <span className="block font-medium">{name}</span>
          <span className="block text-xs font-normal text-muted-foreground">{email}</span>
          <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
            {roleCodes.join(", ")}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {memberId ? (
          <DropdownMenuItem asChild>
            <Link href="/portal">
              <LayoutDashboard aria-hidden="true" /> My Member Portal
            </Link>
          </DropdownMenuItem>
        ) : null}
        <form action={signOutAction}>
          <button
            type="submit"
            className="flex w-full cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none transition-colors hover:bg-accent focus-visible:bg-accent"
          >
            <LogOut className="size-4" aria-hidden="true" /> Sign out
          </button>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
