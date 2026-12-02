import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { Callout } from "@/components/ui/feedback";
import { requireUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { settings } from "@/server/services/settings";
import { googlePlacesInfo } from "@/server/providers/google-places";
import { activeSearchProvider } from "@/server/providers/web-search";
import { serialize } from "@/lib/serialize";
import { INDUSTRIES, industryBySlug } from "@/lib/constants";
import { DiscoverForm } from "./discover-form";
import { JobsList } from "./jobs-list";

export const metadata: Metadata = { title: "Discover Leads" };

export default async function DiscoverPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireUser("discovery.run");
  const sp = await searchParams;
  const [search, jobs, placesRow] = await Promise.all([
    settings.search(),
    prisma.discoveryJob.findMany({
      orderBy: { createdAt: "desc" },
      take: 30,
      omit: { plan: true },
      include: { createdBy: { select: { name: true } } },
    }),
    prisma.dataProvider.findUnique({ where: { key: googlePlacesInfo.key } }),
  ]);
  const placesReady = googlePlacesInfo.isConfigured() && (placesRow?.enabled ?? true);
  const searchProvider = activeSearchProvider();
  const presetIndustry = sp.industry ? (industryBySlug(sp.industry)?.key ?? INDUSTRIES.find((i) => i === sp.industry)) : undefined;

  return (
    <>
      <PageHeader
        title="Discover Leads"
        description="Find businesses through the official Google Places API. Jobs run in the background; you can leave this page."
      />
      {!placesReady && (
        <Callout tone="warning" title="Google Places is not connected" className="mb-4">
          {googlePlacesInfo.isConfigured() ? (
            <>The provider is disabled. </>
          ) : (
            <>
              Set <code>GOOGLE_PLACES_API_KEY</code> in the server environment and restart.{" "}
            </>
          )}
          Discovery jobs cannot run until it is connected. You can still add leads manually or{" "}
          <Link href="/import-export" className="underline">
            import a CSV/Excel file
          </Link>
          . See{" "}
          <Link href="/settings/data-sources" className="underline">
            Data Sources
          </Link>
          .
        </Callout>
      )}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <DiscoverForm
          disabled={!placesReady}
          defaults={{ country: search.defaultCountry, maxLeads: search.defaultMaxLeads }}
          presetIndustry={presetIndustry}
          disabledTypes={search.disabledBusinessTypes}
          enrichment={{ analyze: search.autoAnalyzeWebsites, contacts: search.autoEnrichContacts, websiteSearch: search.searchForMissingWebsites && !!searchProvider }}
        />
        <JobsList initial={serialize(jobs)} />
      </div>
    </>
  );
}
