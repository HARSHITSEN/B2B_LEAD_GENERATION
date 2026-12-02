import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/server/db";
import { setSessionCookie, verifyPassword } from "@/server/auth";
import { loginSchema } from "@/lib/validators";
import { rateLimit } from "@/server/rate-limit";
import { audit } from "@/server/audit";
import { clientIp } from "@/server/http";

export async function POST(req: NextRequest) {
  const ip = clientIp(req) ?? "unknown";
  if (!rateLimit(`login:${ip}`, 10, 15 * 60_000)) {
    return NextResponse.json({ error: "Too many sign-in attempts. Try again in 15 minutes." }, { status: 429 });
  }
  const parsed = loginSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Enter your email and password" }, { status: 422 });
  const { email, password } = parsed.data;
  const user = await prisma.user.findUnique({ where: { email } });
  // Same response for unknown email / wrong password to avoid account enumeration.
  const ok = user && user.isActive && (await verifyPassword(password, user.passwordHash));
  if (!ok) {
    await audit({ userId: user?.id, action: "auth.login_failed", entityType: "user", entityId: user?.id, ip, changes: { email } });
    return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
  }
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await setSessionCookie(user.id);
  await audit({ userId: user.id, action: "auth.login", entityType: "user", entityId: user.id, ip });
  return NextResponse.json({ ok: true });
}
