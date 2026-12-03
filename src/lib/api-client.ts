// Browser-side fetch helper for the REST API.
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public details?: unknown,
  ) {
    super(message);
  }
}

export async function api<T = unknown>(path: string, opts: { method?: string; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const res = await fetch(path, {
    method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
    headers: opts.body !== undefined && !(opts.body instanceof FormData) ? { "Content-Type": "application/json" } : undefined,
    body: opts.body === undefined ? undefined : opts.body instanceof FormData ? opts.body : JSON.stringify(opts.body),
    signal: opts.signal,
    credentials: "same-origin",
  });
  if (res.status === 401 && typeof window !== "undefined") {
    // Full reload on purpose: drops all client state from the expired session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
    throw new ApiError("Session expired", 401);
  }
  const text = await res.text();
  const data = text ? (() => { try { return JSON.parse(text); } catch { return text; } })() : null;
  if (!res.ok) {
    const msg = (data && typeof data === "object" && "error" in data ? String(data.error) : null) ?? `Request failed (${res.status})`;
    const details = data && typeof data === "object" && "details" in data ? data.details : undefined;
    const detailMsg = Array.isArray(details) && details[0]?.message ? `${msg}: ${details[0].path ? `${details[0].path} — ` : ""}${details[0].message}` : msg;
    throw new ApiError(detailMsg, res.status, details);
  }
  return data as T;
}
