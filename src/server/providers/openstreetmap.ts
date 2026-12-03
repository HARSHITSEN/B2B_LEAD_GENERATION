// OpenStreetMapProvider — free discovery source, no API key.
// Location lookup: Nominatim (https://operations.osmfoundation.org/policies/nominatim/ — max 1 request/second,
// identifying User-Agent). Business search: Overpass API (https://wiki.openstreetmap.org/wiki/Overpass_API —
// public instance, fair use). Data © OpenStreetMap contributors, available under the ODbL.
// OSM has no ratings or review counts; phone and website are present only when a mapper added them.
import { CRAWLER_UA } from "../env";
import { ensureOk, ProviderError, throttle, tracked, type ProviderInfo } from "./base";
import type { DiscoveredBusiness, DiscoveryPage, DiscoveryQuery } from "./types";

const NOMINATIM = "https://nominatim.openstreetmap.org/search";
const OVERPASS = "https://overpass-api.de/api/interpreter";
const MAX_RESULTS = 100;

export const openStreetMapInfo: ProviderInfo = {
  key: "openstreetmap",
  name: "OpenStreetMap (free)",
  kind: "discovery",
  description:
    "Free discovery source, no API key. Finds businesses mapped on OpenStreetMap by category and location (Nominatim + Overpass API). Used when Google Places is not configured. Has no ratings or reviews; phone and website only where mappers added them. Data © OpenStreetMap contributors (ODbL).",
  envVars: [],
  docsUrl: "https://wiki.openstreetmap.org/wiki/Overpass_API",
  isConfigured: () => true,
};

/** One Overpass selector: tag filters, optionally restricted to names matching a pattern. */
interface Selector {
  tags: string[]; // e.g. ['"amenity"="hospital"'] or ['"amenity"~"^(hospital|clinic)$"']
  name?: string; // case-insensitive regex on the name
}

const t = (k: string, v: string) => (v.includes("|") ? `"${k}"~"^(${v})$"` : `"${k}"="${v}"`);
const POI_KEYS = ["amenity", "shop", "office", "healthcare", "tourism", "leisure", "craft", "industrial"];

// Business type → OSM tagging. Types without a dedicated tag narrow by name.
const TYPE_SELECTORS: Record<string, Selector[]> = {
  // Hospitals
  "Multi-speciality hospital": [{ tags: [t("amenity", "hospital")] }, { tags: [t("healthcare", "hospital")] }],
  "Private hospital": [{ tags: [t("amenity", "hospital")] }, { tags: [t("healthcare", "hospital")] }],
  "Specialty hospital": [{ tags: [t("amenity", "hospital")] }, { tags: [t("healthcare", "hospital")] }],
  "Nursing home": [{ tags: [t("amenity", "hospital|clinic")], name: "nursing home" }, { tags: [t("amenity", "nursing_home")] }],
  "Eye hospital": [
    { tags: [t("amenity", "hospital|clinic")], name: "eye|netra|vision|ophthalm" },
    { tags: [t("healthcare:speciality", "ophthalmology")] },
  ],
  "Dental hospital": [{ tags: [t("amenity", "dentist")] }, { tags: [t("healthcare", "dentist")] }],
  "Healthcare centre": [{ tags: [t("amenity", "clinic|doctors")] }, { tags: [t("healthcare", "clinic|centre")] }],
  // Hotels
  "Luxury hotel": [{ tags: [t("tourism", "hotel")] }],
  "Premium hotel": [{ tags: [t("tourism", "hotel")] }],
  "Business hotel": [{ tags: [t("tourism", "hotel")] }],
  "Independent hotel": [{ tags: [t("tourism", "hotel|guest_house|motel")] }],
  "Boutique hotel": [{ tags: [t("tourism", "hotel|guest_house")] }],
  "Wedding hotel": [{ tags: [t("tourism", "hotel")] }, { tags: [t("amenity", "events_venue")] }],
  Resort: [{ tags: [t("tourism", "resort")] }, { tags: [t("leisure", "resort")] }],
  // Schools
  "Private school": [{ tags: [t("amenity", "school")] }],
  "International school": [{ tags: [t("amenity", "school")], name: "international|global|world" }],
  "CBSE school": [{ tags: [t("amenity", "school")] }],
  "ICSE school": [{ tags: [t("amenity", "school")] }],
  "Boarding school": [{ tags: [t("amenity", "school")], name: "boarding|residential" }],
  College: [{ tags: [t("amenity", "college|university")] }],
  "Coaching institute": [
    { tags: [t("amenity", "prep_school|training|language_school")] },
    { tags: [t("office", "educational_institution|tutoring")] },
    { tags: [`"amenity"`], name: "coaching|classes|tutorial|academy" },
  ],
  // Gyms
  "Premium gym": [{ tags: [t("leisure", "fitness_centre")] }],
  "Fitness chain": [{ tags: [t("leisure", "fitness_centre")] }],
  "Fitness studio": [{ tags: [t("leisure", "fitness_centre|sports_centre")] }],
  "Personal training studio": [{ tags: [t("leisure", "fitness_centre")] }],
  "CrossFit centre": [{ tags: [t("sport", "crossfit")] }, { tags: [t("leisure", "fitness_centre")], name: "crossfit" }],
  "Yoga studio": [{ tags: [t("sport", "yoga")] }, { tags: [`"leisure"`], name: "yoga" }],
  // Diagnostic labs
  "Pathology laboratory": [{ tags: [t("healthcare", "laboratory")] }, { tags: [t("amenity", "clinic|doctors")], name: "patholog|lab" }],
  "Diagnostic centre": [{ tags: [t("healthcare", "laboratory")] }, { tags: [t("amenity", "clinic|doctors|hospital")], name: "diagnostic" }],
  "MRI centre": [{ tags: [`"healthcare"`], name: "mri|imaging|scan" }, { tags: [`"amenity"`], name: "mri|imaging" }],
  "CT scan centre": [{ tags: [`"healthcare"`], name: "ct scan|scan|imaging" }, { tags: [`"amenity"`], name: "ct scan|scans" }],
  "Medical testing laboratory": [{ tags: [t("healthcare", "laboratory")] }],
  // Inventory businesses
  "Wholesale distributor": [{ tags: [t("shop", "wholesale")] }, { tags: [t("office", "company")], name: "distribut|wholesale|traders|agencies" }],
  "Manufacturing company": [
    { tags: [t("man_made", "works")] },
    { tags: [t("office", "company")], name: "industries|manufactur|udyog|works" },
  ],
  "Retail chain": [{ tags: [t("shop", "supermarket|department_store|mall|electronics|furniture")] }],
  Warehouse: [{ tags: [t("industrial", "warehouse")] }, { tags: [t("building", "warehouse")] }],
  "Industrial supplier": [{ tags: [t("shop", "trade|hardware|doityourself")] }],
  // Event planners
  "Wedding planner": [{ tags: [`"office"`], name: "wedding|shaadi|vivah" }, { tags: [`"shop"`], name: "wedding planner|wedding planning" }],
  "Corporate event planner": [{ tags: [`"office"`], name: "event" }],
  "Event management company": [{ tags: [t("office", "event_management")] }, { tags: [`"office"`], name: "event" }, { tags: [`"shop"`], name: "event" }],
  "Exhibition organiser": [{ tags: [`"office"`], name: "exhibition|expo" }],
  "Luxury event planner": [{ tags: [`"office"`], name: "event|wedding" }],
  "Party organiser": [{ tags: [t("shop", "party")] }, { tags: [`"office"`], name: "party|event" }],
};

/** Make free text safe inside an Overpass regex string: anything but letters, digits and spaces matches any char. */
function escapeRegex(s: string) {
  return s.replace(/[^\p{L}\p{N} ]/gu, ".");
}

/** Free-text searches (custom queries, unmapped types) match the name on any business-like POI. */
function selectorsFor(q: DiscoveryQuery): Selector[] {
  const mapped = TYPE_SELECTORS[q.businessType];
  const name = escapeRegex(q.businessType.trim());
  const base = mapped ?? POI_KEYS.map((k) => ({ tags: [`"${k}"`], name }));
  if (q.industry !== "HOTEL" || !q.minHotelStars) return base;
  // OSM "stars" tag holds the official class, e.g. "4" or "3S" (superior). Keep classes ≥ the minimum.
  const stars = `"stars"~"^[${q.minHotelStars}-5]"`;
  return base.map((s) => ({ ...s, tags: [...s.tags, stars] }));
}

/** Parse the OSM stars tag ("4", "3S", "4.5") into a whole star class, or undefined. */
export function parseStars(v?: string): number | undefined {
  const n = v ? parseInt(v, 10) : NaN;
  return n >= 1 && n <= 7 ? Math.min(n, 5) : undefined;
}

// ── Location lookup (Nominatim), cached per process ──
type BBox = [south: number, west: number, north: number, east: number];
const geocodeCache = new Map<string, BBox>();

async function geocode(q: DiscoveryQuery): Promise<{ bbox: BBox; label: string }> {
  const parts = [q.area, q.city, q.state, q.country].filter(Boolean) as string[];
  const label = parts.join(", ");
  const cached = geocodeCache.get(label.toLowerCase());
  if (cached) return { bbox: cached, label };

  const url = new URL(NOMINATIM);
  url.searchParams.set("q", label);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", "1");
  if (q.country.toLowerCase() === "india") url.searchParams.set("countrycodes", "in");

  const rows = await tracked(
    openStreetMapInfo,
    async () => {
      await throttle("nominatim", 1100); // usage policy: at most 1 request per second
      const res = await fetch(url, { headers: { "User-Agent": CRAWLER_UA, "Accept-Language": "en" } });
      await ensureOk(res, "OpenStreetMap Nominatim");
      return (await res.json()) as Array<{ boundingbox: [string, string, string, string]; display_name: string }>;
    },
    { geocode: label },
  );
  if (!rows.length) throw new ProviderError(`OpenStreetMap could not find the location "${label}". Check the city/area spelling.`, false);
  const [s, n, w, e] = rows[0].boundingbox.map(Number);
  const bbox: BBox = [s, w, n, e];
  geocodeCache.set(label.toLowerCase(), bbox);
  return { bbox, label };
}

interface OsmElement {
  type: "node" | "way" | "relation";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

function buildOverpass(selectors: Selector[], bbox: BBox) {
  const box = bbox.join(",");
  const stmts = selectors.map((s) => {
    const name = s.name ? `["name"~"${s.name}",i]` : `["name"]`;
    return `  nwr${s.tags.map((x) => `[${x}]`).join("")}${name}(${box});`;
  });
  return `[out:json][timeout:60];\n(\n${stmts.join("\n")}\n);\nout center tags ${MAX_RESULTS};`;
}

const firstValue = (v?: string) => v?.split(";")[0]?.trim() || undefined;
const humanize = (v: string) => v.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

function toBusiness(el: OsmElement, q: DiscoveryQuery): DiscoveredBusiness | null {
  const tg = el.tags ?? {};
  if (!tg.name) return null;
  const street = [tg["addr:housenumber"], tg["addr:street"]].filter(Boolean).join(" ");
  const area = tg["addr:suburb"] ?? tg["addr:neighbourhood"] ?? tg["addr:quarter"];
  const city = tg["addr:city"] ?? q.city;
  const address = tg["addr:full"] ?? ([street, area, tg["addr:city"], tg["addr:postcode"]].filter(Boolean).join(", ") || undefined);
  const catKey = ["healthcare", "amenity", "tourism", "leisure", "shop", "office", "craft", "industrial", "man_made"].find((k) => tg[k] && tg[k] !== "yes");
  const ref = `${el.type}/${el.id}`;
  const hotelStars = tg.tourism ? parseStars(tg.stars) : undefined;
  const category = catKey ? humanize(tg[catKey]) : undefined;
  return {
    provider: openStreetMapInfo.key,
    externalId: ref,
    sourceUrl: `https://www.openstreetmap.org/${ref}`,
    name: tg.name,
    category: category && hotelStars ? `${category} · ${hotelStars}-star` : category,
    hotelStars,
    types: catKey ? [`${catKey}=${tg[catKey]}`] : undefined,
    address,
    area,
    city,
    state: tg["addr:state"] ?? q.state,
    country: q.country,
    pincode: tg["addr:postcode"],
    latitude: el.lat ?? el.center?.lat,
    longitude: el.lon ?? el.center?.lon,
    // Only the listing's own business contact tags — never personal fields.
    phone: firstValue(tg.phone ?? tg["contact:phone"]),
    website: firstValue(tg.website ?? tg["contact:website"] ?? tg.url),
    openingStatus: tg["disused"] === "yes" || tg["abandoned"] === "yes" ? "Permanently closed" : undefined,
    raw: { type: el.type, id: el.id, tags: tg },
  };
}

export async function searchOpenStreetMap(q: DiscoveryQuery): Promise<DiscoveryPage> {
  const { bbox, label } = await geocode(q);
  const selectors = selectorsFor(q);
  const query = buildOverpass(selectors, bbox);
  const queryText = `OpenStreetMap: ${q.businessType}${q.industry === "HOTEL" && q.minHotelStars ? ` (${q.minHotelStars}-star and above)` : ""} in ${label}`;

  const data = await tracked(
    openStreetMapInfo,
    async () => {
      await throttle("overpass", 2000);
      const res = await fetch(OVERPASS, {
        method: "POST",
        headers: { "User-Agent": CRAWLER_UA, "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ data: query }),
      });
      await ensureOk(res, "OpenStreetMap Overpass");
      return (await res.json()) as { elements?: OsmElement[]; remark?: string };
    },
    { queryText },
  );
  if (data.remark && /error|timed out/i.test(data.remark)) throw new ProviderError(`Overpass: ${data.remark.slice(0, 300)}`, true);

  const seen = new Set<string>();
  const results: DiscoveredBusiness[] = [];
  for (const el of data.elements ?? []) {
    const b = toBusiness(el, q);
    if (b && !seen.has(b.externalId!)) {
      seen.add(b.externalId!);
      results.push(b);
    }
  }
  return { results, queryText };
}
