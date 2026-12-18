"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/submit-button";

/**
 * Confirmation wrapper for destructive or hard-to-undo form actions.
 * The trigger opens the dialog; the confirm button submits the wrapped
 * form — put the fields/action form INSIDE `children` as the confirming
 * form, or use `action` + hidden fields via children.
 *
 * Usage:
 * <ConfirmDialog
 *   trigger={<Button variant="outline" size="sm">Deactivate</Button>}
 *   title="Deactivate member?"
 *   description="…"
 * >
 *   <form action={setMemberStatusAction}>…hidden fields…
 *     <SubmitButton variant="destructive">Yes, deactivate</SubmitButton>
 *   </form>
 * </ConfirmDialog>
 *
 * The footer cancel button is rendered by this wrapper when no
 * `footer` override is supplied; confirming forms should render their
 * own submit button inside children (see usage above).
 */
export function ConfirmDialog({
  trigger,
  title,
  description,
  children,
}: {
  trigger: React.ReactNode;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export { SubmitButton };
