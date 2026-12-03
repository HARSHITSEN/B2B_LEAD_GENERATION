import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { requireUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { UsersView } from "./users-view";

export const metadata: Metadata = { title: "User Management" };

export default async function UsersPage() {
  const me = await requireUser("users.manage");
  const users = await prisma.user.findMany({ orderBy: { createdAt: "asc" }, include: { role: { select: { name: true, label: true } }, employee: { select: { id: true } } } });
  return (
    <>
      <PageHeader title="User Management" description="Who can sign in, and what their role allows." breadcrumbs={[{ label: "Settings" }, { label: "User Management" }]} />
      <UsersView
        me={{ id: me.id, role: me.role }}
        users={users.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role.name,
          roleLabel: u.role.label,
          isActive: u.isActive,
          lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
          hasEmployee: !!u.employee,
        }))}
      />
    </>
  );
}
