"use client";
import * as React from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CompleteFollowUpDialog } from "../leads/[id]/followups-tab";

export function FollowUpRowActions({ followUp, leadStatus }: { followUp: { id: string; contactPerson: string | null; channel: string }; leadStatus: string }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <CheckCircle2 /> Log outcome
      </Button>
      <CompleteFollowUpDialog followUp={open ? followUp : null} leadStatus={leadStatus} onClose={() => setOpen(false)} />
    </>
  );
}
