"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  Ban, CalendarPlus, CheckCircle2, ExternalLink, Globe, MapPin, MoreHorizontal, Pencil, Phone, PhoneCall, Sparkles, StickyNote, Trash2, Trophy, XCircle, Mail, Star,
} from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Callout } from "@/components/ui/feedback";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Dropdown, DropdownContent, DropdownItem, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PriorityBadge, WebsiteBadge } from "@/components/crm/badges";
import { StatusSelect } from "@/components/crm/status-select";
import { ConfirmDialog, FollowUpDialog, NoteDialog, type EmployeeOption } from "@/components/crm/dialogs";
import { LeadForm, leadToFormInitial } from "@/components/crm/lead-form";
import { api } from "@/lib/api-client";
import type { Serialized } from "@/lib/serialize";
import type { LeadDetail } from "@/server/services/leads";
import {
  BUSINESS_SIZE_LABELS, INDUSTRY_CONFIG, SERVICE_LABELS, leadNumber, type LeadStatusKey,
} from "@/lib/constants";
import { formatPhone } from "@/lib/normalize";
import { formatDate, formatDateTime, formatINR, formatNumber, timeAgo, cn } from "@/lib/utils";
import { WebsiteTab } from "./website-tab";
import { ContactsTab } from "./contacts-tab";
import { FollowUpsTab } from "./followups-tab";
import { NotesTab } from "./notes-tab";
import { OpportunitiesTab } from "./opportunities-tab";
import { AiPanel } from "./ai-panel";


/** Google Maps URLs (official, no key): opens a Maps search for this business so a person can check its listing. */
function mapsSearchUrl(b: { name: string; area?: string | null; city?: string | null }) {
  const q = [b.name, b.area, b.city].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

export type LeadData = Serialized<LeadDetail>;
export interface DetailPermissions {
  write: boolean;
  delete: boolean;
  assign: boolean;
  ai: boolean;
}

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "business", label: "Business Information" },
  { key: "website", label: "Website Analysis" },
  { key: "contacts", label: "Contact Persons" },
  { key: "followups", label: "Follow-ups & Meetings" },
  { key: "notes", label: "Notes & Activities" },
  { key: "opportunities", label: "Project Opportunities" },
];

export function LeadDetailView({ lead, employees, aiConfigured, permissions }: { lead: LeadData; employees: EmployeeOption[]; aiConfigured: boolean; permissions: DetailPermissions }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const tab = sp.get("tab") ?? "overview";
  const b = lead.business;
  const [editOpen, setEditOpen] = React.useState(sp.get("edit") === "1");
  const [fuOpen, setFuOpen] = React.useState(false);
  const [noteOpen, setNoteOpen] = React.useState(false);
  const [confirm, setConfirm] = React.useState<null | "delete" | "LOST" | "DO_NOT_CONTACT">(null);

  const setTab = (t: string) => {
    const next = new URLSearchParams(sp.toString());
    next.set("tab", t);
    next.delete("new");
    next.delete("edit");
    router.replace(`${pathname}?${next}`, { scroll: false });
  };

  const setStatus = async (status: LeadStatusKey, reason?: string) => {
    try {
      await api(`/api/leads/${lead.id}/status`, { body: { status, reason: reason || null } });
      toast.success("Status updated");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const dm = b.contacts.find((c) => c.role === "DECISION_MAKER" && c.name);
  const pendingFu = lead.followUps.filter((f) => f.status === "PENDING").length;

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "All Leads", href: "/leads" }, { label: INDUSTRY_CONFIG[b.industry].plural, href: `/industries/${INDUSTRY_CONFIG[b.industry].slug}` }, { label: leadNumber(lead.number) }]}
        title={
          <span className="flex flex-wrap items-center gap-2.5">
            {b.name}
            <StatusSelect leadId={lead.id} status={lead.status} disabled={!permissions.write} />
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              {INDUSTRY_CONFIG[b.industry].label}
              {b.category ? ` · ${b.category}` : ""}
            </span>
            {b.city && (
              <span className="flex items-center gap-1">
                <MapPin className="size-3" />
                {[b.area, b.city].filter(Boolean).join(", ")}
              </span>
            )}
            {b.rating != null && (
              <span className="flex items-center gap-1">
                <Star className="size-3" />
                {b.rating.toFixed(1)} ({formatNumber(b.reviewCount ?? 0)} reviews)
              </span>
            )}
            <span>Owner: {lead.assignedEmployee?.name ?? "Unassigned"}</span>
          </span>
        }
        actions={
          permissions.write && (
            <>
              <Button onClick={() => setNoteOpen(true)}>
                <StickyNote /> Note
              </Button>
              <Button onClick={() => setFuOpen(true)} disabled={lead.doNotContact}>
                <CalendarPlus /> Follow-up
              </Button>
              <Button variant="primary" onClick={() => setEditOpen(true)}>
                <Pencil /> Edit
              </Button>
              <Dropdown>
                <DropdownTrigger asChild>
                  <Button size="icon" aria-label="More actions">
                    <MoreHorizontal />
                  </Button>
                </DropdownTrigger>
                <DropdownContent className="w-52">
                  <DropdownItem onSelect={() => setStatus("VERIFIED")}>
                    <CheckCircle2 /> Mark as verified
                  </DropdownItem>
                  <DropdownItem onSelect={() => setStatus("CONTACTED")} disabled={lead.doNotContact}>
                    <PhoneCall /> Mark as contacted
                  </DropdownItem>
                  <DropdownItem onSelect={() => setStatus("INTERESTED")} disabled={lead.doNotContact}>
                    <Sparkles /> Mark as interested
                  </DropdownItem>
                  <DropdownItem onSelect={() => setStatus("CONVERTED")}>
                    <Trophy /> Mark as converted
                  </DropdownItem>
                  <DropdownSeparator />
                  <DropdownItem onSelect={() => setConfirm("LOST")}>
                    <XCircle /> Mark as lost
                  </DropdownItem>
                  <DropdownItem onSelect={() => setConfirm("DO_NOT_CONTACT")}>
                    <Ban /> Do not contact
                  </DropdownItem>
                  {permissions.delete && (
                    <>
                      <DropdownSeparator />
                      <DropdownItem destructive onSelect={() => setConfirm("delete")}>
                        <Trash2 /> Delete lead
                      </DropdownItem>
                    </>
                  )}
                </DropdownContent>
              </Dropdown>
            </>
          )
        }
      />

      {lead.doNotContact && (
        <Callout tone="danger" title="Do Not Contact" className="mb-4">
          This business opted out{lead.doNotContactReason ? `: ${lead.doNotContactReason}` : ""}. Outreach, follow-ups and meetings are blocked. Change the status to remove the opt-out.
        </Callout>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-5">
          {TABS.map((t) => (
            <TabsTrigger key={t.key} value={t.key}>
              {t.label}
              {t.key === "followups" && pendingFu > 0 && <span className="rounded bg-accent px-1 text-[10px] text-accent-fg">{pendingFu}</span>}
              {t.key === "contacts" && <span className="text-[11px] text-fg-3">{b.contacts.length}</span>}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="overview">
          <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <Card>
                  <CardHeader title="Opportunity score" description="Why this business received its score" />
                  <CardBody>
                    <div className="mb-3 flex items-center gap-3">
                      <span className="text-3xl font-semibold tabular-nums">{lead.score}</span>
                      <span className="text-xs text-fg-3">/ 100</span>
                      <PriorityBadge priority={lead.priority} />
                    </div>
                    {(lead.scoreBreakdown as { label: string; points: number }[]).length ? (
                      <ul className="space-y-1.5 text-[13px]">
                        {(lead.scoreBreakdown as { label: string; points: number }[]).map((f) => (
                          <li key={f.label} className="flex justify-between gap-3">
                            <span className="text-fg-2">{f.label}</span>
                            <span className="font-medium tabular-nums">+{f.points}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[13px] text-fg-3">No scoring signals yet — run a website analysis or add contact details.</p>
                    )}
                    <Link href="/settings/scoring" className="mt-3 inline-block text-xs text-accent hover:underline">
                      Scoring configuration →
                    </Link>
                  </CardBody>
                </Card>
                <Card>
                  <CardHeader title="Key details" />
                  <CardBody className="space-y-2.5 text-[13px]">
                    <KV
                      icon={Phone}
                      label="Business phone"
                      value={
                        <span className="flex flex-wrap items-center gap-x-2">
                          {b.normalizedPhone ? (
                            <a href={`tel:+${b.normalizedPhone}`} className="hover:text-accent">
                              {formatPhone(b.normalizedPhone)}
                            </a>
                          ) : (
                            "Not available"
                          )}
                          {!b.googleMapsUrl && (
                            <a href={mapsSearchUrl(b)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-xs text-accent hover:underline" title="Open Google Maps to check the current number, then use Edit to correct it">
                              Check on Google Maps <ExternalLink className="size-3" />
                            </a>
                          )}
                        </span>
                      }
                    />
                    <KV icon={Mail} label="Business email" value={b.email ? <a href={`mailto:${b.email}`} className="hover:text-accent">{b.email}</a> : "Not available"} />
                    <KV
                      icon={Globe}
                      label="Website"
                      value={
                        <span className="flex flex-wrap items-center gap-1.5">
                          <WebsiteBadge status={b.websiteStatus} />
                          {b.websiteUrl && (
                            <a href={b.websiteUrl} target="_blank" rel="noopener noreferrer" className="truncate text-xs text-accent hover:underline">
                              {b.websiteUrl.replace(/^https?:\/\//, "")}
                            </a>
                          )}
                        </span>
                      }
                    />
                    <KV icon={Sparkles} label="Decision-maker" value={dm ? `${dm.name}${dm.designation ? `, ${dm.designation}` : ""}` : "Not identified"} />
                    <KV icon={CalendarPlus} label="Next follow-up" value={lead.nextFollowUpAt ? formatDateTime(lead.nextFollowUpAt) : "None scheduled"} />
                  </CardBody>
                </Card>
              </div>
              <Card>
                <CardHeader title="Opportunity" />
                <CardBody className="grid gap-4 text-[13px] sm:grid-cols-3">
                  <div>
                    <p className="text-xs text-fg-3">Estimated budget</p>
                    <p className="mt-0.5 font-medium">{formatINR(lead.estimatedBudget)}</p>
                  </div>
                  <div className="sm:col-span-2">
                    <p className="text-xs text-fg-3">Interested services</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {lead.interestedServices.length ? lead.interestedServices.map((s) => <Badge key={s}>{SERVICE_LABELS[s]}</Badge>) : <span className="text-fg-3">None selected</span>}
                    </div>
                  </div>
                </CardBody>
              </Card>
              <AiPanel leadId={lead.id} configured={aiConfigured} allowed={permissions.ai && !lead.doNotContact} saved={lead.aiSummary as never} />
            </div>
            <Card>
              <CardHeader title="Timeline" description="Key milestones for this lead" />
              <CardBody>
                <Timeline lead={lead} />
              </CardBody>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="business">
          <BusinessInfo lead={lead} />
        </TabsContent>
        <TabsContent value="website">
          <WebsiteTab lead={lead} canWrite={permissions.write} />
        </TabsContent>
        <TabsContent value="contacts">
          <ContactsTab lead={lead} canWrite={permissions.write} />
        </TabsContent>
        <TabsContent value="followups">
          <FollowUpsTab lead={lead} employees={employees} canWrite={permissions.write} openNewMeeting={sp.get("new") === "meeting"} />
        </TabsContent>
        <TabsContent value="notes">
          <NotesTab lead={lead} canWrite={permissions.write} />
        </TabsContent>
        <TabsContent value="opportunities">
          <OpportunitiesTab lead={lead} canWrite={permissions.write} openNewProposal={sp.get("new") === "proposal"} />
        </TabsContent>
      </Tabs>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent title="Edit lead" size="xl">
          <LeadForm mode="edit" employees={employees} initial={leadToFormInitial(lead as never)} onDone={() => setEditOpen(false)} />
        </DialogContent>
      </Dialog>
      <FollowUpDialog leadId={lead.id} open={fuOpen} onOpenChange={setFuOpen} employees={employees} defaultContact={dm?.name} defaultEmployeeId={lead.assignedEmployeeId} />
      <NoteDialog leadId={lead.id} open={noteOpen} onOpenChange={setNoteOpen} />
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm === "delete" ? "Delete this lead?" : confirm === "LOST" ? "Mark lead as lost?" : "Mark as Do Not Contact?"}
        description={
          confirm === "delete"
            ? "The lead is soft-deleted and can be restored by an admin. All history is kept."
            : confirm === "DO_NOT_CONTACT"
              ? "Pending follow-ups will be cancelled and outreach blocked."
              : "The lead leaves the active pipeline."
        }
        reasonLabel={confirm === "LOST" ? "Reason lost" : confirm === "DO_NOT_CONTACT" ? "Opt-out reason" : undefined}
        destructive
        confirmLabel={confirm === "delete" ? "Delete" : "Confirm"}
        onConfirm={async (reason) => {
          if (confirm === "delete") {
            await api(`/api/leads/${lead.id}`, { method: "DELETE" });
            toast.success("Lead deleted");
            router.push("/leads");
          } else if (confirm) await setStatus(confirm, reason);
        }}
      />
    </>
  );
}

function KV({ icon: Icon, label, value }: { icon: React.ComponentType<{ className?: string }>; label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon className="mt-0.5 size-3.5 shrink-0 text-fg-3" />
      <div className="min-w-0 flex-1">
        <p className="text-xs text-fg-3">{label}</p>
        <div className="mt-0.5 truncate">{value}</div>
      </div>
    </div>
  );
}

const MILESTONES: { type: string; label: string }[] = [
  { type: "LEAD_DISCOVERED", label: "Lead discovered" },
  { type: "LEAD_CREATED", label: "Lead created" },
  { type: "IMPORTED", label: "Lead imported" },
  { type: "LEAD_VERIFIED", label: "Lead verified" },
  { type: "FIRST_CONTACT", label: "First contact" },
  { type: "INTERESTED", label: "Client interested" },
  { type: "MEETING_SCHEDULED", label: "Meeting scheduled" },
  { type: "PROPOSAL_SENT", label: "Proposal sent" },
  { type: "FOLLOW_UP_COMPLETED", label: "Follow-up completed" },
  { type: "CONVERTED", label: "Deal converted" },
  { type: "LOST", label: "Deal lost" },
  { type: "DO_NOT_CONTACT", label: "Opted out" },
];

function Timeline({ lead }: { lead: LeadData }) {
  const events = [...lead.activities]
    .filter((a) => MILESTONES.some((m) => m.type === a.type))
    .sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
  // Show every milestone once (first occurrence), plus every completed follow-up.
  const seen = new Set<string>();
  const items = events.filter((e) => {
    if (e.type === "FOLLOW_UP_COMPLETED") return true;
    if (seen.has(e.type)) return false;
    seen.add(e.type);
    return true;
  });
  const reached = new Set<string>(items.map((i) => i.type));
  const upcoming = ["LEAD_VERIFIED", "FIRST_CONTACT", "INTERESTED", "MEETING_SCHEDULED", "PROPOSAL_SENT", "CONVERTED"].filter(
    (t) => !reached.has(t) && !reached.has("LOST") && !reached.has("CONVERTED") && !reached.has("DO_NOT_CONTACT"),
  );
  return (
    <ol className="relative space-y-4 border-l border-border pl-5">
      {items.map((e) => (
        <li key={e.id} className="relative">
          <span
            className={cn(
              "absolute -left-[25px] top-1 size-2.5 rounded-full ring-4 ring-surface",
              e.type === "CONVERTED" ? "bg-[var(--success)]" : e.type === "LOST" || e.type === "DO_NOT_CONTACT" ? "bg-danger" : "bg-accent",
            )}
          />
          <p className="text-[13px] font-medium">{MILESTONES.find((m) => m.type === e.type)?.label}</p>
          <p className="text-xs text-fg-3">
            {formatDateTime(e.createdAt)}
            {e.user?.name ? ` · ${e.user.name}` : ""}
          </p>
          {e.description && <p className="mt-0.5 line-clamp-2 text-xs text-fg-2">{e.description}</p>}
        </li>
      ))}
      {upcoming.map((t) => (
        <li key={t} className="relative opacity-50">
          <span className="absolute -left-[24px] top-1 size-2 rounded-full border border-border-strong bg-surface ring-4 ring-surface" />
          <p className="text-[13px]">{MILESTONES.find((m) => m.type === t)?.label}</p>
          <p className="text-xs text-fg-3">Not yet</p>
        </li>
      ))}
    </ol>
  );
}

function BusinessInfo({ lead }: { lead: LeadData }) {
  const b = lead.business;
  const rows: [string, React.ReactNode][] = [
    ["Lead ID", <span key="id" className="font-mono text-xs">{leadNumber(lead.number)}</span>],
    ["Business name", b.name],
    ["Industry", INDUSTRY_CONFIG[b.industry].label],
    ["Category", b.category ?? "—"],
    ["Business size", `${BUSINESS_SIZE_LABELS[b.businessSize]}${b.businessSize !== "UNKNOWN" && lead.leadSource === "google_places" ? " (estimated from review volume)" : ""}`],
    ["Address", b.address ?? "—"],
    ["Area / locality", b.area ?? "—"],
    ["City", b.city ?? "—"],
    ["State", b.state ?? "—"],
    ["Country", b.country ?? "—"],
    ["Pincode", b.pincode ?? "—"],
    ["Coordinates", b.latitude != null ? `${b.latitude.toFixed(5)}, ${b.longitude?.toFixed(5)}` : "—"],
    [
      "Google Maps",
      <a key="gm" href={b.googleMapsUrl ?? mapsSearchUrl(b)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">
        {b.googleMapsUrl ? "Open in Maps" : "Search on Google Maps"} <ExternalLink className="size-3" />
      </a>,
    ],
    ["Google rating", b.rating != null ? `${b.rating.toFixed(1)} / 5` : "—"],
    ["Total reviews", b.reviewCount != null ? formatNumber(b.reviewCount) : "—"],
    ["Opening status", b.openingStatus ?? "Not available"],
    ["Business phone", b.normalizedPhone ? formatPhone(b.normalizedPhone) : "Not available"],
    ["Business email", b.email ?? "Not available"],
    ["Created", formatDateTime(lead.createdAt)],
    ["Last contacted", lead.lastContactedAt ? formatDateTime(lead.lastContactedAt) : "Never"],
  ];
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_420px]">
      <Card>
        <CardHeader title="Business information" />
        <dl className="grid border-t border-border sm:grid-cols-2">
          {rows.map(([k, v]) => (
            <div key={k} className="border-b border-border px-4 py-2.5 text-[13px] sm:odd:border-r">
              <dt className="text-xs text-fg-3">{k}</dt>
              <dd className="mt-0.5 break-words">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <Card>
        <CardHeader title="Sources" description="Every place this record's data came from" />
        <ul className="divide-y divide-border border-t border-border">
          {b.sources.map((s) => (
            <li key={s.id} className="px-4 py-2.5 text-[13px]">
              <div className="flex items-center justify-between gap-2">
                <Badge tone="slate">{s.provider}</Badge>
                <span className="text-xs text-fg-3">{formatDateTime(s.discoveredAt)}</span>
              </div>
              {/^https?:/.test(s.sourceUrl) ? (
                <a href={s.sourceUrl} target="_blank" rel="noopener noreferrer" className="mt-1 block truncate text-xs text-accent hover:underline">
                  {s.sourceUrl}
                </a>
              ) : (
                <p className="mt-1 truncate text-xs text-fg-3">{s.sourceUrl}</p>
              )}
              {s.jobId && (
                <Link href={`/discover/jobs/${s.jobId}`} className="text-xs text-fg-3 hover:text-fg">
                  From discovery job →
                </Link>
              )}
            </li>
          ))}
          {b.sources.length === 0 && <li className="px-4 py-4 text-[13px] text-fg-3">No source recorded.</li>}
        </ul>
        <p className="px-4 py-2 text-xs text-fg-3">Last updated {timeAgo(lead.updatedAt)} · created {formatDate(lead.createdAt)}</p>
      </Card>
    </div>
  );
}
