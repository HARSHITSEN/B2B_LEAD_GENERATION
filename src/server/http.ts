// Helpers for REST route handlers: uniform JSON errors, Zod validation, auth and rate limiting.
import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodType } from "zod";
import { AuthError, requireUser, type SessionUser } from "./auth";
import type { Permission } from "@/lib/permissions";
import { rateLimit } from "./rate-limit";

import { HttpError, badRequest } from "./errors";
export { HttpError, notFound, badRequest } from "./errors";

export function json<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

function errorResponse(err: unknown) {
  if (err instanceof AuthError) return json({ error: err.message }, { status: err.status });
  if (err instanceof HttpError) return json({ error: err.message, details: err.details }, { status: err.status });
  if (err instanceof ZodError) {
    return json(
      { error: "Validation failed", details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
      { status: 422 },
    );
  }
  const code = (err as { code?: string })?.code;
  if (code === "P2002") return json({ error: "A record with these details already exists" }, { status: 409 });
  if (code === "P2025") return json({ error: "Record not found" }, { status: 404 });
  console.error("[api] unhandled error", err);
  return json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

type Ctx<P> = { params: Promise<P> };
interface HandlerArgs<P> {
  req: NextRequest;
  user: SessionUser;
  params: P;
}

/**
 * Wrap a route handler with auth, permission check, per-user rate limiting and error mapping.
 * `limit` = max requests per minute for this route per user (default 120).
 */
export function route<P = Record<string, string>>(
  opts: { permission?: Permission; limit?: number },
  fn: (args: HandlerArgs<P>) => Promise<Response>,
) {
  return async (req: NextRequest, ctx: Ctx<P>) => {
    try {
      const user = await requireUser(opts.permission);
      const key = `${user.id}:${req.method}:${new URL(req.url).pathname.split("/").slice(0, 4).join("/")}`;
      if (!rateLimit(key, opts.limit ?? 120, 60_000)) {
        return json({ error: "Too many requests. Please slow down." }, { status: 429 });
      }
      const params = (ctx?.params ? await ctx.params : {}) as P;
      return await fn({ req, user, params });
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw badRequest("Request body must be valid JSON");
  }
  return schema.parse(body);
}

export function clientIp(req: Request) {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? req.headers.get("x-real-ip") ?? null;
}
