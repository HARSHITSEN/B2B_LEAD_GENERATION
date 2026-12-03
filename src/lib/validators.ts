import { z } from "zod";
import {
  BUSINESS_SIZES,
  FOLLOW_UP_CHANNELS,
  FOLLOW_UP_STATUSES,
  INDUSTRIES,
  LEAD_STATUSES,
  MEETING_STATUSES,
  OPPORTUNITY_STATUSES,
  PRIORITIES,
  PROPOSAL_STATUSES,
  SERVICES,
  WEBSITE_STATUSES,
} from "./constants";
import { isValidEmail, isValidPhone } from "./normalize";

const optStr = (max = 500) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v === "" || v == null ? null : v));

const optPhone = optStr(40).refine((v) => !v || isValidPhone(v), "Enter a valid phone number");
const optEmail = optStr(200).refine((v) => !v || isValidEmail(v), "Enter a valid email address");
const optUrl = optStr(500).refine((v) => !v || /^(https?:\/\/)?[^\s.]+\.[^\s]{2,}$/i.test(v), "Enter a valid URL");
const optDate = z
  .union([z.string(), z.date()])
  .optional()
  .nullable()
  .transform((v, ctx) => {
    if (v === "" || v == null) return null;
    const d = v instanceof Date ? v : new Date(v);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: "custom", message: "Invalid date" });
      return z.NEVER;
    }
    return d;
  });
const reqDate = z.union([z.string().min(1, "Required"), z.date()]).transform((v, ctx) => {
  const d = v instanceof Date ? v : new Date(v);
  if (Number.isNaN(d.getTime())) {
    ctx.addIssue({ code: "custom", message: "Invalid date" });
    return z.NEVER;
  }
  return d;
});
const optMoney = z
  .union([z.number(), z.string()])
  .optional()
  .nullable()
  .transform((v, ctx) => {
    if (v === "" || v == null) return null;
    const n = typeof v === "number" ? v : Number(String(v).replace(/[,₹\s]/g, ""));
    if (!Number.isFinite(n) || n < 0) {
      ctx.addIssue({ code: "custom", message: "Enter a valid amount" });
      return z.NEVER;
    }
    return Math.round(n);
  });

// ── Discovery ──
export const discoverySchema = z.object({
  name: z.string().trim().max(120).optional(),
  industries: z.array(z.enum(INDUSTRIES)).min(1, "Select at least one industry"),
  businessTypes: z.array(z.string().max(80)).default([]),
  country: z.string().trim().min(1).default("India"),
  state: z.string().trim().max(80).optional().default(""),
  cities: z.array(z.string().trim().min(1).max(80)).min(1, "Enter at least one city").max(25),
  area: z.string().trim().max(120).optional().default(""),
  keywords: z.array(z.string().trim().min(1).max(60)).max(10).default([]),
  /** Extra free-form queries, each run per city, e.g. "maternity hospital". */
  customQueries: z.array(z.string().trim().min(2).max(120)).max(10).default([]),
  minRating: z.number().min(0).max(5).optional().nullable(),
  minReviews: z.number().int().min(0).optional().nullable(),
  /** Hotels only: minimum official star class (1–5), as recorded by the source. */
  minHotelStars: z.number().int().min(1).max(5).optional().nullable(),
  websiteFilter: z.enum(["any", "no_website", "has_website"]).default("any"),
  phoneRequired: z.boolean().default(false),
  businessSize: z.enum(["any", ...BUSINESS_SIZES.filter((s) => s !== "UNKNOWN")]).default("any"),
  minPriority: z.enum(["any", "MEDIUM", "HIGH"]).default("any"),
  maxLeads: z.number().int().min(1).max(2000).default(100),
  operationalOnly: z.boolean().default(true),
});
export type DiscoveryParams = z.infer<typeof discoverySchema>;

// ── Leads ──
export const leadCreateSchema = z.object({
  name: z.string().trim().min(2, "Business name is required").max(200),
  industry: z.enum(INDUSTRIES),
  category: optStr(120),
  websiteUrl: optUrl,
  phone: optPhone,
  email: optEmail,
  address: optStr(500),
  area: optStr(120),
  city: z.string().trim().min(1, "City is required").max(80),
  state: optStr(80),
  country: z.string().trim().default("India"),
  pincode: optStr(12),
  googleMapsUrl: optUrl,
  rating: z.number().min(0).max(5).optional().nullable(),
  reviewCount: z.number().int().min(0).optional().nullable(),
  businessSize: z.enum(BUSINESS_SIZES).default("UNKNOWN"),
  status: z.enum(LEAD_STATUSES).default("NEW_LEAD"),
  priority: z.enum(PRIORITIES).default("MEDIUM"),
  estimatedBudget: optMoney,
  interestedServices: z.array(z.enum(SERVICES)).default([]),
  assignedEmployeeId: optStr(40),
  nextFollowUpAt: optDate,
  leadSource: optStr(80),
  sourceUrl: optUrl,
  contactName: optStr(120),
  contactDesignation: optStr(120),
  contactPhone: optPhone,
  contactEmail: optEmail,
  notes: optStr(5000),
});
export type LeadCreateInput = z.input<typeof leadCreateSchema>;

export const leadUpdateSchema = leadCreateSchema
  .omit({ contactName: true, contactDesignation: true, contactPhone: true, contactEmail: true, notes: true })
  .partial()
  .extend({
    websiteStatus: z.enum(WEBSITE_STATUSES).optional(),
    lostReason: optStr(500),
  });

export const leadStatusSchema = z.object({
  status: z.enum(LEAD_STATUSES),
  reason: optStr(500),
});

export const bulkActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("assign"), ids: z.array(z.string()).min(1).max(1000), employeeId: z.string().nullable() }),
  z.object({ action: z.literal("status"), ids: z.array(z.string()).min(1).max(1000), status: z.enum(LEAD_STATUSES) }),
  z.object({ action: z.literal("delete"), ids: z.array(z.string()).min(1).max(1000), confirm: z.literal(true) }),
  z.object({ action: z.literal("analyze"), ids: z.array(z.string()).min(1).max(500) }),
]);

// ── Contacts ──
export const contactSchema = z
  .object({
    role: z.enum(["BUSINESS_RECEPTION", "DECISION_MAKER", "GENERAL"]),
    name: optStr(120),
    designation: optStr(120),
    phone: optPhone,
    isBusinessLine: z.boolean().default(true),
    phoneVerification: z.enum(["VERIFIED", "UNVERIFIED", "UNAVAILABLE"]).default("UNVERIFIED"),
    email: optEmail,
    emailVerification: z.enum(["VERIFIED", "UNVERIFIED", "UNAVAILABLE"]).default("UNVERIFIED"),
    linkedinUrl: optUrl,
    profileUrl: optUrl,
    sourceUrl: optUrl,
    source: z.string().trim().max(80).default("manual"),
    confidence: z.number().int().min(0).max(100).default(70),
    isPrimary: z.boolean().default(false),
  })
  .refine((c) => c.name || c.phone || c.email || c.linkedinUrl, { message: "Provide at least a name, phone, email or LinkedIn URL" });

// ── Follow-ups ──
export const followUpCreateSchema = z.object({
  leadId: z.string().min(1),
  scheduledAt: reqDate,
  contactPerson: optStr(120),
  channel: z.enum(FOLLOW_UP_CHANNELS),
  summary: optStr(5000),
  assignedEmployeeId: optStr(40),
});

export const followUpCompleteSchema = z.object({
  status: z.enum(FOLLOW_UP_STATUSES).refine((s) => s !== "PENDING", "Choose an outcome"),
  summary: optStr(5000),
  clientResponse: optStr(2000),
  leadStatus: z.enum(LEAD_STATUSES).optional().nullable(),
  next: z
    .object({
      scheduledAt: reqDate,
      channel: z.enum(FOLLOW_UP_CHANNELS),
      contactPerson: optStr(120),
      summary: optStr(2000),
    })
    .optional()
    .nullable(),
});

// ── Meetings ──
export const meetingSchema = z.object({
  leadId: z.string().min(1),
  title: z.string().trim().min(2).max(200),
  scheduledAt: reqDate,
  durationMinutes: z.number().int().min(5).max(600).default(30),
  location: optStr(300),
  attendees: optStr(500),
  agenda: optStr(3000),
  outcome: optStr(3000),
  status: z.enum(MEETING_STATUSES).default("SCHEDULED"),
  assignedEmployeeId: optStr(40),
});

// ── Opportunities & proposals ──
export const opportunitySchema = z.object({
  leadId: z.string().min(1),
  projectName: z.string().trim().min(2).max(200),
  serviceType: z.enum(SERVICES),
  estimatedBudget: optMoney,
  quotedAmount: optMoney,
  finalDealAmount: optMoney,
  status: z.enum(OPPORTUNITY_STATUSES).default("IDENTIFIED"),
  proposalDate: optDate,
  expectedCloseDate: optDate,
  notes: optStr(5000),
});

export const proposalSchema = z.object({
  leadId: z.string().min(1),
  opportunityId: optStr(40),
  title: z.string().trim().min(2).max(200),
  amount: optMoney,
  status: z.enum(PROPOSAL_STATUSES).default("DRAFT"),
  sentAt: optDate,
  validUntil: optDate,
  documentUrl: optUrl,
  notes: optStr(5000),
});

export const noteSchema = z.object({ content: z.string().trim().min(1, "Note cannot be empty").max(10000) });

// ── Website manual verification ──
export const websiteManualSchema = z.object({
  websiteUrl: optUrl,
  status: z.enum(WEBSITE_STATUSES),
  mobileResponsive: z.enum(["YES", "NO", "UNKNOWN"]).default("UNKNOWN"),
  ssl: z.enum(["YES", "NO", "UNKNOWN"]).default("UNKNOWN"),
  hasOnlineBooking: z.enum(["YES", "NO", "UNKNOWN"]).default("UNKNOWN"),
  hasMobileApp: z.enum(["YES", "NO", "UNKNOWN"]).default("UNKNOWN"),
  notes: optStr(2000),
});

// ── People ──
export const employeeSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().refine(isValidEmail, "Enter a valid email"),
  phone: optPhone,
  designation: optStr(120),
  isActive: z.boolean().default(true),
});

export const userCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().refine(isValidEmail, "Enter a valid email"),
  password: z.string().min(10, "Use at least 10 characters").max(200),
  role: z.enum(["SUPER_ADMIN", "ADMIN", "SALES_MANAGER", "SALES_EXECUTIVE"]),
  createEmployee: z.boolean().default(true),
});
export const userUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  role: z.enum(["SUPER_ADMIN", "ADMIN", "SALES_MANAGER", "SALES_EXECUTIVE"]).optional(),
  isActive: z.boolean().optional(),
  password: z.string().min(10).max(200).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(3),
  password: z.string().min(1),
});
