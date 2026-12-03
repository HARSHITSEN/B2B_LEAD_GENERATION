import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { requireUser } from "@/server/auth";
import { settings } from "@/server/services/settings";
import { can } from "@/lib/permissions";
import { CompanyForm } from "./company-form";

export const metadata: Metadata = { title: "Company Settings" };

export default async function CompanyPage() {
  const user = await requireUser("settings.read");
  return (
    <>
      <PageHeader title="Company Settings" description="Your company details, used across the app and in AI-drafted outreach." breadcrumbs={[{ label: "Settings" }, { label: "Company Settings" }]} />
      <CompanyForm initial={await settings.company()} canWrite={can(user.role, "settings.write")} />
    </>
  );
}
