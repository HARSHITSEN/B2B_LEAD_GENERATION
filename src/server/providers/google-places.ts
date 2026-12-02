// GooglePlacesProvider — Places API (New) Text Search.
// https://developers.google.com/maps/documentation/places/web-service/text-search
import { env } from "../env";
import { ensureOk, ProviderError, ProviderNotConfiguredError, throttle, tracked, type ProviderInfo } from "./base";
import type { DiscoveredBusiness, DiscoveryPage, DiscoveryQuery } from "./types";

const FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.addressComponents",
  "places.location",
  "places.rating",
  "places.userRatingCount",
  "places.websiteUri",
  "places.nationalPhoneNumber",
  "places.internationalPhoneNumber",
  "places.googleMapsUri",
  "places.businessStatus",
  "places.primaryTypeDisplayName",
  "places.types",
  "nextPageToken",
].join(",");

interface PlacesResponse {
  places?: Array<{
    id: string;
    displayName?: { text: string };
    formattedAddress?: string;
    addressComponents?: Array<{ longText: string; shortText: string; types: string[] }>;
    location?: { latitude: number; longitude: number };
    rating?: number;
    userRatingCount?: number;
    websiteUri?: string;
    nationalPhoneNumber?: string;
    internationalPhoneNumber?: string;
    googleMapsUri?: string;
    businessStatus?: string;
    primaryTypeDisplayName?: { text: string };
    types?: string[];
  }>;
  nextPageToken?: string;
}

const BUSINESS_STATUS: Record<string, string> = {
  OPERATIONAL: "Operational",
  CLOSED_TEMPORARILY: "Temporarily closed",
  CLOSED_PERMANENTLY: "Permanently closed",
};

export const googlePlacesInfo: ProviderInfo = {
  key: "google_places",
  name: "Google Places API",
  kind: "discovery",
  description:
    "Primary discovery source. Finds businesses by type and location via the official Places API (New) Text Search, including rating, reviews, phone and website when listed.",
  envVars: ["GOOGLE_PLACES_API_KEY"],
  docsUrl: "https://developers.google.com/maps/documentation/places/web-service/text-search",
  isConfigured: () => !!env.GOOGLE_PLACES_API_KEY,
};

export function buildQueryText(q: DiscoveryQuery) {
  const place = [q.area, q.city, q.state, q.country].filter(Boolean).join(", ");
  const kw = q.keywords.length ? ` ${q.keywords.join(" ")}` : "";
  return `${q.businessType}${kw} in ${place}`;
}

export async function searchPlaces(q: DiscoveryQuery, pageToken?: string): Promise<DiscoveryPage> {
  if (!googlePlacesInfo.isConfigured()) throw new ProviderNotConfiguredError(googlePlacesInfo.name);
  const textQuery = buildQueryText(q);
  const body: Record<string, unknown> = { textQuery, pageSize: 20, languageCode: "en" };
  if (q.country.toLowerCase() === "india") body.regionCode = "IN";
  if (q.minRating) body.minRating = Math.min(5, Math.floor(q.minRating * 2) / 2); // API accepts 0.5 steps
  if (pageToken) body.pageToken = pageToken;

  const data = await tracked(
    googlePlacesInfo,
    async () => {
      await throttle("google_places", 250);
      const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": env.GOOGLE_PLACES_API_KEY!,
          "X-Goog-FieldMask": FIELD_MASK,
        },
        body: JSON.stringify(body),
      });
      if (res.status === 400 || res.status === 403) {
        const text = await res.text();
        throw new ProviderError(`Google Places rejected the request (HTTP ${res.status}): ${text.slice(0, 300)}`, false, res.status);
      }
      await ensureOk(res, "Google Places");
      return (await res.json()) as PlacesResponse;
    },
    { textQuery },
  );

  const results: DiscoveredBusiness[] = (data.places ?? []).map((p) => {
    const comp = (type: string) => p.addressComponents?.find((c) => c.types.includes(type))?.longText;
    return {
      provider: googlePlacesInfo.key,
      externalId: p.id,
      googlePlaceId: p.id,
      sourceUrl: p.googleMapsUri ?? `https://www.google.com/maps/place/?q=place_id:${p.id}`,
      googleMapsUrl: p.googleMapsUri,
      name: p.displayName?.text ?? "Unnamed business",
      category: p.primaryTypeDisplayName?.text,
      types: p.types,
      address: p.formattedAddress,
      area: comp("sublocality_level_1") ?? comp("sublocality") ?? comp("neighborhood"),
      city: comp("locality") ?? comp("administrative_area_level_3") ?? q.city,
      state: comp("administrative_area_level_1") ?? q.state,
      country: comp("country") ?? q.country,
      pincode: comp("postal_code"),
      latitude: p.location?.latitude,
      longitude: p.location?.longitude,
      rating: p.rating,
      reviewCount: p.userRatingCount,
      openingStatus: p.businessStatus ? BUSINESS_STATUS[p.businessStatus] ?? p.businessStatus : undefined,
      phone: p.internationalPhoneNumber ?? p.nationalPhoneNumber,
      website: p.websiteUri,
      raw: p,
    };
  });

  return { results, nextPageToken: data.nextPageToken, queryText: textQuery };
}
