"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarClock, CalendarPlus, CheckCircle2, MoreHorizontal, Pencil, Plus, Trash2, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/feedback";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/input";
import { Dropdown, DropdownContent, DropdownItem, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { ConfirmDialog, FollowUpDialog, type EmployeeOption } from "@/components/crm/dialogs";
import { api } from "@/lib/api-client";
import {
  FOLLOW_UP_CHANNELS, FOLLOW_UP_CHANNEL_LABELS, FOLLOW_UP_STATUS_META, LEAD_STATUSES, LEAD_STATUS_META, MEETING_STATUSES, MEETING_STATUS_META,
} from "@/lib/constants";
import { cn, formatDateTime, toLocalInput } from "@/lib/utils";
import type { LeadData } from "./lead-detail";

type FollowUp = LeadData["followUps"][number];
type Meeting = LeadData["meetings"][number];

export function FollowUpsTab({ lead, employees, canWrite, openNewMeeting }: { lead: LeadData; employees: EmployeeOption[]; canWrite: boolean; openNewMeeting: boolean }) {
  const router = useRouter();
  const [fuOpen, setFuOpen] = React.useState(false);
  const [completing, setCompleting] = React.useState<FollowUp | null>(null);
  const [meeting, setMeeting] = React.useState<Meeting | "new" | null>(openNewMeeting && !lead.doNotContact ? "new" : null);
  const [deletingMeeting, setDeletingMeeting] = React.useState<Meeting | null>(null);
  const dm = lead.business.contacts.find((c) => c.role === "DECISION_MAKER" && c.name);
  const now = Date.now();

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader
          title="Follow-up history"
          description="Every follow-up is kept. Completing one with a next date creates a new linked follow-up."
          action={
            canWrite && (
              <Button variant="primary" onClick={() => setFuOpen(true)} disabled={lead.doNotContact}>
                <CalendarPlus /> Schedule
              </Button>
            )
          }
        />
        {lead.followUps.length === 0 ? (
          <EmptyState icon={CalendarClock} title="No follow-ups yet" className="border-t border-border py-10" />
        ) : (
          <ul className="divide-y divide-border border-t border-border">
            {lead.followUps.map((f) => {
              const overdue = f.status === "PENDING" && +new Date(f.scheduledAt) < now;
              return (
                <li key={f.id} className="px-4 py-3 text-[13px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className={cn("font-medium", overdue && "text-danger")}>{formatDateTime(f.scheduledAt)}</span>
                      <Badge tone="slate">{FOLLOW_UP_CHANNEL_LABELS[f.channel]}</Badge>
                      <Badge tone={overdue ? "red" : FOLLOW_UP_STATUS_META[f.status].tone}>{overdue ? "Overdue" : FOLLOW_UP_STATUS_META[f.status].label}</Badge>
                    </div>
                    {canWrite && f.status === "PENDING" && (
                      <Button size="sm" onClick={() => setCompleting(f)}>
                        <CheckCircle2 /> Log outcome
                      </Button>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-fg-3">
                    {[f.contactPerson && `With ${f.contactPerson}`, f.assignedEmployee?.name && `Owner ${f.assignedEmployee.name}`, f.createdBy?.name && `Created by ${f.createdBy.name}`].filter(Boolean).join(" · ")}
                  </p>
                  {f.summary && <p className="mt-1.5 whitespace-pre-wrap text-fg-2">{f.summary}</p>}
                  {f.clientResponse && (
                    <p className="mt-1.5 rounded-md bg-surface-2 px-2.5 py-1.5 text-fg-2">
                      <span className="text-xs font-medium text-fg-3">Client response: </span>
                      {f.clientResponse}
                    </p>
                  )}
                  {f.completedAt && <p className="mt-1 text-xs text-fg-3">Closed {formatDateTime(f.completedAt)}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Meetings"
          action={
            canWrite && (
              <Button onClick={() => setMeeting("new")} disabled={lead.doNotContact}>
                <Plus /> Schedule meeting
              </Button>
            )
          }
        />
        {lead.meetings.length === 0 ? (
          <EmptyState icon={Video} title="No meetings yet" className="border-t border-border py-10" />
        ) : (
          <ul className="divide-y divide-border border-t border-border">
            {lead.meetings.map((m) => (
              <li key={m.id} className="px-4 py-3 text-[13px]">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{m.title}</p>
                    <p className="text-xs text-fg-3">
                      {formatDateTime(m.scheduledAt)} · {m.durationMinutes} min{m.location ? ` · ${m.location}` : ""}
                      {m.assignedEmployee ? ` · ${m.assignedEmployee.name}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Badge tone={MEETING_STATUS_META[m.status].tone}>{MEETING_STATUS_META[m.status].label}</Badge>
                    {canWrite && (
                      <Dropdown>
                        <DropdownTrigger asChild>
                          <Button size="icon" variant="ghost" aria-label="Meeting actions">
                            <MoreHorizontal />
                          </Button>
                        </DropdownTrigger>
                        <DropdownContent>
                          <DropdownItem onSelect={() => setMeeting(m)}>
                            <Pencil /> Edit / log outcome
                          </DropdownItem>
                          <DropdownSeparator />
                          <DropdownItem destructive onSelect={() => setDeletingMeeting(m)}>
                            <Trash2 /> Delete
                          </DropdownItem>
                        </DropdownContent>
                      </Dropdown>
                    )}
                  </div>
                </div>
                {m.attendees && <p className="mt-1 text-xs text-fg-3">Attendees: {m.attendees}</p>}
                {m.agenda && <p className="mt-1.5 whitespace-pre-wrap text-fg-2">{m.agenda}</p>}
                {m.outcome && (
                  <p className="mt-1.5 rounded-md bg-surface-2 px-2.5 py-1.5 text-fg-2">
                    <span className="text-xs font-medium text-fg-3">Outcome: </span>
                    {m.outcome}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <FollowUpDialog leadId={lead.id} open={fuOpen} onOpenChange={setFuOpen} employees={employees} defaultContact={dm?.name} defaultEmployeeId={lead.assignedEmployeeId} />
      <CompleteFollowUpDialog followUp={completing} leadStatus={lead.status} onClose={() => setCompleting(null)} />
      <MeetingDialog leadId={lead.id} meeting={meeting} employees={employees} defaultAttendee={dm?.name} onClose={() => setMeeting(null)} />
      <ConfirmDialog
        open={!!deletingMeeting}
        onOpenChange={(o) => !o && setDeletingMeeting(null)}
        title="Delete meeting?"
        destructive
        confirmLabel="Delete"
        onConfirm={async () => {
          await api(`/api/meetings/${deletingMeeting!.id}`, { method: "DELETE" });
          toast.success("Meeting deleted");
          router.refresh();
        }}
      />
    </div>
  );
}

export function CompleteFollowUpDialog({ followUp, leadStatus, onClose }: { followUp: { id: string; contactPerson: string | null; channel: string } | null; leadStatus?: string; onClose: () => void }) {
  const router = useRouter();
  const open = !!followUp;
  const blank = () => {
    const d = new Date();
    d.setDate(d.getDate() + 3);
    d.setHours(11, 0, 0, 0);
    return {
      status: "COMPLETED",
      summary: "",
      clientResponse: "",
      leadStatus: "",
      scheduleNext: false,
      nextAt: toLocalInput(d),
      nextChannel: followUp?.channel ?? "PHONE_CALL",
      nextSummary: "",
    };
  };
  const [f, setF] = React.useState(blank);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (open) setF(blank());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, followUp?.id]);

  const submit = async () => {
    setBusy(true);
    try {
      await api(`/api/follow-ups/${followUp!.id}/complete`, {
        body: {
          status: f.status,
          summary: f.summary || null,
          clientResponse: f.clientResponse || null,
          leadStatus: f.leadStatus || null,
          next: f.scheduleNext ? { scheduledAt: new Date(f.nextAt).toISOString(), channel: f.nextChannel, contactPerson: followUp!.contactPerson, summary: f.nextSummary || null } : null,
        },
      });
      toast.success(f.scheduleNext ? "Outcome saved and next follow-up scheduled" : "Outcome saved");
      onClose();
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        size="lg"
        title="Log follow-up outcome"
        footer={
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" loading={busy} onClick={submit}>
              Save outcome
            </Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Outcome">
            <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
              <option value="COMPLETED">Completed</option>
              <option value="RESCHEDULED">Rescheduled</option>
              <option value="CANCELLED">Cancelled</option>
            </Select>
          </Field>
          <Field label="Update lead status" hint={leadStatus ? `Currently ${LEAD_STATUS_META[leadStatus as keyof typeof LEAD_STATUS_META]?.label}` : undefined}>
            <Select value={f.leadStatus} onChange={(e) => setF({ ...f, leadStatus: e.target.value })}>
              <option value="">Keep current status</option>
              {LEAD_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {LEAD_STATUS_META[s].label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Conversation summary" className="sm:col-span-2">
            <Textarea value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} placeholder="What was discussed?" />
          </Field>
          <Field label="Client response" className="sm:col-span-2">
            <Textarea rows={2} value={f.clientResponse} onChange={(e) => setF({ ...f, clientResponse: e.target.value })} placeholder="Their words, objections, requests" />
          </Field>
          <label className="flex items-center gap-2 text-[13px] sm:col-span-2">
            <Checkbox checked={f.scheduleNext} onChange={(e) => setF({ ...f, scheduleNext: e.target.checked })} />
            Schedule the next follow-up
          </label>
          {f.scheduleNext && (
            <>
              <Field label="Next follow-up">
                <Input type="datetime-local" value={f.nextAt} onChange={(e) => setF({ ...f, nextAt: e.target.value })} />
              </Field>
              <Field label="Channel">
                <Select value={f.nextChannel} onChange={(e) => setF({ ...f, nextChannel: e.target.value })}>
                  {FOLLOW_UP_CHANNELS.map((c) => (
                    <option key={c} value={c}>
                      {FOLLOW_UP_CHANNEL_LABELS[c]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Purpose" className="sm:col-span-2">
                <Input value={f.nextSummary} onChange={(e) => setF({ ...f, nextSummary: e.target.value })} />
              </Field>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function MeetingDialog({
  leadId,
  meeting,
  employees,
  defaultAttendee,
  onClose,
}: {
  leadId: string;
  meeting: Meeting | "new" | null;
  employees: EmployeeOption[];
  defaultAttendee?: string | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const open = meeting !== null;
  const existing = meeting && meeting !== "new" ? meeting : null;
  const blank = () => {
    const d = new Date();
    d.setDate(d.getDate() + 2);
    d.setHours(15, 0, 0, 0);
    return { title: "Discovery call", scheduledAt: toLocalInput(d), durationMinutes: 30, location: "", attendees: defaultAttendee ?? "", agenda: "", outcome: "", status: "SCHEDULED", assignedEmployeeId: "" };
  };
  const [f, setF] = React.useState(blank);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    setF(
      existing
        ? {
            title: existing.title,
            scheduledAt: toLocalInput(new Date(existing.scheduledAt)),
            durationMinutes: existing.durationMinutes,
            location: existing.location ?? "",
            attendees: existing.attendees ?? "",
            agenda: existing.agenda ?? "",
            outcome: existing.outcome ?? "",
            status: existing.status,
            assignedEmployeeId: existing.assignedEmployeeId ?? "",
          }
        : blank(),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, existing?.id]);

  const save = async () => {
    setBusy(true);
    const body = {
      ...f,
      leadId,
      scheduledAt: new Date(f.scheduledAt).toISOString(),
      location: f.location || null,
      attendees: f.attendees || null,
      agenda: f.agenda || null,
      outcome: f.outcome || null,
      assignedEmployeeId: f.assignedEmployeeId || null,
    };
    try {
      if (existing) await api(`/api/meetings/${existing.id}`, { method: "PATCH", body });
      else await api(`/api/meetings`, { body });
      toast.success(existing ? "Meeting updated" : "Meeting scheduled");
      onClose();
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        size="lg"
        title={existing ? "Edit meeting" : "Schedule meeting"}
        footer={
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" loading={busy} onClick={save}>
              Save
            </Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Title" className="sm:col-span-2">
            <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          </Field>
          <Field label="Date & time">
            <Input type="datetime-local" value={f.scheduledAt} onChange={(e) => setF({ ...f, scheduledAt: e.target.value })} />
          </Field>
          <Field label="Duration (minutes)">
            <Input type="number" min={5} max={600} value={f.durationMinutes} onChange={(e) => setF({ ...f, durationMinutes: Number(e.target.value) || 30 })} />
          </Field>
          <Field label="Location / meeting link">
            <Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} />
          </Field>
          <Field label="Assigned to">
            <Select value={f.assignedEmployeeId} onChange={(e) => setF({ ...f, assignedEmployeeId: e.target.value })}>
              <option value="">Lead owner</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Attendees" className="sm:col-span-2">
            <Input value={f.attendees} onChange={(e) => setF({ ...f, attendees: e.target.value })} />
          </Field>
          <Field label="Agenda" className="sm:col-span-2">
            <Textarea rows={3} value={f.agenda} onChange={(e) => setF({ ...f, agenda: e.target.value })} />
          </Field>
          <Field label="Status">
            <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
              {MEETING_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {MEETING_STATUS_META[s].label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Outcome" className="sm:col-span-2">
            <Textarea rows={3} value={f.outcome} onChange={(e) => setF({ ...f, outcome: e.target.value })} placeholder="After the meeting: what was agreed?" />
          </Field>
        </div>
      </DialogContent>
    </Dialog>
  );
}
