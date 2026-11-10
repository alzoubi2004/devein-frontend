/**
 * lib/security.ts
 *
 * Generic request-hardening helpers for Route Handlers.
 *
 * RULE: every POST handler under `app/api/**` must call `guardPost()` as its
 * very first statement. It enforces, in order:
 *   1. Same-origin (CSRF defense on top of SameSite=Strict cookies),
 *   2. `Content-Type: application/json` (blocks <form> posts and "simple"
 *      cross-site requests that could otherwise skip a CORS preflight).
 *
 * CORS: these endpoints are same-origin only. We intentionally never emit
 * `Access-Control-Allow-*` headers, so browsers refuse cross-origin reads.
 */
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isIP } from "node:net";

const MAX_JSON_BYTES = 16 * 1024; // auth payloads are tiny; anything bigger is abuse

/* -------------------------------------------------------------------------- */
/*  Responses                                                                  */
/* -------------------------------------------------------------------------- */

/** JSON response that must never be cached by browsers or intermediaries. */
export function jsonResponse(
  body: Record<string, unknown>,
  status = 200,
  headers?: Record<string, string>,
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}

/**
 * Failure body understood by every client form in the project:
 * the login/register forms read `success`, the profile form reads `ok`.
 */
export function failure(
  message: string,
  extra?: Record<string, unknown>,
): Record<string, unknown> {
  return { success: false, ok: false, message, ...extra };
}

/* -------------------------------------------------------------------------- */
/*  CSRF: origin validation                                                    */
/* -------------------------------------------------------------------------- */

function configuredOrigins(): string[] | null {
  const raw = process.env.ALLOWED_ORIGINS?.trim();
  if (!raw) return null;
  return raw
    .split(",")
    .map((value) => value.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

/**
 * True only when the request was initiated by this site.
 *
 * - `Sec-Fetch-Site` (sent by modern browsers on secure/localhost origins) must
 *   be `same-origin` when present.
 * - `Origin` is mandatory for state-changing requests and must match either the
 *   explicit `ALLOWED_ORIGINS` allow-list (recommended in production) or the
 *   request host.
 */
export function isSameOrigin(req: NextRequest): boolean {
  const fetchSite = req.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    return false;
  }

  const origin = req.headers.get("origin");
  if (!origin) return false;

  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return false; // e.g. the literal string "null" from sandboxed contexts
  }

  const allowList = configuredOrigins();
  if (allowList) return allowList.includes(originUrl.origin);

  const host =
    req.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    req.headers.get("host");
  return host !== null && originUrl.host === host;
}

export function hasJsonContentType(req: NextRequest): boolean {
  const contentType = req.headers.get("content-type")?.toLowerCase() ?? "";
  return contentType.startsWith("application/json");
}

interface GuardOptions {
  /**
   * Set to false ONLY for body-less POSTs (logout, silent refresh) that the
   * browser sends without a Content-Type. The Origin check still applies.
   */
  requireJson?: boolean;
}

/** Returns an error response when the request must be rejected, otherwise null. */
export function guardPost(
  req: NextRequest,
  options: GuardOptions = {},
): NextResponse | null {
  const { requireJson = true } = options;

  if (!isSameOrigin(req)) {
    return jsonResponse(failure("Forbidden."), 403);
  }
  if (requireJson && !hasJsonContentType(req)) {
    return jsonResponse(failure("Unsupported content type."), 415);
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/*  Body parsing                                                               */
/* -------------------------------------------------------------------------- */

type JsonBodyResult =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; response: NextResponse };

/** Reads a size-limited JSON object. Arrays, primitives and null are rejected. */
export async function readJsonObject(
  req: NextRequest,
  maxBytes: number = MAX_JSON_BYTES,
): Promise<JsonBodyResult> {
  const tooLarge = () => ({
    ok: false as const,
    response: jsonResponse(failure("Request too large."), 413),
  });
  const invalid = () => ({
    ok: false as const,
    response: jsonResponse(failure("Invalid request."), 400),
  });

  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) return tooLarge();

  let text: string;
  try {
    text = await req.text();
  } catch {
    return invalid();
  }
  if (Buffer.byteLength(text, "utf8") > maxBytes) return tooLarge();

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return invalid();
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return invalid();
  }

  return { ok: true, body: parsed as Record<string, unknown> };
}

/* -------------------------------------------------------------------------- */
/*  Client IP                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Best-effort client IP for rate limiting.
 *
 * `X-Forwarded-For` is client-controllable, so we never take its first value.
 * `TRUSTED_PROXY_COUNT` is the number of reverse proxies in front of the app
 * that APPEND to the header (default 1). The client address is the entry that
 * the outermost trusted proxy recorded, counted from the right.
 * Set it to 0 if the app is exposed directly (then every request shares the
 * "unknown" bucket, so prefer running behind a proxy).
 */
export function getClientIp(req: NextRequest): string {
  const configured = Number.parseInt(process.env.TRUSTED_PROXY_COUNT ?? "1", 10);
  const proxies = Number.isFinite(configured) && configured >= 0 ? configured : 1;
  if (proxies === 0) return "unknown";

  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const candidate = parts[Math.max(parts.length - proxies, 0)];
    if (candidate && isIP(candidate)) return candidate;
  }

  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp && isIP(realIp)) return realIp;

  return "unknown";
}
