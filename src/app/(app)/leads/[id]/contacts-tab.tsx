"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ExternalLink, Mail, MoreHorizontal, Pencil, Phone, Plus, ScanSearch, Star, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Callout, EmptyState } from "@/components/ui/feedback";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select } from "@/components/ui/input";
import { Dropdown, DropdownContent, DropdownItem, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { VerificationBadge } from "@/components/crm/badges";
import { ConfirmDialog } from "@/components/crm/dialogs";
import { api } from "@/lib/api-client";
import { DECISION_MAKER_DESIGNATIONS } from "@/lib/constants";
import { formatPhone } from "@/lib/normalize";
import type { LeadData } from "./lead-detail";

type Contact = LeadData["business"]["contacts"][number];
type Ver = "VERIFIED" | "UNVERIFIED" | "UNAVAILABLE";

const ROLE_LABEL: Record<Contact["role"], string> = {
  BUSINESS_RECEPTION: "Business / reception",
  DECISION_MAKER: "Decision-maker",
  GENERAL: "General contact",
};

export function ContactsTab({ lead, canWrite }: { lead: LeadData; canWrite: boolean }) {
  const router = useRouter();
  const b = lead.business;
  const [editing, setEditing] = React.useState<Contact | null | "new">(null);
  const [deleting, setDeleting] = React.useState<Contact | null>(null);
  const [discovering, setDiscovering] = React.useState(false);
  const hasVerifiedSite = b.websites.some((w) => w.verification === "VERIFIED");

  const discover = async () => {
    setDiscovering(true);
    try {
      const r = await api<{ added: number; reason?: string }>(`/api/leads/${lead.id}/contacts?discover=1`, { method: "POST" });
      if (r.reason) toast.info(r.reason);
      else toast.success(r.added ? `${r.added} new public contact${r.added === 1 ? "" : "s"} found` : "No new public contacts found on the website");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setDiscovering(false);
    }
  };

  const groups: Contact["role"][] = ["DECISION_MAKER", "BUSINESS_RECEPTION", "GENERAL"];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Contact persons"
          description="Only professional contact details published for business enquiries. Each entry shows where it came from and how confident we are."
          action={
            canWrite && (
              <div className="flex gap-2">
                <Button onClick={discover} loading={discovering} disabled={!hasVerifiedSite}>
                  <ScanSearch /> Find on website
                </Button>
                <Button variant="primary" onClick={() => setEditing("new")}>
                  <Plus /> Add contact
                </Button>
              </div>
            )
          }
        />
        {!hasVerifiedSite && canWrite && (
          <div className="px-4 pb-3">
            <Callout tone="info">Contacts are only collected from a confirmed official website. Confirm the website in the Website Analysis tab first, or add contacts manually.</Callout>
          </div>
        )}
        {b.contacts.length === 0 ? (
          <EmptyState icon={Users} title="No contacts yet" description="Add a contact you verified, or collect public contacts from the official website." className="border-t border-border py-10" />
        ) : (
          <div className="overflow-x-auto border-t border-border">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-2 text-left text-xs text-fg-3">
                <tr>
                  <th className="px-4 py-2 font-medium">Contact</th>
                  <th className="px-4 py-2 font-medium">Phone</th>
                  <th className="px-4 py-2 font-medium">Email</th>
                  <th className="px-4 py-2 font-medium">Source</th>
                  <th className="px-4 py-2 font-medium">Confidence</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {groups.flatMap((g) =>
                  b.contacts
                    .filter((c) => c.role === g)
                    .map((c) => (
                      <tr key={c.id} className="align-top">
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-1.5 font-medium">
                            {c.name ?? <span className="text-fg-3">{c.isBusinessLine ? "Business line" : "Unnamed"}</span>}
                            {c.isPrimary && <Star className="size-3 fill-current text-[var(--warning)]" aria-label="Primary contact" />}
                          </div>
                          <p className="text-xs text-fg-3">{[c.designation, ROLE_LABEL[c.role]].filter(Boolean).join(" · ")}</p>
                          {c.linkedinUrl && (
                            <a href={c.linkedinUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-accent hover:underline">
                              LinkedIn <ExternalLink className="size-2.5" />
                            </a>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          {c.normalizedPhone || c.phone ? (
                            <>
                              <a href={`tel:+${c.normalizedPhone ?? c.phone}`} className="flex items-center gap-1 hover:text-accent">
                                <Phone className="size-3 text-fg-3" />
                                {c.normalizedPhone ? formatPhone(c.normalizedPhone) : c.phone}
                              </a>
                              <div className="mt-1 flex gap-1">
                                <VerificationBadge status={c.phoneVerification} />
                                <Badge tone="slate">{c.isBusinessLine ? "Business line" : "Direct (public)"}</Badge>
                              </div>
                            </>
                          ) : (
                            <span className="text-fg-3">—</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5">
                          {c.email ? (
                            <>
                              <a href={`mailto:${c.email}`} className="flex items-center gap-1 hover:text-accent">
                                <Mail className="size-3 text-fg-3" />
                                {c.email}
                              </a>
                              <div className="mt-1">
                                <VerificationBadge status={c.emailVerification} />
                              </div>
                            </>
                          ) : (
                            <span className="text-fg-3">—</span>
                          )}
                        </td>
                        <td className="max-w-56 px-4 py-2.5">
                          <p>{c.source}</p>
                          {c.sourceUrl && (
                            <a href={c.sourceUrl} target="_blank" rel="noopener noreferrer" className="block truncate text-xs text-accent hover:underline">
                              {c.sourceUrl}
                            </a>
                          )}
                        </td>
                        <td className="px-4 py-2.5 tabular-nums">
                          <Badge tone={c.confidence >= 75 ? "green" : c.confidence >= 50 ? "amber" : "zinc"}>{c.confidence}%</Badge>
                        </td>
                        <td className="px-2 py-2">
                          {canWrite && (
                            <Dropdown>
                              <DropdownTrigger asChild>
                                <Button size="icon" variant="ghost" aria-label="Contact actions">
                                  <MoreHorizontal />
                                </Button>
                              </DropdownTrigger>
                              <DropdownContent>
                                <DropdownItem onSelect={() => setEditing(c)}>
                                  <Pencil /> Edit
                                </DropdownItem>
                                {!c.isPrimary && (
                                  <DropdownItem
                                    onSelect={async () => {
                                      try {
                                        await api(`/api/contacts/${c.id}`, { method: "PATCH", body: { isPrimary: true } });
                                        router.refresh();
                                      } catch (e) {
                                        toast.error((e as Error).message);
                                      }
                                    }}
                                  >
                                    <Star /> Make primary
                                  </DropdownItem>
                                )}
                                <DropdownSeparator />
                                <DropdownItem destructive onSelect={() => setDeleting(c)}>
                                  <Trash2 /> Delete
                                </DropdownItem>
                              </DropdownContent>
                            </Dropdown>
                          )}
                        </td>
                      </tr>
                    )),
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <ContactDialog leadId={lead.id} contact={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete contact?"
        description={`${deleting?.name ?? deleting?.email ?? deleting?.phone ?? "This contact"} will be removed from the business.`}
        destructive
        confirmLabel="Delete"
        onConfirm={async () => {
          await api(`/api/contacts/${deleting!.id}`, { method: "DELETE" });
          toast.success("Contact deleted");
          router.refresh();
        }}
      />
    </div>
  );
}

function ContactDialog({ leadId, contact, onClose }: { leadId: string; contact: Contact | null | "new"; onClose: () => void }) {
  const router = useRouter();
  const open = contact !== null;
  const existing = contact && contact !== "new" ? contact : null;
  const blank = {
    role: "DECISION_MAKER" as Contact["role"],
    name: "",
    designation: "",
    phone: "",
    isBusinessLine: false,
    phoneVerification: "UNVERIFIED" as Ver,
    email: "",
    emailVerification: "UNVERIFIED" as Ver,
    linkedinUrl: "",
    sourceUrl: "",
    source: "manual",
    confidence: 70,
    isPrimary: false,
  };
  const [f, setF] = React.useState(blank);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    setF(
      existing
        ? {
            role: existing.role,
            name: existing.name ?? "",
            designation: existing.designation ?? "",
            phone: existing.phone ?? "",
            isBusinessLine: existing.isBusinessLine,
            phoneVerification: existing.phoneVerification,
            email: existing.email ?? "",
            emailVerification: existing.emailVerification,
            linkedinUrl: existing.linkedinUrl ?? "",
            sourceUrl: existing.sourceUrl ?? "",
            source: existing.source,
            confidence: existing.confidence,
            isPrimary: existing.isPrimary,
          }
        : blank,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, existing?.id]);

  const save = async () => {
    setBusy(true);
    const body = {
      ...f,
      name: f.name || null,
      designation: f.designation || null,
      phone: f.phone || null,
      email: f.email || null,
      linkedinUrl: f.linkedinUrl || null,
      sourceUrl: f.sourceUrl || null,
      phoneVerification: f.phone ? (f.phoneVerification === "UNAVAILABLE" ? "UNVERIFIED" : f.phoneVerification) : "UNAVAILABLE",
      emailVerification: f.email ? (f.emailVerification === "UNAVAILABLE" ? "UNVERIFIED" : f.emailVerification) : "UNAVAILABLE",
    };
    try {
      if (existing) await api(`/api/contacts/${existing.id}`, { method: "PATCH", body });
      else await api(`/api/leads/${leadId}/contacts`, { body });
      toast.success(existing ? "Contact updated" : "Contact added");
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
        title={existing ? "Edit contact" : "Add contact"}
        description="Only add professional contact details that are publicly available for business enquiries or that the person shared with you. Never add private personal numbers or emails."
        footer={
          <>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" loading={busy} onClick={save}>
              {existing ? "Save" : "Add contact"}
            </Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Contact type">
            <Select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Contact["role"], isBusinessLine: e.target.value === "BUSINESS_RECEPTION" })}>
              {Object.entries(ROLE_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Name">
            <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </Field>
          <Field label="Designation" className="sm:col-span-2">
            <Input list="designations" value={f.designation} onChange={(e) => setF({ ...f, designation: e.target.value })} placeholder="e.g. Hospital Administrator" />
            <datalist id="designations">
              {DECISION_MAKER_DESIGNATIONS.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </Field>
          <Field label="Phone">
            <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="+91 98xxxxxxxx" />
          </Field>
          <Field label="Phone verification">
            <Select value={f.phoneVerification} onChange={(e) => setF({ ...f, phoneVerification: e.target.value as Ver })} disabled={!f.phone}>
              <option value="UNVERIFIED">Unverified</option>
              <option value="VERIFIED">Verified</option>
            </Select>
          </Field>
          <Field label="Email">
            <Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          </Field>
          <Field label="Email verification">
            <Select value={f.emailVerification} onChange={(e) => setF({ ...f, emailVerification: e.target.value as Ver })} disabled={!f.email}>
              <option value="UNVERIFIED">Unverified</option>
              <option value="VERIFIED">Verified</option>
            </Select>
          </Field>
          <Field label="LinkedIn profile URL">
            <Input value={f.linkedinUrl} onChange={(e) => setF({ ...f, linkedinUrl: e.target.value })} placeholder="Optional" />
          </Field>
          <Field label="Where did you find this?" hint="Source URL, so others can check it">
            <Input value={f.sourceUrl} onChange={(e) => setF({ ...f, sourceUrl: e.target.value })} placeholder="https://…" />
          </Field>
          <Field label="Confidence (%)">
            <Input type="number" min={0} max={100} value={f.confidence} onChange={(e) => setF({ ...f, confidence: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} />
          </Field>
          <div className="flex flex-col justify-end gap-2 pb-1 text-[13px]">
            <label className="flex items-center gap-2">
              <Checkbox checked={f.isBusinessLine} onChange={(e) => setF({ ...f, isBusinessLine: e.target.checked })} />
              Phone is the official business line
            </label>
            <label className="flex items-center gap-2">
              <Checkbox checked={f.isPrimary} onChange={(e) => setF({ ...f, isPrimary: e.target.checked })} />
              Primary contact
            </label>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
