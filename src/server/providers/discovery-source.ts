// Which discovery provider a job uses: Google Places when its key is set and it is enabled,
// otherwise the free OpenStreetMap source (unless disabled in Settings → Data Sources).
import { isProviderEnabled, type ProviderInfo } from "./base";
import { googlePlacesInfo, searchPlaces } from "./google-places";
import { openStreetMapInfo, searchOpenStreetMap } from "./openstreetmap";
import type { DiscoveryPage, DiscoveryQuery } from "./types";

export interface DiscoverySource {
  info: ProviderInfo;
  /** Whether listings carry ratings and review counts (rating/review/size filters need them). */
  hasRatings: boolean;
  /** Whether the source records official hotel star class. */
  hasHotelStars: boolean;
  search(q: DiscoveryQuery, pageToken?: string): Promise<DiscoveryPage>;
}

export const DISCOVERY_SOURCES: Record<string, DiscoverySource> = {
  [googlePlacesInfo.key]: { info: googlePlacesInfo, hasRatings: true, hasHotelStars: false, search: searchPlaces },
  [openStreetMapInfo.key]: { info: openStreetMapInfo, hasRatings: false, hasHotelStars: true, search: (q) => searchOpenStreetMap(q) },
};

/** The source new discovery jobs will use, or null when none is usable. */
export async function activeDiscoverySource(): Promise<DiscoverySource | null> {
  for (const key of [googlePlacesInfo.key, openStreetMapInfo.key]) {
    const s = DISCOVERY_SOURCES[key];
    if (s.info.isConfigured() && (await isProviderEnabled(key))) return s;
  }
  return null;
}
