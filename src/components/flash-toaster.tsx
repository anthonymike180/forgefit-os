"use client";

import { Suspense, useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";

/**
 * Bridges the redirect-with-?message/?error= Server Action pattern to
 * toasts. Runs whenever the URL's search params change (not just on
 * mount), because same-page form submissions redirect back to the same
 * path with new params without remounting the layout. Fires a deduped
 * toast (stable id), then clears the params through the router so a
 * refresh cannot re-toast and a repeated identical message still fires.
 */
function FlashToasterInner() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const message = searchParams.get("message");
  const error = searchParams.get("error");

  useEffect(() => {
    if (!message && !error) return;
    if (message) toast.success(message, { id: `flash:${message}` });
    if (error) toast.error(error, { id: `flash:${error}` });
    if (pathname) router.replace(pathname, { scroll: false });
  }, [message, error, pathname, router]);

  return null;
}

export function FlashToaster() {
  return (
    <Suspense fallback={null}>
      <FlashToasterInner />
    </Suspense>
  );
}
