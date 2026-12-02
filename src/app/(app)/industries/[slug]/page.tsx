import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { LeadsHeaderActions, LeadsView } from "@/components/crm/leads-view";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { requireUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { settings } from "@/server/services/settings";
import { industryBySlug, SERVICE_LABELS } from "@/lib/constants";
import { can } from "@/lib/permissions";
import { formatNumber } from "@/lib/utils";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return { title: industryBySlug(slug)?.plural ?? "Industry" };
}

export default async function IndustryPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser("leads.read");
  const { slug } = await params;
  const cfg = industryBySlug(slug);
  if (!cfg) notFound();
  const sp = await searchParams;
  const [searchCfg, counts] = await Promise.all([
    settings.search(),
    prisma.business.groupBy({ by: ["websiteStatus"], where: { industry: cfg.key, deletedAt: null, lead: { deletedAt: null } }, _count: true }),
  ]);
  const total = counts.reduce((a, c) => a + c._count, 0);
  const noSite = counts.find((c) => c.websiteStatus === "NO_WEBSITE")?._count ?? 0;
  const weak = counts.filter((c) => c.websiteStatus === "NEEDS_IMPROVEMENT" || c.websiteStatus === "WEBSITE_UNAVAILABLE").reduce((a, c) => a + c._count, 0);
  const disabled = new Set(searchCfg.disabledBusinessTypes[cfg.key] ?? []);
  const keywords = searchCfg.industryKeywords[cfg.key] ?? [];

  return (
    <>
      <PageHeader
        title={cfg.plural}
        description={`${formatNumber(total)} businesses · ${formatNumber(noSite)} without a website · ${formatNumber(weak)} with an outdated or unavailable site`}
        breadcrumbs={[{ label: "Lead Generation" }, { label: cfg.plural }]}
        actions={<LeadsHeaderActions user={user} industry={cfg.key} />}
      />
      <Card className="mb-4 grid gap-4 p-4 text-[13px] md:grid-cols-3">
        <div>
          <p className="mb-1.5 text-xs font-medium text-fg-3">Discovery business types</p>
          <div className="flex flex-wrap gap-1">
            {cfg.businessTypes.map((t) => (
              <Badge key={t} tone={disabled.has(t) ? "zinc" : "blue"} className={disabled.has(t) ? "line-through opacity-60" : undefined}>
                {t}
              </Badge>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-medium text-fg-3">Services to pitch</p>
          <div className="flex flex-wrap gap-1">
            {cfg.services.map((s) => (
              <Badge key={s}>{SERVICE_LABELS[s]}</Badge>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-medium text-fg-3">Extra search keywords</p>
          <p className="text-fg-2">{keywords.length ? keywords.join(", ") : "None"}</p>
          {can(user.role, "settings.read") && (
            <Link href="/settings/search" className="mt-1.5 inline-block text-xs text-accent hover:underline">
              Configure search for {cfg.plural.toLowerCase()} →
            </Link>
          )}
        </div>
      </Card>
      <LeadsView searchParams={sp} user={user} preset={{ industry: cfg.key }} />
    </>
  );
}
