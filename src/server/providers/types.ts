import type { IndustryKey } from "@/lib/constants";

/** A business as returned by a discovery provider, normalized but not yet deduplicated. */
export interface DiscoveredBusiness {
  provider: string;
  externalId?: string;
  sourceUrl: string;
  name: string;
  category?: string;
  types?: string[];
  address?: string;
  area?: string;
  city?: string;
  state?: string;
  country?: string;
  pincode?: string;
  latitude?: number;
  longitude?: number;
  googlePlaceId?: string;
  googleMapsUrl?: string;
  rating?: number;
  reviewCount?: number;
  openingStatus?: string;
  /** Official hotel star class (1–5) when the source records it. */
  hotelStars?: number;
  phone?: string;
  website?: string;
  raw?: unknown;
}

export interface DiscoveryQuery {
  industry: IndustryKey;
  businessType: string;
  keywords: string[];
  country: string;
  state?: string;
  city: string;
  area?: string;
  minRating?: number;
  /** Hotels only: minimum star class, applied in the query when the source supports it. */
  minHotelStars?: number;
}

export interface DiscoveryPage {
  results: DiscoveredBusiness[];
  nextPageToken?: string;
  /** The exact query text sent to the provider, for attribution. */
  queryText: string;
}

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface FoundContact {
  role: "BUSINESS_RECEPTION" | "DECISION_MAKER" | "GENERAL";
  name?: string;
  designation?: string;
  phone?: string;
  isBusinessLine: boolean;
  email?: string;
  linkedinUrl?: string;
  profileUrl?: string;
  source: string;
  sourceUrl: string;
  confidence: number;
  emailVerification?: "VERIFIED" | "UNVERIFIED" | "UNAVAILABLE";
  phoneVerification?: "VERIFIED" | "UNVERIFIED" | "UNAVAILABLE";
}
