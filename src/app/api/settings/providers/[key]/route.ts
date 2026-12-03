import { z } from "zod";
import { route, json, parseBody, clientIp, notFound, HttpError } from "@/server/http";
import { prisma } from "@/server/db";
import { PROVIDERS } from "@/server/providers/registry";
import { audit } from "@/server/audit";
import { searchPlaces } from "@/server/providers/google-places";
import { searchOpenStreetMap } from "@/server/providers/openstreetmap";
import { webSearch } from "@/server/providers/web-search";
import { hunterDomainSearch } from "@/server/providers/contacts";
import { testAiConnection } from "@/server/ai/claude";

export const PATCH = route<{ key: string }>({ permission: "settings.write" }, async ({ req, user, params }) => {
  const info = PROVIDERS.find((p) => p.key === params.key);
  if (!info) throw notFound("Provider");
  const { enabled } = await parseBody(req, z.object({ enabled: z.boolean() }));
  await prisma.dataProvider.upsert({ where: { key: info.key }, create: { key: info.key, name: info.name, enabled }, update: { enabled } });
  await audit({ userId: user.id, action: enabled ? "provider.enable" : "provider.disable", entityType: "data_provider", entityId: info.key, ip: clientIp(req) });
  return json({ ok: true });
});

/** Test connection with a minimal real request. */
export const POST = route<{ key: string }>({ permission: "settings.write", limit: 10 }, async ({ params }) => {
  const info = PROVIDERS.find((p) => p.key === params.key);
  if (!info) throw notFound("Provider");
  if (info.unavailableReason) throw new HttpError(400, info.unavailableReason);
  if (!info.isConfigured()) throw new HttpError(400, `${info.name} is not configured. Set ${info.envVars.join(", ")} in the server environment.`);
  try {
    switch (info.key) {
      case "google_places": {
        const r = await searchPlaces({ industry: "HOTEL", businessType: "Hotel", keywords: [], country: "India", city: "Mumbai" });
        return json({ ok: true, message: `Connected — sample query returned ${r.results.length} places.` });
      }
      case "openstreetmap": {
        const r = await searchOpenStreetMap({ industry: "HOTEL", businessType: "Luxury hotel", keywords: [], country: "India", city: "Mumbai" });
        return json({ ok: true, message: `Connected — sample query returned ${r.results.length} hotels in Mumbai.` });
      }
      case "google_cse":
      case "brave_search": {
        const r = await webSearch("Taj Mahal Palace Mumbai official website", 3);
        return json({ ok: true, message: `Connected via ${r.provider.name} — ${r.results.length} results.` });
      }
      case "hunter": {
        const r = await hunterDomainSearch("stripe.com");
        return json({ ok: true, message: `Connected — sample lookup returned ${r.length} sourced contacts.` });
      }
      case "anthropic":
        return json({ ok: true, message: await testAiConnection() });
      default:
        return json({ ok: true, message: "Built-in provider — no connection required." });
    }
  } catch (e) {
    throw new HttpError(502, `Connection test failed: ${(e as Error).message}`);
  }
});
