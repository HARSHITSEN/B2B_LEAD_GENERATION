// Normalization helpers used for duplicate detection, validation and display.

const NAME_NOISE = /\b(pvt|private|ltd|limited|llp|inc|co|the|and|&)\b/g;

/** Lower-case, strip punctuation and legal suffixes so "The Grand Hotel Pvt. Ltd." ≈ "grand hotel". */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9& ]+/g, " ")
    .replace(NAME_NOISE, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeCity(city?: string | null): string {
  if (!city) return "";
  const c = city.toLowerCase().trim();
  const aliases: Record<string, string> = {
    bombay: "mumbai",
    bangalore: "bengaluru",
    calcutta: "kolkata",
    madras: "chennai",
    gurgaon: "gurugram",
    "new delhi": "delhi",
  };
  return aliases[c] ?? c;
}

/** Identity key: normalized name | city | pincode (pincode optional). */
export function businessIdentityKey(name: string, city?: string | null, pincode?: string | null): string {
  return [normalizeName(name), normalizeCity(city), (pincode ?? "").replace(/\D/g, "")].join("|");
}

/**
 * Normalize an Indian (or international) phone number to digits with country code.
 * Returns null when the input cannot be a valid phone number.
 *  "+91 98765 43210" → "919876543210"; "022-2345 6789" → "912223456789"
 */
export function normalizePhone(raw?: string | null, defaultCountryCode = "91"): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  let digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;
  if (trimmed.startsWith("+")) {
    return digits.length >= 8 && digits.length <= 15 ? digits : null;
  }
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = defaultCountryCode + digits.slice(1);
  else if (digits.length === 10) digits = defaultCountryCode + digits;
  if (digits.length < 8 || digits.length > 15) return null;
  return digits;
}

export function isValidPhone(raw?: string | null): boolean {
  const n = normalizePhone(raw);
  if (!n) return false;
  if (n.startsWith("91")) return n.length === 12; // India: 10 national digits
  return true;
}

export function formatPhone(normalized?: string | null): string {
  if (!normalized) return "";
  if (normalized.startsWith("91") && normalized.length === 12) {
    const n = normalized.slice(2);
    return `+91 ${n.slice(0, 5)} ${n.slice(5)}`;
  }
  return `+${normalized}`;
}

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;
export function isValidEmail(raw?: string | null): boolean {
  return !!raw && EMAIL_RE.test(raw.trim());
}
export function normalizeEmail(raw?: string | null): string | null {
  if (!raw) return null;
  const e = raw.trim().toLowerCase().replace(/^mailto:/, "").split("?")[0];
  return isValidEmail(e) ? e : null;
}

/** Free webmail domains — an address here is likely personal, not a business mailbox. */
export const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com", "yahoo.com", "yahoo.co.in", "hotmail.com", "outlook.com", "live.com", "rediffmail.com",
  "icloud.com", "aol.com", "protonmail.com", "ymail.com",
]);

export function normalizeUrl(raw?: string | null): string | null {
  if (!raw) return null;
  let u = raw.trim();
  if (!u) return null;
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  try {
    const url = new URL(u);
    if (!url.hostname.includes(".")) return null;
    url.hash = "";
    // Drop common tracking params that Google adds to websiteUri
    for (const p of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"]) url.searchParams.delete(p);
    return url.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
}

export function domainOf(raw?: string | null): string | null {
  const u = normalizeUrl(raw);
  if (!u) return null;
  try {
    return new URL(u).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

/** Hosts that are listings/social profiles rather than an official website. */
export const NON_OFFICIAL_HOSTS = [
  "facebook.com", "instagram.com", "twitter.com", "x.com", "linkedin.com", "youtube.com", "justdial.com",
  "indiamart.com", "sulekha.com", "practo.com", "tripadvisor.com", "tripadvisor.in", "booking.com",
  "makemytrip.com", "goibibo.com", "agoda.com", "zomato.com", "swiggy.com", "google.com", "goo.gl",
  "wa.me", "whatsapp.com", "linktr.ee", "business.site", "wedmegood.com", "weddingwire.in", "shaadisaga.com",
  "lybrate.com", "credihealth.com", "magicbricks.com", "99acres.com", "yellowpages.in", "tradeindia.com",
  "exportersindia.com", "cult.fit", "fitpass.co.in", "schools.org.in", "edustoke.com", "shiksha.com",
];

export function isListingOrSocialUrl(raw?: string | null): boolean {
  const d = domainOf(raw);
  if (!d) return false;
  return NON_OFFICIAL_HOSTS.some((h) => d === h || d.endsWith(`.${h}`));
}

export function similarity(a: string, b: string): number {
  // Token Jaccard similarity on normalized names — cheap, good enough for matching search results.
  const ta = new Set(normalizeName(a).split(" ").filter(Boolean));
  const tb = new Set(normalizeName(b).split(" ").filter(Boolean));
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return inter / (ta.size + tb.size - inter);
}
