import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { AppShell } from "@/components/shell/app-shell";
import { endOfToday } from "@/server/services/leads";
import { settings } from "@/server/services/settings";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const [followUpsDue, interested, company] = await Promise.all([
    prisma.followUp.count({ where: { status: "PENDING", scheduledAt: { lte: endOfToday() }, lead: { deletedAt: null } } }),
    prisma.lead.count({ where: { status: "INTERESTED", deletedAt: null } }),
    settings.company(),
  ]);
  return (
    <AppShell user={{ name: user.name, email: user.email, role: user.role }} counts={{ followUpsDue, interested }} companyName={company.companyName}>
      {children}
    </AppShell>
  );
}
