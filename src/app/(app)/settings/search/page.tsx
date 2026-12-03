import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { requireUser } from "@/server/auth";
import { settings } from "@/server/services/settings";
import { activeSearchProvider } from "@/server/providers/web-search";
import { can } from "@/lib/permissions";
import { SearchConfigForm } from "./search-form";

export const metadata: Metadata = { title: "Search Configuration" };

export default async function SearchConfigPage() {
  const user = await requireUser("settings.read");
  const config = await settings.search();
  return (
    <>
      <PageHeader title="Search Configuration" description="Defaults for discovery jobs and what happens automatically after a business is found." breadcrumbs={[{ label: "Settings" }, { label: "Search Configuration" }]} />
      <SearchConfigForm initial={config} canWrite={can(user.role, "settings.write")} searchProvider={activeSearchProvider()?.name ?? null} />
    </>
  );
}
