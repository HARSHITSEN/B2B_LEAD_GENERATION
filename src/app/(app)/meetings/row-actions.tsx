"use client";
import * as React from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { EmployeeOption } from "@/components/crm/dialogs";
import { MeetingDialog } from "../leads/[id]/followups-tab";
import type { LeadData } from "../leads/[id]/lead-detail";

type Meeting = LeadData["meetings"][number];

export function MeetingRowActions({ meeting, employees }: { meeting: Meeting & { lead: { id: string } }; employees: EmployeeOption[] }) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <Button size="icon-sm" variant="ghost" aria-label="Edit meeting or log outcome" onClick={() => setOpen(true)}>
        <Pencil />
      </Button>
      <MeetingDialog leadId={meeting.lead.id} meeting={open ? meeting : null} employees={employees} onClose={() => setOpen(false)} />
    </>
  );
}
