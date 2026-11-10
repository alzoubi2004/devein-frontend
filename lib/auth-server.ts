/**
 * lib/auth-server.ts
 *
 * Server-side auth plumbing shared by Route Handlers, `proxy.ts` and Server
 * Components. It owns:
 *   - the cookie contract (names, flags, lifetimes) so every route sets and
 *     clears cookies identically,
 *   - fail-closed access to WPGraphQL (no hardcoded fallback URLs),
 *   - the login / refresh / password-verification / viewer flows.
 *
 * Phase 2 note: the generic `wpGraphQL()` fetch below is the piece that will be
 * folded into the unified `lib/wp.ts` client. The auth-specific flows stay here.
 *
 * This module must only be imported from server code (it reads server-only env
 * vars). Nothing in here is ever exposed to the browser.
 */
import type { NextRequest, NextResponse } from "next/server";

/* -------------------------------------------------------------------------- */
/*  Constants                                                                  */
/* -------------------------------------------------------------------------- */

export const AUTH_COOKIE = "authToken";
export const REFRESH_COOKIE = "refreshToken";

/** Lifetime of the refresh cookie when "Keep me signed in" is ticked. */
export const REMEMBER_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

/** Used only when a JWT carries no readable `exp` claim (plugin default). */
const FALLBACK_ACCESS_TTL_SECONDS = 300;

/** Treat a token as expired slightly early to absorb clock drift / latency. */
const EXPIRY_SKEW_SECONDS = 15;

const WP_TIMEOUT_MS = 10_000;

/* -------------------------------------------------------------------------- */
/*  GraphQL queries (kept in one place so the WPGraphQL contract is obvious)   */
/* -------------------------------------------------------------------------- */

const LOGIN_MUTATION = /* GraphQL */ `
  mutation Login($username: String!, $password: String!) {
    login(
      input: { clientMutationId: "login", username: $username, password: $password }
    ) {
      authToken
    }
  }
`;

// `jwtRefreshToken` is a field of the User type added by wp-graphql-jwt-authentication.
// It is only resolved for the authenticated viewer, so we query it with the
// freshly issued access token instead of widening the login mutation selection.
const VIEWER_REFRESH_TOKEN_QUERY = /* GraphQL */ `
  query ViewerRefreshToken {
    viewer {
      jwtRefreshToken
    }
  }
`;

const REFRESH_MUTATION = /* GraphQL */ `
  mutation RefreshAuthToken($token: String!) {
    refreshJwtAuthToken(
      input: { clientMutationId: "refresh", jwtRefreshToken: $token }
    ) {
      authToken
    }
  }
`;

const VIEWER_IDENTITY_QUERY = /* GraphQL */ `
  query ViewerIdentity {
    viewer {
      id
      username
      email
    }
  }
`;

/* -------------------------------------------------------------------------- */
/*  Environment (Single Source of Truth, fail-closed)                          */
/* -------------------------------------------------------------------------- */

let warnedAboutInsecureUrl = false;

/**
 * Returns the WPGraphQL endpoint, or null when it is missing/invalid.
 * There is deliberately NO fallback value: a missing variable must stop the
 * auth flows instead of silently talking to some other host (Fail-Closed).
 */
export function getGraphqlUrl(): string | null {
  const raw = process.env.WORDPRESS_GRAPHQL_URL?.trim();
  if (!raw) {
    console.error("[auth] WORDPRESS_GRAPHQL_URL is not set. Failing closed.");
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    console.error("[auth] WORDPRESS_GRAPHQL_URL is not a valid URL. Failing closed.");
    return null;
  }

  if (
    parsed.protocol !== "https:" &&
    process.env.NODE_ENV === "production" &&
    !warnedAboutInsecureUrl
  ) {
    warnedAboutInsecureUrl = true;
    console.warn(
      "[auth] WORDPRESS_GRAPHQL_URL is not HTTPS in production. Credentials and tokens " +
        "travel unencrypted unless this hop is a trusted private network.",
    );
  }

  return raw;
}

export function shouldUseSecureCookies(): boolean {
  const override = process.env.AUTH_COOKIE_SECURE;
  if (override === "true") return true;
  if (override === "false") return false;
  return process.env.NODE_ENV === "production";
}

/* -------------------------------------------------------------------------- */
/*  JWT helpers (decode only: WordPress remains the sole verifier)             */
/* -------------------------------------------------------------------------- */

/**
 * Reads the `exp` claim (seconds since epoch) WITHOUT verifying the signature.
 * The value is only used to size cookie lifetimes and to schedule renewals;
 * it is never used to make an authorization decision.
 */
export function decodeJwtExpiry(token: string): number | null {
  const payloadPart = token.split(".")[1];
  if (!payloadPart) return null;

  try {
    const json = Buffer.from(payloadPart, "base64url").toString("utf8");
    const payload = JSON.parse(json) as { exp?: unknown };
    return typeof payload.exp === "number" && Number.isFinite(payload.exp)
      ? payload.exp
      : null;
  } catch {
    return null;
  }
}

export function isJwtExpired(
  token: string,
  skewSeconds: number = EXPIRY_SKEW_SECONDS,
): boolean {
  const exp = decodeJwtExpiry(token);
  if (exp === null) return false; // unknown: let WordPress decide
  return exp - skewSeconds <= Math.floor(Date.now() / 1000);
}

/** Remaining lifetime of an access token in seconds (never below 1). */
export function getAccessTtlSeconds(token: string): number {
  const exp = decodeJwtExpiry(token);
  if (exp === null) return FALLBACK_ACCESS_TTL_SECONDS;
  return Math.max(1, exp - Math.floor(Date.now() / 1000) - 5);
}

/* -------------------------------------------------------------------------- */
/*  Cookie helpers (one contract for every route)                              */
/* -------------------------------------------------------------------------- */

function baseCookieOptions() {
  return {
    httpOnly: true, // never readable by client-side JavaScript (XSS mitigation)
    secure: shouldUseSecureCookies(),
    sameSite: "strict" as const, // first line of CSRF defense
    path: "/",
  };
}

/** Short-lived access token. The cookie dies together with the JWT. */
export function setAccessCookie(res: NextResponse, token: string): void {
  res.cookies.set(AUTH_COOKIE, token, {
    ...baseCookieOptions(),
    maxAge: getAccessTtlSeconds(token),
  });
}

/**
 * Long-lived refresh token in its own HttpOnly cookie.
 * Without "remember" it is a browser-session cookie (gone when the browser closes).
 */
export function setRefreshCookie(
  res: NextResponse,
  token: string,
  remember: boolean,
): void {
  res.cookies.set(REFRESH_COOKIE, token, {
    ...baseCookieOptions(),
    ...(remember ? { maxAge: REMEMBER_MAX_AGE_SECONDS } : {}),
  });
}

/** Expires both cookies using the exact attributes they were created with. */
export function clearSessionCookies(res: NextResponse): void {
  for (const name of [AUTH_COOKIE, REFRESH_COOKIE]) {
    res.cookies.set(name, "", {
      ...baseCookieOptions(),
      maxAge: 0,
      expires: new Date(0),
    });
  }
}

/* -------------------------------------------------------------------------- */
/*  Minimal WPGraphQL transport                                                */
/* -------------------------------------------------------------------------- */

interface GraphQLBody<T> {
  data?: T | null;
  errors?: Array<{ message?: string }>;
}

export interface WpResponse<T> {
  status: number;
  body: GraphQLBody<T> | null;
}

/** Throws on network errors / timeouts; callers translate that to "unreachable". */
export async function wpGraphQL<T>(
  endpoint: string,
  query: string,
  variables?: Record<string, unknown>,
  bearerToken?: string,
): Promise<WpResponse<T>> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {}),
    },
    body: JSON.stringify({ query, variables }),
    cache: "no-store",
    signal: AbortSignal.timeout(WP_TIMEOUT_MS),
  });

  let body: GraphQLBody<T> | null = null;
  try {
    body = (await response.json()) as GraphQLBody<T>;
  } catch {
    body = null;
  }

  return { status: response.status, body };
}

/* -------------------------------------------------------------------------- */
/*  Flows                                                                      */
/* -------------------------------------------------------------------------- */

type Failure = "invalid" | "unreachable" | "config";

export type LoginOutcome =
  | { ok: true; authToken: string; refreshToken: string | null }
  | { ok: false; reason: Failure };

type PasswordCheckOutcome =
  | { ok: true; authToken: string }
  | { ok: false; reason: Failure };

async function requestLogin(
  username: string,
  password: string,
): Promise<PasswordCheckOutcome & { endpoint?: string }> {
  const endpoint = getGraphqlUrl();
  if (!endpoint) return { ok: false, reason: "config" };

  let result: WpResponse<{ login?: { authToken?: string | null } | null }>;
  try {
    result = await wpGraphQL<{ login?: { authToken?: string | null } | null }>(
      endpoint,
      LOGIN_MUTATION,
      { username, password },
    );
  } catch (error) {
    console.error("[auth] WordPress unreachable during login:", error);
    return { ok: false, reason: "unreachable" };
  }

  const authToken = result.body?.data?.login?.authToken;
  if (authToken) return { ok: true, authToken, endpoint };

  // 5xx or a non-JSON body means the backend is unhealthy, not that the
  // credentials were wrong. WPGraphQL reports bad credentials as HTTP 200 + errors.
  if (result.status >= 500 || result.body === null) {
    return { ok: false, reason: "unreachable" };
  }
  return { ok: false, reason: "invalid" };
}

async function fetchRefreshToken(
  endpoint: string,
  authToken: string,
): Promise<string | null> {
  try {
    const result = await wpGraphQL<{
      viewer?: { jwtRefreshToken?: string | null } | null;
    }>(endpoint, VIEWER_REFRESH_TOKEN_QUERY, undefined, authToken);

    const token = result.body?.data?.viewer?.jwtRefreshToken;
    if (typeof token === "string" && token.length > 0) return token;

    console.warn(
      "[auth] WPGraphQL returned no jwtRefreshToken. Sessions will end when the " +
        "access token expires. Check the wp-graphql-jwt-authentication plugin.",
    );
  } catch (error) {
    console.error("[auth] Failed to obtain a refresh token:", error);
  }
  return null;
}

/** Verifies credentials and returns both tokens (refresh token may be null). */
export async function loginWithPassword(
  username: string,
  password: string,
): Promise<LoginOutcome> {
  const outcome = await requestLogin(username, password);
  if (!outcome.ok) return outcome;

  const refreshToken = outcome.endpoint
    ? await fetchRefreshToken(outcome.endpoint, outcome.authToken)
    : null;

  return { ok: true, authToken: outcome.authToken, refreshToken };
}

/**
 * Re-checks a password against WordPress without creating a session.
 * Used to confirm sensitive operations (email / password changes).
 * Callers MUST rate-limit this: it is a password oracle for anyone holding a session.
 */
export async function verifyPassword(
  username: string,
  password: string,
): Promise<"valid" | Failure> {
  const outcome = await requestLogin(username, password);
  return outcome.ok ? "valid" : outcome.reason;
}

export type RefreshOutcome =
  | { ok: true; authToken: string }
  | { ok: false; reason: Failure };

/**
 * Exchanges a refresh token for a new access token.
 * `invalid` means WordPress rejected the token (clear the cookies);
 * `unreachable` means we could not tell (keep the cookies, try again later).
 */
export async function refreshAccessToken(
  refreshToken: string,
): Promise<RefreshOutcome> {
  const endpoint = getGraphqlUrl();
  if (!endpoint) return { ok: false, reason: "config" };

  let result: WpResponse<{
    refreshJwtAuthToken?: { authToken?: string | null } | null;
  }>;
  try {
    result = await wpGraphQL<{
      refreshJwtAuthToken?: { authToken?: string | null } | null;
    }>(endpoint, REFRESH_MUTATION, { token: refreshToken });
  } catch (error) {
    console.error("[auth] WordPress unreachable during token refresh:", error);
    return { ok: false, reason: "unreachable" };
  }

  const authToken = result.body?.data?.refreshJwtAuthToken?.authToken;
  if (authToken) return { ok: true, authToken };

  if (result.status >= 500 || result.body === null) {
    return { ok: false, reason: "unreachable" };
  }
  return { ok: false, reason: "invalid" };
}

/* -------------------------------------------------------------------------- */
/*  Request authentication for Route Handlers                                  */
/* -------------------------------------------------------------------------- */

type ViewerOutcome =
  | { status: "ok"; id: string; username: string; email: string }
  | { status: "unauthorized" }
  | { status: "unreachable" }
  | { status: "config" };

/** Asks WordPress who the token belongs to. WordPress is the source of truth. */
async function fetchViewerIdentity(token: string): Promise<ViewerOutcome> {
  const endpoint = getGraphqlUrl();
  if (!endpoint) return { status: "config" };

  try {
    const result = await wpGraphQL<{
      viewer?: { id?: string; username?: string; email?: string } | null;
    }>(endpoint, VIEWER_IDENTITY_QUERY, undefined, token);

    if (result.status >= 500 || result.body === null) {
      return { status: "unreachable" };
    }

    const viewer = result.body.data?.viewer;
    // WPGraphQL answers `viewer: null` for a missing / invalid / expired token.
    if (!viewer?.id || !viewer.username) return { status: "unauthorized" };

    return {
      status: "ok",
      id: viewer.id,
      username: viewer.username,
      email: viewer.email ?? "",
    };
  } catch (error) {
    console.error("[auth] WordPress unreachable while resolving the viewer:", error);
    return { status: "unreachable" };
  }
}

export interface AuthContext {
  token: string;
  /** Identity derived from the validated token, never from the request body. */
  viewerId: string;
  username: string;
  email: string;
  /** Set when the access token had to be renewed during this request. */
  renewedToken: string | null;
}

export type AuthResult =
  | { ok: true; ctx: AuthContext }
  | { ok: false; status: 401 | 500 | 502; clearCookies: boolean };

/**
 * Authenticates a Route Handler request. Order of attempts:
 *   1. the access token cookie,
 *   2. otherwise (or if WordPress rejects it) a single refresh-token exchange.
 */
export async function authenticateRequest(
  req: NextRequest,
): Promise<AuthResult> {
  const accessToken = req.cookies.get(AUTH_COOKIE)?.value;
  const refreshToken = req.cookies.get(REFRESH_COOKIE)?.value;

  if (accessToken && !isJwtExpired(accessToken)) {
    const viewer = await fetchViewerIdentity(accessToken);
    if (viewer.status === "ok") {
      return {
        ok: true,
        ctx: {
          token: accessToken,
          viewerId: viewer.id,
          username: viewer.username,
          email: viewer.email,
          renewedToken: null,
        },
      };
    }
    if (viewer.status === "unreachable") {
      return { ok: false, status: 502, clearCookies: false };
    }
    if (viewer.status === "config") {
      return { ok: false, status: 500, clearCookies: false };
    }
    // "unauthorized": fall through and try the refresh token.
  }

  if (!refreshToken) {
    return { ok: false, status: 401, clearCookies: Boolean(accessToken) };
  }

  const refreshed = await refreshAccessToken(refreshToken);
  if (!refreshed.ok) {
    if (refreshed.reason === "unreachable") {
      return { ok: false, status: 502, clearCookies: false };
    }
    if (refreshed.reason === "config") {
      return { ok: false, status: 500, clearCookies: false };
    }
    return { ok: false, status: 401, clearCookies: true };
  }

  const viewer = await fetchViewerIdentity(refreshed.authToken);
  if (viewer.status !== "ok") {
    return {
      ok: false,
      status: viewer.status === "unauthorized" ? 401 : 502,
      clearCookies: viewer.status === "unauthorized",
    };
  }

  return {
    ok: true,
    ctx: {
      token: refreshed.authToken,
      viewerId: viewer.id,
      username: viewer.username,
      email: viewer.email,
      renewedToken: refreshed.authToken,
    },
  };
}
