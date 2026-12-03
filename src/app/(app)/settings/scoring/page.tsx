import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { requireUser } from "@/server/auth";
import { settings } from "@/server/services/settings";
import { can } from "@/lib/permissions";
import { DEFAULT_SCORING } from "@/lib/scoring";
import { ScoringForm } from "./scoring-form";

export const metadata: Metadata = { title: "Lead Scoring" };

export default async function ScoringPage() {
  const user = await requireUser("settings.read");
  const weights = await settings.scoring();
  return (
    <>
      <PageHeader
        title="Lead Scoring"
        description="How the 0–100 opportunity score is calculated. Every lead shows which of these factors it earned."
        breadcrumbs={[{ label: "Settings" }, { label: "Lead Scoring" }]}
      />
      <ScoringForm initial={weights} defaults={DEFAULT_SCORING} canWrite={can(user.role, "settings.write")} />
    </>
  );
}
