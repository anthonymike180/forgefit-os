"use client";

import { useEffect } from "react";
import { toast } from "sonner";

/**
 * Bridges the existing redirect-with-?message/?error= Server Action
 * pattern to toast notifications: reads the query params once on mount,
 * fires a deduped toast, then strips the params from the URL so a
 * refresh does not re-toast. Server-rendered flash banners were removed
 * in favour of this (see ui-helpers `flash`).
 */
export function FlashToaster() {
  useEffect(() => {
    const url = new URL(window.location.href);
    const message = url.searchParams.get("message");
    const error = url.searchParams.get("error");
    if (!message && !error) return;
    if (message) toast.success(message, { id: `flash:${message}` });
    if (error) toast.error(error, { id: `flash:${error}` });
    url.searchParams.delete("message");
    url.searchParams.delete("error");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);
  return null;
}
