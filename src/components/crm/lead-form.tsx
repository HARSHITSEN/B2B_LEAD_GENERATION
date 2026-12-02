"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Callout } from "@/components/ui/feedback";
import { api, ApiError } from "@/lib/api-client";
import { leadCreateSchema } from "@/lib/validators";
import {
  BUSINESS_SIZES, BUSINESS_SIZE_LABELS, INDIAN_STATES, INDUSTRIES, INDUSTRY_CONFIG, LEAD_STATUSES, LEAD_STATUS_META, PRIORITIES, PRIORITY_META,
  SERVICES, SERVICE_LABELS, WEBSITE_STATUSES, WEBSITE_STATUS_META,
} from "@/lib/constants";
import { cn, toLocalInput } from "@/lib/utils";
import type { EmployeeOption } from "./dialogs";

// Form-level schema: string inputs for numbers, converted on submit.
const formSchema = z.object({
  name: z.string().trim().min(2, "Business name is required"),
  industry: z.enum(INDUSTRIES),
  category: z.string().optional(),
  websiteUrl: z.string().optional(),
  websiteStatus: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
  address: z.string().optional(),
  area: z.string().optional(),
  city: z.string().trim().min(1, "City is required"),
  state: z.string().optional(),
  country: z.string().optional(),
  pincode: z.string().optional(),
  googleMapsUrl: z.string().optional(),
  rating: z.string().optional(),
  reviewCount: z.string().optional(),
  businessSize: z.enum(BUSINESS_SIZES),
  status: z.enum(LEAD_STATUSES),
  priority: z.enum(PRIORITIES),
  estimatedBudget: z.string().optional(),
  interestedServices: z.array(z.enum(SERVICES)),
  assignedEmployeeId: z.string().optional(),
  nextFollowUpAt: z.string().optional(),
  leadSource: z.string().optional(),
  sourceUrl: z.string().optional(),
  contactName: z.string().optional(),
  contactDesignation: z.string().optional(),
  contactPhone: z.string().optional(),
  contactEmail: z.string().optional(),
  notes: z.string().optional(),
});
type FormValues = z.infer<typeof formSchema>;

export interface LeadFormInitial extends Partial<FormValues> {
  id?: string;
}

const num = (v?: string) => (v == null || v.trim() === "" ? null : Number(v));

export function LeadForm({ employees, initial, mode, onDone }: { employees: EmployeeOption[]; initial?: LeadFormInitial; mode: "create" | "edit"; onDone?: () => void }) {
  const router = useRouter();
  const [duplicate, setDuplicate] = React.useState<{ leadId?: string; reason?: string } | null>(null);
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      industry: "HOSPITAL",
      businessSize: "UNKNOWN",
      status: "NEW_LEAD",
      priority: "MEDIUM",
      country: "India",
      interestedServices: [],
      ...initial,
    },
  });
  const services = watch("interestedServices");
  const industry = watch("industry");

  const submit = async (values: FormValues, allowDuplicate = false) => {
    const payload = {
      ...values,
      rating: num(values.rating),
      reviewCount: num(values.reviewCount),
      estimatedBudget: values.estimatedBudget?.trim() ? values.estimatedBudget : null,
      nextFollowUpAt: values.nextFollowUpAt ? new Date(values.nextFollowUpAt).toISOString() : null,
      assignedEmployeeId: values.assignedEmployeeId || null,
      websiteStatus: values.websiteStatus || undefined,
    };
    // Validate with the same server schema for instant field errors.
    const check = leadCreateSchema.safeParse(payload);
    if (!check.success) {
      for (const issue of check.error.issues) setError(issue.path[0] as keyof FormValues, { message: issue.message });
      return;
    }
    try {
      if (mode === "create") {
        const r = await api<{ id: string }>(`/api/leads${allowDuplicate ? "?allowDuplicate=1" : ""}`, { body: payload });
        toast.success("Lead created");
        router.push(`/leads/${r.id}`);
      } else {
        const { contactName: _a, contactDesignation: _b, contactPhone: _c, contactEmail: _d, notes: _e, ...rest } = payload;
        await api(`/api/leads/${initial!.id}`, { method: "PATCH", body: rest });
        toast.success("Lead updated");
        router.refresh();
        onDone?.();
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && mode === "create") {
        setDuplicate((e.details as { leadId?: string; reason?: string }) ?? {});
        return;
      }
      if (e instanceof ApiError && Array.isArray(e.details)) {
        for (const d of e.details as { path: string; message: string }[]) setError(d.path as keyof FormValues, { message: d.message });
      }
      toast.error((e as Error).message);
    }
  };

  const err = (k: keyof FormValues) => errors[k]?.message as string | undefined;

  return (
    <form onSubmit={handleSubmit((v) => submit(v))} className="space-y-6">
      {duplicate && (
        <Callout tone="warning" title="This business may already exist">
          A matching record was found ({duplicate.reason?.replace("_", " + ") ?? "same identity"}).{" "}
          {duplicate.leadId && (
            <a href={`/leads/${duplicate.leadId}`} className="font-medium underline">
              Open existing lead
            </a>
          )}{" "}
          or{" "}
          <button type="button" className="font-medium underline" onClick={handleSubmit((v) => submit(v, true))}>
            create anyway
          </button>
          .
        </Callout>
      )}
      <Section title="Business">
        <Field label="Business name *" error={err("name")} className="sm:col-span-2">
          <Input {...register("name")} aria-invalid={!!errors.name} />
        </Field>
        <Field label="Industry *">
          <Select {...register("industry")}>
            {INDUSTRIES.map((i) => (
              <option key={i} value={i}>
                {INDUSTRY_CONFIG[i].label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Business category" hint={`e.g. ${INDUSTRY_CONFIG[industry].businessTypes[0]}`}>
          <Input {...register("category")} list="category-options" />
          <datalist id="category-options">
            {INDUSTRY_CONFIG[industry].businessTypes.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </Field>
        <Field label="Business phone" error={err("phone")}>
          <Input {...register("phone")} placeholder="+91 …" />
        </Field>
        <Field label="Business email" error={err("email")}>
          <Input type="email" {...register("email")} />
        </Field>
        <Field label="Website URL" error={err("websiteUrl")}>
          <Input {...register("websiteUrl")} placeholder="https://" />
        </Field>
        {mode === "edit" && (
          <Field label="Website status" hint="Manual setting is recorded as a verified analysis">
            <Select {...register("websiteStatus")}>
              {WEBSITE_STATUSES.map((w) => (
                <option key={w} value={w}>
                  {WEBSITE_STATUS_META[w].label}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Business size">
          <Select {...register("businessSize")}>
            {BUSINESS_SIZES.map((s) => (
              <option key={s} value={s}>
                {BUSINESS_SIZE_LABELS[s]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Google rating" error={err("rating")}>
          <Input type="number" step="0.1" min="0" max="5" {...register("rating")} />
        </Field>
        <Field label="Review count" error={err("reviewCount")}>
          <Input type="number" min="0" {...register("reviewCount")} />
        </Field>
      </Section>

      <Section title="Location">
        <Field label="Address" className="sm:col-span-2">
          <Input {...register("address")} />
        </Field>
        <Field label="Area / locality">
          <Input {...register("area")} />
        </Field>
        <Field label="City *" error={err("city")}>
          <Input {...register("city")} aria-invalid={!!errors.city} />
        </Field>
        <Field label="State">
          <Input {...register("state")} list="state-options" />
          <datalist id="state-options">
            {INDIAN_STATES.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </Field>
        <Field label="Pincode">
          <Input {...register("pincode")} />
        </Field>
        <Field label="Country">
          <Input {...register("country")} />
        </Field>
        <Field label="Google Maps URL" error={err("googleMapsUrl")}>
          <Input {...register("googleMapsUrl")} />
        </Field>
      </Section>

      <Section title="Sales">
        <Field label="Status">
          <Select {...register("status")}>
            {LEAD_STATUSES.map((s) => (
              <option key={s} value={s}>
                {LEAD_STATUS_META[s].label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Priority">
          <Select {...register("priority")}>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {PRIORITY_META[p].label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Estimated project budget (₹)" error={err("estimatedBudget")}>
          <Input inputMode="numeric" {...register("estimatedBudget")} placeholder="e.g. 150000" />
        </Field>
        <Field label="Assigned employee">
          <Select {...register("assignedEmployeeId")}>
            <option value="">Unassigned</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Next follow-up date" hint={mode === "edit" ? "Prefer scheduling a follow-up record from the lead page" : undefined}>
          <Input type="datetime-local" {...register("nextFollowUpAt")} />
        </Field>
        <Field label="Lead source">
          <Input {...register("leadSource")} placeholder="manual, referral, event…" />
        </Field>
        <Field label="Source URL" error={err("sourceUrl")} className="sm:col-span-2">
          <Input {...register("sourceUrl")} placeholder="Where this business information came from" />
        </Field>
        <div className="sm:col-span-2 lg:col-span-4">
          <p className="mb-1.5 text-xs font-medium text-fg-2">Interested services</p>
          <div className="flex flex-wrap gap-1.5">
            {SERVICES.map((s) => {
              const on = services?.includes(s);
              return (
                <button
                  type="button"
                  key={s}
                  onClick={() => setValue("interestedServices", on ? services.filter((x) => x !== s) : [...(services ?? []), s], { shouldDirty: true })}
                  className={cn(
                    "h-7 rounded-md border px-2.5 text-xs transition-colors",
                    on ? "border-accent bg-accent-soft text-accent" : "border-border text-fg-2 hover:border-border-strong",
                  )}
                  aria-pressed={on}
                >
                  {SERVICE_LABELS[s]}
                </button>
              );
            })}
          </div>
        </div>
      </Section>

      {mode === "create" && (
        <Section title="Decision-maker (optional)" description="Only enter details that are publicly listed for business enquiries.">
          <Field label="Name">
            <Input {...register("contactName")} />
          </Field>
          <Field label="Designation">
            <Input {...register("contactDesignation")} />
          </Field>
          <Field label="Professional phone" error={err("contactPhone")}>
            <Input {...register("contactPhone")} />
          </Field>
          <Field label="Professional email" error={err("contactEmail")}>
            <Input {...register("contactEmail")} />
          </Field>
          <Field label="Notes" className="sm:col-span-2 lg:col-span-4">
            <Textarea {...register("notes")} />
          </Field>
        </Section>
      )}

      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button type="button" onClick={() => (onDone ? onDone() : router.back())}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={isSubmitting}>
          {mode === "create" ? "Create lead" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-0.5 text-[13px] font-semibold">{title}</legend>
      {description && <p className="mb-2 text-xs text-fg-3">{description}</p>}
      <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
    </fieldset>
  );
}

export function leadToFormInitial(lead: {
  id: string;
  status: string;
  priority: string;
  estimatedBudget: number | null;
  interestedServices: string[];
  assignedEmployeeId: string | null;
  nextFollowUpAt: string | Date | null;
  leadSource: string | null;
  sourceUrl: string | null;
  business: Record<string, unknown>;
}): LeadFormInitial {
  const b = lead.business as Record<string, string | number | null>;
  const s = (v: unknown) => (v == null ? "" : String(v));
  return {
    id: lead.id,
    name: s(b.name),
    industry: b.industry as FormValues["industry"],
    category: s(b.category),
    websiteUrl: s(b.websiteUrl),
    websiteStatus: s(b.websiteStatus),
    phone: s(b.phone),
    email: s(b.email),
    address: s(b.address),
    area: s(b.area),
    city: s(b.city),
    state: s(b.state),
    country: s(b.country) || "India",
    pincode: s(b.pincode),
    googleMapsUrl: s(b.googleMapsUrl),
    rating: s(b.rating),
    reviewCount: s(b.reviewCount),
    businessSize: (b.businessSize as FormValues["businessSize"]) ?? "UNKNOWN",
    status: lead.status as FormValues["status"],
    priority: lead.priority as FormValues["priority"],
    estimatedBudget: s(lead.estimatedBudget),
    interestedServices: lead.interestedServices as FormValues["interestedServices"],
    assignedEmployeeId: s(lead.assignedEmployeeId),
    nextFollowUpAt: lead.nextFollowUpAt ? toLocalInput(lead.nextFollowUpAt) : "",
    leadSource: s(lead.leadSource),
    sourceUrl: s(lead.sourceUrl),
  };
}
