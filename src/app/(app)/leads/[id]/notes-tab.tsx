"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Activity as ActivityIcon, Pencil, StickyNote, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { Textarea } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/crm/dialogs";
import { api } from "@/lib/api-client";
import { formatDateTime, timeAgo } from "@/lib/utils";
import type { LeadData } from "./lead-detail";

export function NotesTab({ lead, canWrite }: { lead: LeadData; canWrite: boolean }) {
  const router = useRouter();
  const [draft, setDraft] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [editing, setEditing] = React.useState<{ id: string; content: string } | null>(null);
  const [deleting, setDeleting] = React.useState<string | null>(null);

  const add = async () => {
    setBusy(true);
    try {
      await api(`/api/leads/${lead.id}/notes`, { body: { content: draft } });
      setDraft("");
      toast.success("Note added");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    try {
      await api(`/api/notes/${editing.id}`, { method: "PATCH", body: { content: editing.content } });
      setEditing(null);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader title="Notes" />
        {canWrite && (
          <CardBody className="border-t border-border">
            <Textarea
              rows={3}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Add a note… (Ctrl+Enter to save)"
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && draft.trim()) add();
              }}
            />
            <div className="mt-2 flex justify-end">
              <Button variant="primary" size="sm" loading={busy} disabled={!draft.trim()} onClick={add}>
                Add note
              </Button>
            </div>
          </CardBody>
        )}
        {lead.notes.length === 0 ? (
          <EmptyState icon={StickyNote} title="No notes yet" className="border-t border-border py-8" />
        ) : (
          <ul className="divide-y divide-border border-t border-border">
            {lead.notes.map((n) => (
              <li key={n.id} className="group px-4 py-3 text-[13px]">
                <div className="flex items-center justify-between gap-2 text-xs text-fg-3">
                  <span>
                    {n.user?.name ?? "Unknown"} · {formatDateTime(n.createdAt)}
                    {n.updatedAt !== n.createdAt && " · edited"}
                  </span>
                  {canWrite && editing?.id !== n.id && (
                    <span className="flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                      <Button size="icon-sm" variant="ghost" aria-label="Edit note" onClick={() => setEditing({ id: n.id, content: n.content })}>
                        <Pencil />
                      </Button>
                      <Button size="icon-sm" variant="ghost" aria-label="Delete note" onClick={() => setDeleting(n.id)}>
                        <Trash2 />
                      </Button>
                    </span>
                  )}
                </div>
                {editing?.id === n.id ? (
                  <div className="mt-1.5">
                    <Textarea rows={3} value={editing.content} onChange={(e) => setEditing({ ...editing, content: e.target.value })} autoFocus />
                    <div className="mt-2 flex justify-end gap-2">
                      <Button size="sm" onClick={() => setEditing(null)}>
                        Cancel
                      </Button>
                      <Button size="sm" variant="primary" onClick={saveEdit} disabled={!editing.content.trim()}>
                        Save
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="mt-1 whitespace-pre-wrap">{n.content}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader title="Activity log" description="Everything that happened on this lead" />
        {lead.activities.length === 0 ? (
          <EmptyState icon={ActivityIcon} title="No activity yet" className="border-t border-border py-8" />
        ) : (
          <ul className="max-h-[640px] divide-y divide-border overflow-y-auto border-t border-border">
            {lead.activities.map((a) => (
              <li key={a.id} className="px-4 py-2.5 text-[13px]">
                <div className="flex justify-between gap-3">
                  <span className="font-medium">{a.title}</span>
                  <span className="shrink-0 text-xs text-fg-3" title={formatDateTime(a.createdAt)}>
                    {timeAgo(a.createdAt)}
                  </span>
                </div>
                {a.description && <p className="mt-0.5 line-clamp-3 text-xs text-fg-2">{a.description}</p>}
                <p className="text-xs text-fg-3">{a.user?.name ?? "System"}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete note?"
        destructive
        confirmLabel="Delete"
        onConfirm={async () => {
          await api(`/api/notes/${deleting}`, { method: "DELETE" });
          router.refresh();
        }}
      />
    </div>
  );
}
