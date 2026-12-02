// Shared domain constants. Kept free of server-only imports so both client and server can use them.

export const INDUSTRIES = [
  "HOSPITAL",
  "HOTEL",
  "SCHOOL",
  "GYM",
  "DIAGNOSTIC_LAB",
  "INVENTORY",
  "EVENT_PLANNER",
] as const;
export type IndustryKey = (typeof INDUSTRIES)[number];

export interface IndustryConfig {
  key: IndustryKey;
  label: string;
  plural: string;
  slug: string;
  /** Sub-types used to build discovery search queries. */
  businessTypes: string[];
  /** Services Trivora would typically pitch. */
  services: ServiceKey[];
  /** Categories counted as "premium" for scoring purposes (matched against category/type text). */
  premiumKeywords: string[];
  /** Keywords that suggest the business already has online booking. */
  bookingKeywords: string[];
  /** Default estimated project budget in INR used when none is set. */
  defaultBudget: number;
}

export const INDUSTRY_CONFIG: Record<IndustryKey, IndustryConfig> = {
  HOSPITAL: {
    key: "HOSPITAL",
    label: "Hospital",
    plural: "Hospitals",
    slug: "hospitals",
    businessTypes: [
      "Multi-speciality hospital",
      "Private hospital",
      "Nursing home",
      "Specialty hospital",
      "Eye hospital",
      "Dental hospital",
      "Healthcare centre",
    ],
    services: ["WEBSITE_DEVELOPMENT", "HOSPITAL_MANAGEMENT", "MOBILE_APPLICATION", "WEBSITE_REDESIGN"],
    premiumKeywords: ["multi-speciality", "multispeciality", "multi speciality", "super speciality", "specialty", "speciality"],
    bookingKeywords: ["book appointment", "book an appointment", "appointment", "patient portal", "consult online"],
    defaultBudget: 250000,
  },
  HOTEL: {
    key: "HOTEL",
    label: "Hotel",
    plural: "Hotels",
    slug: "hotels",
    businessTypes: [
      "Luxury hotel",
      "Premium hotel",
      "Boutique hotel",
      "Resort",
      "Business hotel",
      "Wedding hotel",
      "Independent hotel",
    ],
    services: ["WEBSITE_DEVELOPMENT", "HOTEL_MANAGEMENT", "MOBILE_APPLICATION", "WEBSITE_REDESIGN"],
    premiumKeywords: ["luxury", "resort", "boutique", "premium", "5 star", "five star", "palace", "spa"],
    bookingKeywords: ["book now", "check availability", "book your stay", "reserve", "booking engine", "check-in"],
    defaultBudget: 200000,
  },
  SCHOOL: {
    key: "SCHOOL",
    label: "School",
    plural: "Schools",
    slug: "schools",
    businessTypes: [
      "Private school",
      "International school",
      "CBSE school",
      "ICSE school",
      "Boarding school",
      "College",
      "Coaching institute",
    ],
    services: ["WEBSITE_DEVELOPMENT", "SCHOOL_MANAGEMENT", "MOBILE_APPLICATION", "WEBSITE_REDESIGN"],
    premiumKeywords: ["international", "boarding", "ib ", "igcse", "global"],
    bookingKeywords: ["apply online", "online admission", "admission form", "enquire now", "parent portal", "fee payment"],
    defaultBudget: 180000,
  },
  GYM: {
    key: "GYM",
    label: "Gym",
    plural: "Gyms",
    slug: "gyms",
    businessTypes: [
      "Premium gym",
      "Fitness studio",
      "CrossFit centre",
      "Yoga studio",
      "Personal training studio",
      "Fitness chain",
    ],
    services: ["WEBSITE_DEVELOPMENT", "GYM_MANAGEMENT", "MOBILE_APPLICATION"],
    premiumKeywords: ["premium", "crossfit", "luxury", "club", "studio"],
    bookingKeywords: ["join now", "book a class", "book trial", "membership plans", "free trial", "class schedule"],
    defaultBudget: 120000,
  },
  DIAGNOSTIC_LAB: {
    key: "DIAGNOSTIC_LAB",
    label: "Diagnostic Lab",
    plural: "Diagnostic Labs",
    slug: "diagnostic-labs",
    businessTypes: [
      "Pathology laboratory",
      "Diagnostic centre",
      "MRI centre",
      "CT scan centre",
      "Medical testing laboratory",
    ],
    services: ["WEBSITE_DEVELOPMENT", "LABORATORY_MANAGEMENT", "MOBILE_APPLICATION"],
    premiumKeywords: ["mri", "ct scan", "imaging", "diagnostic centre", "diagnostics"],
    bookingKeywords: ["book a test", "home collection", "download report", "view report", "book test"],
    defaultBudget: 180000,
  },
  INVENTORY: {
    key: "INVENTORY",
    label: "Inventory Business",
    plural: "Inventory Businesses",
    slug: "inventory-businesses",
    businessTypes: [
      "Wholesale distributor",
      "Manufacturing company",
      "Retail chain",
      "Warehouse",
      "Industrial supplier",
    ],
    services: ["INVENTORY_MANAGEMENT", "CUSTOM_SOFTWARE", "WEBSITE_DEVELOPMENT"],
    premiumKeywords: ["manufacturer", "manufacturing", "distributor", "industries", "pvt ltd", "limited"],
    bookingKeywords: ["request a quote", "get quote", "online order", "dealer login", "catalogue"],
    defaultBudget: 300000,
  },
  EVENT_PLANNER: {
    key: "EVENT_PLANNER",
    label: "Event Planner",
    plural: "Event Planners",
    slug: "event-planners",
    businessTypes: [
      "Wedding planner",
      "Corporate event planner",
      "Event management company",
      "Exhibition organiser",
      "Luxury event planner",
      "Party organiser",
    ],
    services: ["WEBSITE_DEVELOPMENT", "EVENT_MANAGEMENT", "MOBILE_APPLICATION"],
    premiumKeywords: ["luxury", "wedding", "destination", "corporate", "exhibition"],
    bookingKeywords: ["enquire now", "book consultation", "get quote", "plan your event"],
    defaultBudget: 120000,
  },
};

export const industryBySlug = (slug: string) =>
  Object.values(INDUSTRY_CONFIG).find((i) => i.slug === slug);

export const LEAD_STATUSES = [
  "NEW_LEAD",
  "VERIFIED",
  "NOT_CONTACTED",
  "CONTACTED",
  "INTERESTED",
  "MEETING_SCHEDULED",
  "PROPOSAL_SENT",
  "NEGOTIATION",
  "CONVERTED",
  "NOT_INTERESTED",
  "FOLLOW_UP_REQUIRED",
  "LOST",
  "DO_NOT_CONTACT",
] as const;
export type LeadStatusKey = (typeof LEAD_STATUSES)[number];

/** tone maps to a muted badge palette defined in globals.css */
export const LEAD_STATUS_META: Record<LeadStatusKey, { label: string; tone: Tone }> = {
  NEW_LEAD: { label: "New Lead", tone: "slate" },
  VERIFIED: { label: "Verified", tone: "sky" },
  NOT_CONTACTED: { label: "Not Contacted", tone: "zinc" },
  CONTACTED: { label: "Contacted", tone: "blue" },
  INTERESTED: { label: "Interested", tone: "violet" },
  MEETING_SCHEDULED: { label: "Meeting Scheduled", tone: "indigo" },
  PROPOSAL_SENT: { label: "Proposal Sent", tone: "amber" },
  NEGOTIATION: { label: "Negotiation", tone: "orange" },
  CONVERTED: { label: "Converted", tone: "green" },
  NOT_INTERESTED: { label: "Not Interested", tone: "stone" },
  FOLLOW_UP_REQUIRED: { label: "Follow-up Required", tone: "yellow" },
  LOST: { label: "Lost", tone: "red" },
  DO_NOT_CONTACT: { label: "Do Not Contact", tone: "rose" },
};

/** Statuses that count as "active pipeline" for value calculations. */
export const OPEN_PIPELINE_STATUSES: LeadStatusKey[] = [
  "INTERESTED",
  "MEETING_SCHEDULED",
  "PROPOSAL_SENT",
  "NEGOTIATION",
  "FOLLOW_UP_REQUIRED",
];

/** Statuses meaning the lead has been reached at least once. */
export const CONTACTED_STATUSES: LeadStatusKey[] = [
  "CONTACTED",
  "INTERESTED",
  "MEETING_SCHEDULED",
  "PROPOSAL_SENT",
  "NEGOTIATION",
  "CONVERTED",
  "NOT_INTERESTED",
  "FOLLOW_UP_REQUIRED",
  "LOST",
];

export type Tone =
  | "slate"
  | "zinc"
  | "stone"
  | "sky"
  | "blue"
  | "indigo"
  | "violet"
  | "amber"
  | "orange"
  | "yellow"
  | "green"
  | "red"
  | "rose";

export const WEBSITE_STATUSES = [
  "NO_WEBSITE",
  "WEBSITE_UNAVAILABLE",
  "NEEDS_IMPROVEMENT",
  "GOOD_WEBSITE",
  "UNKNOWN",
] as const;
export type WebsiteStatusKey = (typeof WEBSITE_STATUSES)[number];
export const WEBSITE_STATUS_META: Record<WebsiteStatusKey, { label: string; tone: Tone }> = {
  NO_WEBSITE: { label: "No Website", tone: "red" },
  WEBSITE_UNAVAILABLE: { label: "Website Unavailable", tone: "orange" },
  NEEDS_IMPROVEMENT: { label: "Needs Improvement", tone: "amber" },
  GOOD_WEBSITE: { label: "Good Website", tone: "green" },
  UNKNOWN: { label: "Unknown", tone: "zinc" },
};

export const SERVICES = [
  "WEBSITE_DEVELOPMENT",
  "WEBSITE_REDESIGN",
  "MOBILE_APPLICATION",
  "HOSPITAL_MANAGEMENT",
  "HOTEL_MANAGEMENT",
  "SCHOOL_MANAGEMENT",
  "GYM_MANAGEMENT",
  "LABORATORY_MANAGEMENT",
  "INVENTORY_MANAGEMENT",
  "EVENT_MANAGEMENT",
  "CUSTOM_SOFTWARE",
] as const;
export type ServiceKey = (typeof SERVICES)[number];
export const SERVICE_LABELS: Record<ServiceKey, string> = {
  WEBSITE_DEVELOPMENT: "Website Development",
  WEBSITE_REDESIGN: "Website Redesign",
  MOBILE_APPLICATION: "Mobile Application",
  HOSPITAL_MANAGEMENT: "Hospital Management Software",
  HOTEL_MANAGEMENT: "Hotel Management Software",
  SCHOOL_MANAGEMENT: "School Management Software",
  GYM_MANAGEMENT: "Gym Management Application",
  LABORATORY_MANAGEMENT: "Laboratory Management System",
  INVENTORY_MANAGEMENT: "Inventory Management System",
  EVENT_MANAGEMENT: "Event Management Software",
  CUSTOM_SOFTWARE: "Custom Software",
};

export const PRIORITIES = ["HIGH", "MEDIUM", "LOW"] as const;
export type PriorityKey = (typeof PRIORITIES)[number];
export const PRIORITY_META: Record<PriorityKey, { label: string; tone: Tone }> = {
  HIGH: { label: "High", tone: "red" },
  MEDIUM: { label: "Medium", tone: "amber" },
  LOW: { label: "Low", tone: "zinc" },
};

export const BUSINESS_SIZES = ["SMALL", "MEDIUM", "LARGE", "ENTERPRISE", "UNKNOWN"] as const;
export const BUSINESS_SIZE_LABELS: Record<(typeof BUSINESS_SIZES)[number], string> = {
  SMALL: "Small",
  MEDIUM: "Medium",
  LARGE: "Large",
  ENTERPRISE: "Enterprise",
  UNKNOWN: "Unknown",
};

export const FOLLOW_UP_CHANNELS = ["PHONE_CALL", "WHATSAPP", "EMAIL", "LINKEDIN", "IN_PERSON"] as const;
export const FOLLOW_UP_CHANNEL_LABELS: Record<(typeof FOLLOW_UP_CHANNELS)[number], string> = {
  PHONE_CALL: "Phone Call",
  WHATSAPP: "WhatsApp",
  EMAIL: "Email",
  LINKEDIN: "LinkedIn",
  IN_PERSON: "In-Person Meeting",
};

export const FOLLOW_UP_STATUSES = ["PENDING", "COMPLETED", "RESCHEDULED", "CANCELLED"] as const;
export const FOLLOW_UP_STATUS_META: Record<(typeof FOLLOW_UP_STATUSES)[number], { label: string; tone: Tone }> = {
  PENDING: { label: "Pending", tone: "amber" },
  COMPLETED: { label: "Completed", tone: "green" },
  RESCHEDULED: { label: "Rescheduled", tone: "blue" },
  CANCELLED: { label: "Cancelled", tone: "zinc" },
};

export const MEETING_STATUSES = ["SCHEDULED", "COMPLETED", "CANCELLED", "NO_SHOW"] as const;
export const MEETING_STATUS_META: Record<(typeof MEETING_STATUSES)[number], { label: string; tone: Tone }> = {
  SCHEDULED: { label: "Scheduled", tone: "indigo" },
  COMPLETED: { label: "Completed", tone: "green" },
  CANCELLED: { label: "Cancelled", tone: "zinc" },
  NO_SHOW: { label: "No-show", tone: "red" },
};

export const OPPORTUNITY_STATUSES = ["IDENTIFIED", "QUALIFIED", "PROPOSAL", "NEGOTIATION", "WON", "LOST", "ON_HOLD"] as const;
export const OPPORTUNITY_STATUS_META: Record<(typeof OPPORTUNITY_STATUSES)[number], { label: string; tone: Tone }> = {
  IDENTIFIED: { label: "Identified", tone: "slate" },
  QUALIFIED: { label: "Qualified", tone: "sky" },
  PROPOSAL: { label: "Proposal", tone: "amber" },
  NEGOTIATION: { label: "Negotiation", tone: "orange" },
  WON: { label: "Won", tone: "green" },
  LOST: { label: "Lost", tone: "red" },
  ON_HOLD: { label: "On Hold", tone: "zinc" },
};

export const PROPOSAL_STATUSES = ["DRAFT", "SENT", "REVISED", "ACCEPTED", "REJECTED"] as const;
export const PROPOSAL_STATUS_META: Record<(typeof PROPOSAL_STATUSES)[number], { label: string; tone: Tone }> = {
  DRAFT: { label: "Draft", tone: "zinc" },
  SENT: { label: "Sent", tone: "blue" },
  REVISED: { label: "Revised", tone: "amber" },
  ACCEPTED: { label: "Accepted", tone: "green" },
  REJECTED: { label: "Rejected", tone: "red" },
};

export const VERIFICATION_META: Record<"VERIFIED" | "UNVERIFIED" | "UNAVAILABLE", { label: string; tone: Tone }> = {
  VERIFIED: { label: "Verified", tone: "green" },
  UNVERIFIED: { label: "Unverified", tone: "amber" },
  UNAVAILABLE: { label: "Unavailable", tone: "zinc" },
};

export const TRI_STATE_LABELS: Record<"YES" | "NO" | "UNKNOWN", string> = {
  YES: "Yes",
  NO: "No",
  UNKNOWN: "Unknown",
};

export const DECISION_MAKER_DESIGNATIONS = [
  "CEO",
  "Founder",
  "Co-Founder",
  "Owner",
  "Managing Director",
  "Director",
  "General Manager",
  "Hotel Manager",
  "Hospital Administrator",
  "Medical Director",
  "School Principal",
  "Principal",
  "Operations Manager",
  "Marketing Manager",
  "Business Development Manager",
  "Proprietor",
  "Partner",
  "Chairman",
  "Administrator",
];

export const ROLE_LABELS = {
  SUPER_ADMIN: "Super Admin",
  ADMIN: "Admin",
  SALES_MANAGER: "Sales Manager",
  SALES_EXECUTIVE: "Sales Executive",
} as const;
export type RoleKey = keyof typeof ROLE_LABELS;

export const INDIAN_STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana",
  "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur",
  "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana",
  "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal", "Andaman and Nicobar Islands", "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
];

export const leadNumber = (n: number) => `TRV-${String(n).padStart(6, "0")}`;
