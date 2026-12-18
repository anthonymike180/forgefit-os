import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Shared native select for server-action forms. Keeps the reliable
 * progressive-enhancement behaviour of a native control while matching
 * the Input sizing/focus treatment. Prefer this over hand-rolled
 * `<select className="h-9 w-full rounded-md border…">` copies.
 */
export const NativeSelect = React.forwardRef<
  HTMLSelectElement,
  React.ComponentProps<"select">
>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    data-slot="native-select"
    className={cn(
      "h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 sm:h-9",
      className,
    )}
    {...props}
  >
    {children}
  </select>
));
NativeSelect.displayName = "NativeSelect";
