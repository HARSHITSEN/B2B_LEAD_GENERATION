// Session auth: signed JWT (HS256) in an httpOnly cookie. The user row is re-read on every request so
// deactivation and role changes apply immediately.
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { prisma } from "./db";
import { env } from "./env";
import type { RoleKey } from "@/lib/constants";
import { can, type Permission } from "@/lib/permissions";

export const SESSION_COOKIE = "trivora_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const secret = () => new TextEncoder().encode(env.AUTH_SECRET);

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: RoleKey;
  employeeId: string | null;
}

export { hashPassword, verifyPassword } from "./auth-crypto";

export async function createSessionToken(userId: string) {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SECONDS}s`)
    .sign(secret());
}

export async function verifySessionToken(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

export async function setSessionCookie(userId: string) {
  const token = await createSessionToken(userId);
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const userId = await verifySessionToken(token);
  if (!userId) return null;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { role: true, employee: { select: { id: true } } },
  });
  if (!user || !user.isActive) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role.name as RoleKey,
    employeeId: user.employee?.id ?? null,
  };
}

export class AuthError extends Error {
  constructor(
    message: string,
    public status: 401 | 403,
  ) {
    super(message);
  }
}

export async function requireUser(permission?: Permission): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new AuthError("Not signed in", 401);
  if (permission && !can(user.role, permission)) throw new AuthError("You do not have permission to do this", 403);
  return user;
}
