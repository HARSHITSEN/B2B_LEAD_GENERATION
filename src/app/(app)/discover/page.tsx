import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/shell/page-header";
import { Callout } from "@/components/ui/feedback";
import { requireUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { settings } from "@/server/services/settings";
import { activeDiscoverySource } from "@/server/providers/discovery-source";
import { activeSearchProvider } from "@/server/providers/web-search";
import { serialize } from "@/lib/serialize";
import { INDUSTRIES, industryBySlug } from "@/lib/constants";
import { DiscoverForm } from "./discover-form";
import { JobsList } from "./jobs-list";

export const metadata: Metadata = { title: "Discover Leads" };

export default async function DiscoverPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireUser("discovery.run");
  const sp = await searchParams;
  const [search, jobs, source] = await Promise.all([
    settings.search(),
    prisma.discoveryJob.findMany({
      orderBy: { createdAt: "desc" },
      take: 30,
      omit: { plan: true },
      include: { createdBy: { select: { name: true } } },
    }),
    activeDiscoverySource(),
  ]);
  const searchProvider = activeSearchProvider();
  const presetIndustry = sp.industry ? (industryBySlug(sp.industry)?.key ?? INDUSTRIES.find((i) => i === sp.industry)) : undefined;

  return (
    <>
      <PageHeader
        title="Discover Leads"
        description={`Find businesses through ${source ? source.info.name.replace(" (free)", "") : "a discovery source"}. Jobs run in the background; you can leave this page.`}
      />
      {source && !source.hasRatings && (
        <Callout tone="info" title="Using OpenStreetMap (free)" className="mb-4">
          Businesses come from OpenStreetMap, which has no ratings or reviews, and lists phone numbers and websites only where mappers added them — so
          the rating, review and size filters are off. For richer data, add a <code>GOOGLE_PLACES_API_KEY</code>; see{" "}
          <Link href="/settings/data-sources" className="underline">
            Data Sources
          </Link>
          .
        </Callout>
      )}
      {!source && (
        <Callout tone="warning" title="No discovery source is available" className="mb-4">
          Enable OpenStreetMap or add a <code>GOOGLE_PLACES_API_KEY</code>. You can still add leads manually or{" "}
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
          disabled={!source}
          hasRatings={source?.hasRatings ?? true}
          hasHotelStars={source?.hasHotelStars ?? false}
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
