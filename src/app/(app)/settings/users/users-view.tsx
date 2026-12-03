"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { KeyRound, MoreHorizontal, Pencil, Plus, UserCheck, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select } from "@/components/ui/input";
import { Dropdown, DropdownContent, DropdownItem, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { useResettableState } from "@/lib/hooks";
import { api } from "@/lib/api-client";
import { ROLE_LABELS, type RoleKey } from "@/lib/constants";
import { ROLE_PERMISSIONS, canManageRole } from "@/lib/permissions";
import { timeAgo } from "@/lib/utils";

interface U {
  id: string;
  name: string;
  email: string;
  role: string;
  roleLabel: string;
  isActive: boolean;
  lastLoginAt: string | null;
  hasEmployee: boolean;
}
const ROLES = Object.keys(ROLE_LABELS) as RoleKey[];

function generatePassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789#$%&*";
  const arr = new Uint32Array(16);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join("");
}

export function UsersView({ me, users }: { me: { id: string; role: RoleKey }; users: U[] }) {
  const router = useRouter();
  const [dialog, setDialog] = React.useState<{ mode: "new" } | { mode: "edit" | "password"; user: U } | null>(null);

  const setActive = async (u: U, isActive: boolean) => {
    try {
      await api(`/api/users/${u.id}`, { method: "PATCH", body: { isActive } });
      toast.success(isActive ? `${u.name} can sign in again` : `${u.name} can no longer sign in`);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button variant="primary" onClick={() => setDialog({ mode: "new" })}>
          <Plus /> Add user
        </Button>
      </div>
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-surface-2 text-left text-xs text-fg-3">
              <tr>
                <th className="px-4 py-2 font-medium">User</th>
                <th className="px-4 py-2 font-medium">Role</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 font-medium">Last sign-in</th>
                <th className="w-12" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {users.map((u) => {
                const manageable = canManageRole(me.role, u.role as RoleKey);
                return (
                  <tr key={u.id}>
                    <td className="px-4 py-2.5">
                      <p className="font-medium">
                        {u.name} {u.id === me.id && <span className="text-xs font-normal text-fg-3">(you)</span>}
                      </p>
                      <p className="text-xs text-fg-3">
                        {u.email}
                        {u.hasEmployee ? " · employee" : ""}
                      </p>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone={u.role === "SUPER_ADMIN" ? "violet" : u.role === "ADMIN" ? "indigo" : u.role === "SALES_MANAGER" ? "blue" : "slate"}>{u.roleLabel}</Badge>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone={u.isActive ? "green" : "zinc"} dot>
                        {u.isActive ? "Active" : "Deactivated"}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5 text-fg-2">{u.lastLoginAt ? timeAgo(u.lastLoginAt) : "Never"}</td>
                    <td className="px-2">
                      {manageable && (
                        <Dropdown>
                          <DropdownTrigger asChild>
                            <Button size="icon" variant="ghost" aria-label={`Actions for ${u.name}`}>
                              <MoreHorizontal />
                            </Button>
                          </DropdownTrigger>
                          <DropdownContent>
                            <DropdownItem onSelect={() => setDialog({ mode: "edit", user: u })}>
                              <Pencil /> Edit name / role
                            </DropdownItem>
                            <DropdownItem onSelect={() => setDialog({ mode: "password", user: u })}>
                              <KeyRound /> Reset password
                            </DropdownItem>
                            {u.id !== me.id && (
                              <>
                                <DropdownSeparator />
                                {u.isActive ? (
                                  <DropdownItem destructive onSelect={() => setActive(u, false)}>
                                    <UserX /> Deactivate
                                  </DropdownItem>
                                ) : (
                                  <DropdownItem onSelect={() => setActive(u, true)}>
                                    <UserCheck /> Reactivate
                                  </DropdownItem>
                                )}
                              </>
                            )}
                          </DropdownContent>
                        </Dropdown>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHeader title="Role permissions" />
        <div className="grid gap-px border-t border-border bg-border sm:grid-cols-2 xl:grid-cols-4">
          {ROLES.map((r) => (
            <div key={r} className="bg-surface px-4 py-3">
              <p className="text-[13px] font-medium">{ROLE_LABELS[r]}</p>
              <ul className="mt-1.5 space-y-0.5 text-xs text-fg-2">
                {ROLE_PERMISSIONS[r].map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </Card>

      <UserDialog state={dialog} me={me} onClose={() => setDialog(null)} />
    </div>
  );
}

function UserDialog({ state, me, onClose }: { state: { mode: "new" } | { mode: "edit" | "password"; user: U } | null; me: { id: string; role: RoleKey }; onClose: () => void }) {
  const router = useRouter();
  const [f, setF] = useResettableState(state, () =>
    !state || state.mode === "new"
      ? { name: "", email: "", role: "SALES_EXECUTIVE", password: generatePassword(), createEmployee: true }
      : { name: state.user.name, email: state.user.email, role: state.user.role, password: state.mode === "password" ? generatePassword() : "", createEmployee: false },
  );
  const [busy, setBusy] = React.useState(false);
  const [shown, setShown] = useResettableState<string | null>(state, () => null);
  if (!state) return null;
  const assignable = ROLES.filter((r) => canManageRole(me.role, r));

  const submit = async () => {
    setBusy(true);
    try {
      if (state.mode === "new") {
        await api("/api/users", { body: f });
        setShown(f.password);
      } else if (state.mode === "edit") {
        await api(`/api/users/${state.user.id}`, { method: "PATCH", body: { name: f.name, role: f.role } });
        toast.success("User updated");
        onClose();
      } else {
        await api(`/api/users/${state.user.id}`, { method: "PATCH", body: { password: f.password } });
        setShown(f.password);
      }
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const title = state.mode === "new" ? "Add user" : state.mode === "edit" ? `Edit ${state.user.name}` : `Reset password for ${state.user.name}`;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={title}
        footer={
          shown ? (
            <Button variant="primary" onClick={onClose}>
              Done
            </Button>
          ) : (
            <>
              <Button onClick={onClose}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={submit}>
                {state.mode === "new" ? "Create user" : state.mode === "edit" ? "Save" : "Set password"}
              </Button>
            </>
          )
        }
      >
        {shown ? (
          <div className="space-y-2 text-[13px]">
            <p>Share this password with the user through a secure channel. It won&apos;t be shown again.</p>
            <div className="flex items-center gap-2">
              <code className="flex-1 rounded-md bg-surface-2 px-3 py-2 font-mono text-sm">{shown}</code>
              <Button size="sm" onClick={() => navigator.clipboard.writeText(shown).then(() => toast.success("Copied"))}>
                Copy
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-3">
            {state.mode !== "password" && (
              <Field label="Name">
                <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
              </Field>
            )}
            {state.mode === "new" && (
              <Field label="Email">
                <Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
              </Field>
            )}
            {state.mode !== "password" && (
              <Field label="Role">
                <Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} disabled={state.mode === "edit" && state.user.id === me.id}>
                  {assignable.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            {state.mode !== "edit" && (
              <Field label={state.mode === "new" ? "Initial password" : "New password"} hint="At least 10 characters. A strong one is generated for you.">
                <div className="flex gap-2">
                  <Input value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} className="font-mono" />
                  <Button type="button" onClick={() => setF({ ...f, password: generatePassword() })}>
                    Generate
                  </Button>
                </div>
              </Field>
            )}
            {state.mode === "new" && (
              <label className="flex items-center gap-2 text-[13px]">
                <Checkbox checked={f.createEmployee} onChange={(e) => setF({ ...f, createEmployee: e.target.checked })} />
                Also add as an employee (can be assigned leads)
              </label>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
