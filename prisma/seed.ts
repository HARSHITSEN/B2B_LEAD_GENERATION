// Seeds reference data only: roles, provider registry rows and the first Super Admin.
// It deliberately creates NO sample businesses or leads — all lead data must come from real sources.
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { prisma } from "../src/server/db";
import { hashPassword } from "../src/server/auth-crypto";
import { PROVIDERS } from "../src/server/providers/registry";

const ROLES = [
  { name: "SUPER_ADMIN", label: "Super Admin", description: "Full access, including managing other admins" },
  { name: "ADMIN", label: "Admin", description: "Full access to data, settings and users" },
  { name: "SALES_MANAGER", label: "Sales Manager", description: "Runs discovery, manages leads, team and imports" },
  { name: "SALES_EXECUTIVE", label: "Sales Executive", description: "Works assigned leads, follow-ups and meetings" },
] as const;

async function main() {
  for (const r of ROLES) {
    await prisma.role.upsert({ where: { name: r.name }, create: r, update: { label: r.label, description: r.description } });
  }
  for (const p of PROVIDERS) {
    await prisma.dataProvider.upsert({ where: { key: p.key }, create: { key: p.key, name: p.name }, update: { name: p.name } });
  }

  const admins = await prisma.user.count({ where: { role: { name: "SUPER_ADMIN" } } });
  if (admins === 0) {
    const email = (process.env.SEED_ADMIN_EMAIL || "admin@trivora.local").toLowerCase();
    const generated = !process.env.SEED_ADMIN_PASSWORD;
    const password = process.env.SEED_ADMIN_PASSWORD || randomBytes(12).toString("base64url");
    const name = process.env.SEED_ADMIN_NAME || "Administrator";
    const role = await prisma.role.findUniqueOrThrow({ where: { name: "SUPER_ADMIN" } });
    const user = await prisma.user.create({ data: { name, email, passwordHash: await hashPassword(password), roleId: role.id } });
    await prisma.employee.create({ data: { name, email, designation: "Administrator", userId: user.id } });
    console.log("\nCreated Super Admin account:");
    console.log(`  email:    ${email}`);
    console.log(`  password: ${generated ? password + "   (generated — change it after first login)" : "(from SEED_ADMIN_PASSWORD)"}\n`);
  } else {
    console.log("Super Admin already exists — skipping user creation.");
  }
  console.log("Seed complete (no sample leads are created).");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
