"use client";

import * as React from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";

/**
 * Submit button with pending feedback (disabled + label swap while the
 * Server Action runs). Must be rendered inside a <form action={...}>.
 */
export function SubmitButton({
  pendingText = "Saving…",
  children,
  ...props
}: React.ComponentProps<typeof Button> & { pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <Button {...props} type="submit" disabled={pending || props.disabled}>
      {pending ? pendingText : children}
    </Button>
  );
}
