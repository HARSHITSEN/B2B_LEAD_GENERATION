"use client";
// Reusable action dialogs: schedule follow-up, add note, confirm, prompt-with-reason.
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import { FOLLOW_UP_CHANNELS, FOLLOW_UP_CHANNEL_LABELS } from "@/lib/constants";
import { toLocalInput } from "@/lib/utils";

export interface EmployeeOption {
  id: string;
  name: string;
}

function defaultFollowUpTime() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(10, 30, 0, 0);
  return toLocalInput(d);
}

export function FollowUpDialog({
  leadId,
  open,
  onOpenChange,
  employees,
  defaultContact,
  defaultEmployeeId,
}: {
  leadId: string;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  employees: EmployeeOption[];
  defaultContact?: string | null;
  defaultEmployeeId?: string | null;
}) {
  const router = useRouter();
  const [form, setForm] = React.useState({ scheduledAt: defaultFollowUpTime(), channel: "PHONE_CALL", contactPerson: defaultContact ?? "", summary: "", assignedEmployeeId: defaultEmployeeId ?? "" });
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (open) setForm({ scheduledAt: defaultFollowUpTime(), channel: "PHONE_CALL", contactPerson: defaultContact ?? "", summary: "", assignedEmployeeId: defaultEmployeeId ?? "" });
  }, [open, defaultContact, defaultEmployeeId]);

  const submit = async () => {
    setBusy(true);
    try {
      await api("/api/follow-ups", { body: { ...form, leadId, scheduledAt: new Date(form.scheduledAt).toISOString(), assignedEmployeeId: form.assignedEmployeeId || null } });
      toast.success("Follow-up scheduled");
      onOpenChange(false);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Schedule follow-up"
        footer={
          <>
            <Button onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button variant="primary" loading={busy} onClick={submit}>
              Schedule
            </Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Date & time">
            <Input type="datetime-local" value={form.scheduledAt} onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })} />
          </Field>
          <Field label="Channel">
            <Select value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}>
              {FOLLOW_UP_CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {FOLLOW_UP_CHANNEL_LABELS[c]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Contact person">
            <Input value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} placeholder="Optional" />
          </Field>
          <Field label="Assigned to">
            <Select value={form.assignedEmployeeId} onChange={(e) => setForm({ ...form, assignedEmployeeId: e.target.value })}>
              <option value="">Lead owner</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Purpose / agenda" className="sm:col-span-2">
            <Textarea value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} placeholder="What should be discussed?" />
          </Field>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function NoteDialog({ leadId, open, onOpenChange }: { leadId: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const [content, setContent] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (open) setContent("");
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Add note"
        footer={
          <>
            <Button onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!content.trim()}
              onClick={async () => {
                setBusy(true);
                try {
                  await api(`/api/leads/${leadId}/notes`, { body: { content } });
                  toast.success("Note added");
                  onOpenChange(false);
                  router.refresh();
                } catch (e) {
                  toast.error((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Save note
            </Button>
          </>
        }
      >
        <Textarea autoFocus rows={6} value={content} onChange={(e) => setContent(e.target.value)} placeholder="Call notes, requirements, context…" />
      </DialogContent>
    </Dialog>
  );
}

/** Generic confirm dialog with optional reason text field. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  destructive,
  reasonLabel,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
  reasonLabel?: string;
  onConfirm: (reason: string) => Promise<void> | void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [reason, setReason] = React.useState("");
  React.useEffect(() => {
    if (open) setReason("");
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="sm"
        title={title}
        footer={
          <>
            <Button onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button
              variant={destructive ? "danger" : "primary"}
              loading={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onConfirm(reason.trim());
                  onOpenChange(false);
                } catch (e) {
                  toast.error((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {confirmLabel}
            </Button>
          </>
        }
      >
        {description && <div className="text-[13px] text-fg-2">{description}</div>}
        {reasonLabel && (
          <Field label={reasonLabel} className="mt-3">
            <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Optional" />
          </Field>
        )}
      </DialogContent>
    </Dialog>
  );
}
