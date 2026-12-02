"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Briefcase, ExternalLink, FileText, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/feedback";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Dropdown, DropdownContent, DropdownItem, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { ConfirmDialog } from "@/components/crm/dialogs";
import { api } from "@/lib/api-client";
import {
  INDUSTRY_CONFIG, OPPORTUNITY_STATUSES, OPPORTUNITY_STATUS_META, PROPOSAL_STATUSES, PROPOSAL_STATUS_META, SERVICES, SERVICE_LABELS,
} from "@/lib/constants";
import { formatDate, formatINR, toDateInput } from "@/lib/utils";
import type { LeadData } from "./lead-detail";

type Opp = LeadData["opportunities"][number];
type Proposal = LeadData["proposals"][number];

const money = (v: number | null | undefined) => (v != null ? formatINR(v) : "—");
const numOrNull = (s: string) => (s.trim() === "" ? null : Number(s.replace(/[,\s₹]/g, "")));

export function OpportunitiesTab({ lead, canWrite, openNewProposal }: { lead: LeadData; canWrite: boolean; openNewProposal: boolean }) {
  const router = useRouter();
  const [opp, setOpp] = React.useState<Opp | "new" | null>(null);
  const [proposal, setProposal] = React.useState<Proposal | "new" | null>(openNewProposal ? "new" : null);
  const [deleting, setDeleting] = React.useState<{ kind: "opportunities" | "proposals"; id: string } | null>(null);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Project opportunities"
          description="Services this business could buy, with budget and deal values"
          action={
            canWrite && (
              <Button variant="primary" onClick={() => setOpp("new")}>
                <Plus /> Add opportunity
              </Button>
            )
          }
        />
        {lead.opportunities.length === 0 ? (
          <EmptyState icon={Briefcase} title="No opportunities yet" description="Add the project you'd pitch, e.g. a hospital management system." className="border-t border-border py-10" />
        ) : (
          <div className="overflow-x-auto border-t border-border">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-2 text-left text-xs text-fg-3">
                <tr>
                  <th className="px-4 py-2 font-medium">Project</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 text-right font-medium">Estimated</th>
                  <th className="px-4 py-2 text-right font-medium">Quoted</th>
                  <th className="px-4 py-2 text-right font-medium">Final deal</th>
                  <th className="px-4 py-2 font-medium">Expected close</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {lead.opportunities.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-2.5">
                      <p className="font-medium">{o.projectName}</p>
                      <p className="text-xs text-fg-3">{SERVICE_LABELS[o.serviceType]}</p>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone={OPPORTUNITY_STATUS_META[o.status].tone}>{OPPORTUNITY_STATUS_META[o.status].label}</Badge>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{money(o.estimatedBudget)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{money(o.quotedAmount)}</td>
                    <td className="px-4 py-2.5 text-right font-medium tabular-nums">{money(o.finalDealAmount)}</td>
                    <td className="px-4 py-2.5">{o.expectedCloseDate ? formatDate(o.expectedCloseDate) : "—"}</td>
                    <td className="px-2">
                      {canWrite && (
                        <RowMenu onEdit={() => setOpp(o)} onDelete={() => setDeleting({ kind: "opportunities", id: o.id })} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Proposals"
          action={
            canWrite && (
              <Button onClick={() => setProposal("new")}>
                <Plus /> Add proposal
              </Button>
            )
          }
        />
        {lead.proposals.length === 0 ? (
          <EmptyState icon={FileText} title="No proposals yet" className="border-t border-border py-10" />
        ) : (
          <div className="overflow-x-auto border-t border-border">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-2 text-left text-xs text-fg-3">
                <tr>
                  <th className="px-4 py-2 font-medium">Proposal</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 text-right font-medium">Amount</th>
                  <th className="px-4 py-2 font-medium">Sent</th>
                  <th className="px-4 py-2 font-medium">Valid until</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {lead.proposals.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-2.5">
                      <p className="font-medium">{p.title}</p>
                      <p className="text-xs text-fg-3">
                        {lead.opportunities.find((o) => o.id === p.opportunityId)?.projectName ?? "No linked opportunity"}
                        {p.documentUrl && (
                          <a href={p.documentUrl} target="_blank" rel="noopener noreferrer" className="ml-2 inline-flex items-center gap-0.5 text-accent hover:underline">
                            Document <ExternalLink className="size-2.5" />
                          </a>
                        )}
                      </p>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone={PROPOSAL_STATUS_META[p.status].tone}>{PROPOSAL_STATUS_META[p.status].label}</Badge>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{money(p.amount)}</td>
                    <td className="px-4 py-2.5">{p.sentAt ? formatDate(p.sentAt) : "—"}</td>
                    <td className="px-4 py-2.5">{p.validUntil ? formatDate(p.validUntil) : "—"}</td>
                    <td className="px-2">{canWrite && <RowMenu onEdit={() => setProposal(p)} onDelete={() => setDeleting({ kind: "proposals", id: p.id })} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <OpportunityDialog lead={lead} opp={opp} onClose={() => setOpp(null)} />
      <ProposalDialog lead={lead} proposal={proposal} onClose={() => setProposal(null)} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={deleting?.kind === "proposals" ? "Delete proposal?" : "Delete opportunity?"}
        destructive
        confirmLabel="Delete"
        onConfirm={async () => {
          await api(`/api/${deleting!.kind}/${deleting!.id}`, { method: "DELETE" });
          toast.success("Deleted");
          router.refresh();
        }}
      />
    </div>
  );
}

function RowMenu({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
  return (
    <Dropdown>
      <DropdownTrigger asChild>
        <Button size="icon" variant="ghost" aria-label="Actions">
          <MoreHorizontal />
        </Button>
      </DropdownTrigger>
      <DropdownContent>
        <DropdownItem onSelect={onEdit}>
          <Pencil /> Edit
        </DropdownItem>
        <DropdownSeparator />
        <DropdownItem destructive onSelect={onDelete}>
          <Trash2 /> Delete
        </DropdownItem>
      </DropdownContent>
    </Dropdown>
  );
}

function useSave(onClose: () => void) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const run = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(msg);
      onClose();
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

function OpportunityDialog({ lead, opp, onClose }: { lead: LeadData; opp: Opp | "new" | null; onClose: () => void }) {
  const open = opp !== null;
  const existing = opp && opp !== "new" ? opp : null;
  const { busy, run } = useSave(onClose);
  const industry = INDUSTRY_CONFIG[lead.business.industry];
  const blank = () => ({
    projectName: "",
    serviceType: (lead.interestedServices[0] ?? industry.services[0] ?? "WEBSITE") as string,
    estimatedBudget: lead.estimatedBudget ? String(lead.estimatedBudget) : "",
    quotedAmount: "",
    finalDealAmount: "",
    status: "IDENTIFIED",
    proposalDate: "",
    expectedCloseDate: "",
    notes: "",
  });
  const [f, setF] = React.useState(blank);
  React.useEffect(() => {
    if (!open) return;
    setF(
      existing
        ? {
            projectName: existing.projectName,
            serviceType: existing.serviceType,
            estimatedBudget: existing.estimatedBudget?.toString() ?? "",
            quotedAmount: existing.quotedAmount?.toString() ?? "",
            finalDealAmount: existing.finalDealAmount?.toString() ?? "",
            status: existing.status,
            proposalDate: existing.proposalDate ? toDateInput(new Date(existing.proposalDate)) : "",
            expectedCloseDate: existing.expectedCloseDate ? toDateInput(new Date(existing.expectedCloseDate)) : "",
            notes: existing.notes ?? "",
          }
        : blank(),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, existing?.id]);

  const save = () => {
    const body = {
      ...f,
      leadId: lead.id,
      estimatedBudget: numOrNull(f.estimatedBudget),
      quotedAmount: numOrNull(f.quotedAmount),
      finalDealAmount: numOrNull(f.finalDealAmount),
      proposalDate: f.proposalDate || null,
      expectedCloseDate: f.expectedCloseDate || null,
      notes: f.notes || null,
    };
    return run(
      () => (existing ? api(`/api/opportunities/${existing.id}`, { method: "PATCH", body }) : api("/api/opportunities", { body })),
      existing ? "Opportunity updated" : "Opportunity added",
    );
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        size="lg"
        title={existing ? "Edit opportunity" : "Add opportunity"}
        description={f.status === "WON" ? "Marking as Won converts the lead." : undefined}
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
          <Field label="Project name" className="sm:col-span-2">
            <Input value={f.projectName} onChange={(e) => setF({ ...f, projectName: e.target.value })} placeholder={`e.g. ${SERVICE_LABELS[industry.services[0] ?? "WEBSITE"]}`} />
          </Field>
          <Field label="Service">
            <Select value={f.serviceType} onChange={(e) => setF({ ...f, serviceType: e.target.value })}>
              {SERVICES.map((s) => (
                <option key={s} value={s}>
                  {SERVICE_LABELS[s]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
              {OPPORTUNITY_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {OPPORTUNITY_STATUS_META[s].label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Estimated budget (₹)">
            <Input inputMode="numeric" value={f.estimatedBudget} onChange={(e) => setF({ ...f, estimatedBudget: e.target.value })} />
          </Field>
          <Field label="Quoted amount (₹)">
            <Input inputMode="numeric" value={f.quotedAmount} onChange={(e) => setF({ ...f, quotedAmount: e.target.value })} />
          </Field>
          <Field label="Final deal amount (₹)">
            <Input inputMode="numeric" value={f.finalDealAmount} onChange={(e) => setF({ ...f, finalDealAmount: e.target.value })} />
          </Field>
          <Field label="Proposal date">
            <Input type="date" value={f.proposalDate} onChange={(e) => setF({ ...f, proposalDate: e.target.value })} />
          </Field>
          <Field label="Expected close date">
            <Input type="date" value={f.expectedCloseDate} onChange={(e) => setF({ ...f, expectedCloseDate: e.target.value })} />
          </Field>
          <Field label="Notes" className="sm:col-span-2">
            <Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
          </Field>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ProposalDialog({ lead, proposal, onClose }: { lead: LeadData; proposal: Proposal | "new" | null; onClose: () => void }) {
  const open = proposal !== null;
  const existing = proposal && proposal !== "new" ? proposal : null;
  const { busy, run } = useSave(onClose);
  const blank = () => ({
    title: `Proposal for ${lead.business.name}`,
    opportunityId: lead.opportunities[0]?.id ?? "",
    amount: lead.opportunities[0]?.quotedAmount?.toString() ?? "",
    status: "DRAFT",
    sentAt: "",
    validUntil: "",
    documentUrl: "",
    notes: "",
  });
  const [f, setF] = React.useState(blank);
  React.useEffect(() => {
    if (!open) return;
    setF(
      existing
        ? {
            title: existing.title,
            opportunityId: existing.opportunityId ?? "",
            amount: existing.amount?.toString() ?? "",
            status: existing.status,
            sentAt: existing.sentAt ? toDateInput(new Date(existing.sentAt)) : "",
            validUntil: existing.validUntil ? toDateInput(new Date(existing.validUntil)) : "",
            documentUrl: existing.documentUrl ?? "",
            notes: existing.notes ?? "",
          }
        : blank(),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, existing?.id]);

  const save = () => {
    const body = {
      ...f,
      leadId: lead.id,
      opportunityId: f.opportunityId || null,
      amount: numOrNull(f.amount),
      sentAt: f.sentAt || null,
      validUntil: f.validUntil || null,
      documentUrl: f.documentUrl || null,
      notes: f.notes || null,
    };
    return run(() => (existing ? api(`/api/proposals/${existing.id}`, { method: "PATCH", body }) : api("/api/proposals", { body })), existing ? "Proposal updated" : "Proposal added");
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        size="lg"
        title={existing ? "Edit proposal" : "Add proposal"}
        description="Recording a proposal does not send anything to the client."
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
          <Field label="Opportunity">
            <Select value={f.opportunityId} onChange={(e) => setF({ ...f, opportunityId: e.target.value })}>
              <option value="">None</option>
              {lead.opportunities.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.projectName}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
              {PROPOSAL_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {PROPOSAL_STATUS_META[s].label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Amount (₹)">
            <Input inputMode="numeric" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
          </Field>
          <Field label="Document link">
            <Input value={f.documentUrl} onChange={(e) => setF({ ...f, documentUrl: e.target.value })} placeholder="https://…" />
          </Field>
          <Field label="Sent on" hint="Leave empty to use today when status is Sent">
            <Input type="date" value={f.sentAt} onChange={(e) => setF({ ...f, sentAt: e.target.value })} />
          </Field>
          <Field label="Valid until">
            <Input type="date" value={f.validUntil} onChange={(e) => setF({ ...f, validUntil: e.target.value })} />
          </Field>
          <Field label="Notes" className="sm:col-span-2">
            <Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
          </Field>
        </div>
      </DialogContent>
    </Dialog>
  );
}
