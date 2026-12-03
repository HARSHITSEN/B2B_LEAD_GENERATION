import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { requireUser } from "@/server/auth";
import { providerStatuses } from "@/server/providers/registry";
import { queueStats } from "@/server/jobs/queue";
import { can } from "@/lib/permissions";
import { serialize } from "@/lib/serialize";
import { ProviderCards } from "./provider-cards";

export const metadata: Metadata = { title: "Data Sources" };

export default async function DataSourcesPage() {
  const user = await requireUser("settings.read");
  const [providers, queue] = await Promise.all([providerStatuses(), queueStats().catch(() => null)]);
  const connected = providers.filter((p) => p.status === "connected").length;
  return (
    <>
      <PageHeader
        title="Data Sources"
        description="Official APIs and compliant integrations used for discovery and enrichment. A provider shows as connected only when valid credentials are configured."
        breadcrumbs={[{ label: "Settings" }, { label: "Data Sources" }]}
      />
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Card className="px-4 py-3">
          <p className="text-xs text-fg-3">Connected / available</p>
          <p className="mt-1 text-xl font-semibold tabular-nums">
            {connected} / {providers.filter((p) => p.status !== "unavailable").length}
          </p>
        </Card>
        <Card className="px-4 py-3">
          <p className="text-xs text-fg-3">Background queue</p>
          <p className="mt-1 text-xl font-semibold">{queue ? (queue.backend === "redis" ? "Redis (BullMQ)" : "PostgreSQL") : "Unavailable"}</p>
        </Card>
        <Card className="px-4 py-3">
          <p className="text-xs text-fg-3">Jobs pending / running</p>
          <p className="mt-1 text-xl font-semibold tabular-nums">{queue ? `${queue.pending} / ${queue.running}` : "—"}</p>
        </Card>
        <Card className="px-4 py-3">
          <p className="text-xs text-fg-3">Failed jobs</p>
          <p className={`mt-1 text-xl font-semibold tabular-nums ${queue?.failed ? "text-danger" : ""}`}>{queue?.failed ?? "—"}</p>
        </Card>
      </div>
      <ProviderCards providers={serialize(providers)} canWrite={can(user.role, "settings.write")} />
    </>
  );
}
