"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { MoreHorizontal, Pencil, Plus, UserCheck, UserX, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/feedback";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger } from "@/components/ui/dropdown";
import { ConfirmDialog } from "@/components/crm/dialogs";
import { useResettableState } from "@/lib/hooks";
import { api } from "@/lib/api-client";
import { formatCompactINR } from "@/lib/utils";

interface Row {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  designation: string | null;
  isActive: boolean;
  login: string | null;
  assigned: number;
  converted: number;
  followUpsCompleted: number;
  followUpsOverdue: number;
  revenue: number;
}

export function EmployeesView({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [editing, setEditing] = React.useState<Row | "new" | null>(null);
  const [deactivating, setDeactivating] = React.useState<Row | null>(null);

  const reactivate = async (r: Row) => {
    try {
      await api(`/api/employees/${r.id}`, { method: "PATCH", body: { isActive: true } });
      toast.success(`${r.name} reactivated`);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <>
      <div className="mb-3 flex justify-end">
        <Button variant="primary" onClick={() => setEditing("new")}>
          <Plus /> Add employee
        </Button>
      </div>
      <Card>
        {rows.length === 0 ? (
          <EmptyState icon={Users} title="No employees yet" description="Add your sales team so leads can be assigned." className="py-14" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-2 text-left text-xs text-fg-3">
                <tr>
                  <th className="px-4 py-2 font-medium">Employee</th>
                  <th className="px-4 py-2 font-medium">Contact</th>
                  <th className="px-4 py-2 text-right font-medium">Leads</th>
                  <th className="px-4 py-2 text-right font-medium">Converted</th>
                  <th className="px-4 py-2 text-right font-medium">Follow-ups done</th>
                  <th className="px-4 py-2 text-right font-medium">Overdue</th>
                  <th className="px-4 py-2 text-right font-medium">Won value</th>
                  <th className="w-12" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => (
                  <tr key={r.id} className={r.isActive ? "" : "opacity-60"}>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{r.name}</span>
                        {!r.isActive && <Badge tone="zinc">Inactive</Badge>}
                      </div>
                      <p className="text-xs text-fg-3">
                        {r.designation ?? "—"}
                        {r.login ? ` · login: ${r.login}` : " · no login"}
                      </p>
                    </td>
                    <td className="px-4 py-2.5">
                      <p>{r.email}</p>
                      <p className="text-xs text-fg-3">{r.phone ?? ""}</p>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      <Link href={`/leads?assigned=${r.id}`} className="hover:text-accent">
                        {r.assigned}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{r.converted}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{r.followUpsCompleted}</td>
                    <td className={`px-4 py-2.5 text-right tabular-nums ${r.followUpsOverdue ? "text-danger" : ""}`}>{r.followUpsOverdue}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{r.revenue ? formatCompactINR(r.revenue) : "—"}</td>
                    <td className="px-2">
                      <Dropdown>
                        <DropdownTrigger asChild>
                          <Button size="icon" variant="ghost" aria-label={`Actions for ${r.name}`}>
                            <MoreHorizontal />
                          </Button>
                        </DropdownTrigger>
                        <DropdownContent>
                          <DropdownItem onSelect={() => setEditing(r)}>
                            <Pencil /> Edit
                          </DropdownItem>
                          {r.isActive ? (
                            <DropdownItem destructive onSelect={() => setDeactivating(r)}>
                              <UserX /> Deactivate
                            </DropdownItem>
                          ) : (
                            <DropdownItem onSelect={() => reactivate(r)}>
                              <UserCheck /> Reactivate
                            </DropdownItem>
                          )}
                        </DropdownContent>
                      </Dropdown>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="mt-2 text-xs text-fg-3">
        Login accounts are managed in{" "}
        <Link href="/settings/users" className="text-accent hover:underline">
          User Management
        </Link>
        ; creating a user there links or creates their employee record.
      </p>
      <EmployeeDialog row={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog
        open={!!deactivating}
        onOpenChange={(o) => !o && setDeactivating(null)}
        title={`Deactivate ${deactivating?.name}?`}
        description="They will no longer appear in assignment lists. Their lead history is kept. Reassign their open leads from the leads list."
        destructive
        confirmLabel="Deactivate"
        onConfirm={async () => {
          await api(`/api/employees/${deactivating!.id}`, { method: "DELETE" });
          toast.success("Employee deactivated");
          router.refresh();
        }}
      />
    </>
  );
}

function EmployeeDialog({ row, onClose }: { row: Row | "new" | null; onClose: () => void }) {
  const router = useRouter();
  const open = row !== null;
  const existing = row && row !== "new" ? row : null;
  const [f, setF] = useResettableState(open ? (existing?.id ?? "new") : null, () => ({
    name: existing?.name ?? "",
    email: existing?.email ?? "",
    phone: existing?.phone ?? "",
    designation: existing?.designation ?? "",
  }));
  const [busy, setBusy] = React.useState(false);
  const save = async () => {
    setBusy(true);
    const body = { ...f, phone: f.phone || null, designation: f.designation || null };
    try {
      if (existing) await api(`/api/employees/${existing.id}`, { method: "PATCH", body });
      else await api("/api/employees", { body });
      toast.success(existing ? "Employee updated" : "Employee added");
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
        title={existing ? "Edit employee" : "Add employee"}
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
          <Field label="Name">
            <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />
          </Field>
          <Field label="Work email">
            <Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          </Field>
          <Field label="Phone">
            <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
          </Field>
          <Field label="Designation">
            <Input value={f.designation} onChange={(e) => setF({ ...f, designation: e.target.value })} placeholder="e.g. Sales Executive" />
          </Field>
        </div>
      </DialogContent>
    </Dialog>
  );
}
