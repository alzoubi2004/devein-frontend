/**
 * proxy.ts  (Next.js 16 name for what used to be `middleware.ts`)
 *
 * Silent session renewal for page navigations.
 *
 * The access token is a short-lived JWT whose cookie disappears when the JWT
 * expires. If the visitor still holds a valid refresh cookie, we exchange it
 * for a new access token HERE, before the page renders, so Server Components
 * (Home, /profile, the /login and /register gates) see a signed-in user instead of
 * bouncing them to /login every few minutes.
 *
 * Server Components cannot set cookies, which is why this has to live in the proxy.
 * Open tabs are kept fresh by <SessionKeeper /> in the background.
 *
 * Nothing is authorized here: WordPress remains the only verifier of tokens.
 * If your Next.js version still expects `middleware.ts`, rename this file and
 * the exported function to `middleware`.
 */
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  AUTH_COOKIE,
  REFRESH_COOKIE,
  clearSessionCookies,
  isJwtExpired,
  refreshAccessToken,
  setAccessCookie,
} from "@/lib/auth-server";

export async function proxy(request: NextRequest) {
  const accessToken = request.cookies.get(AUTH_COOKIE)?.value;
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;

  // Nothing to renew with, or the access token is still good.
  if (!refreshToken) return NextResponse.next();
  if (accessToken && !isJwtExpired(accessToken)) return NextResponse.next();

  const result = await refreshAccessToken(refreshToken);

  if (result.ok) {
    // Make the new token visible to Server Components rendered for THIS request...
    request.cookies.set(AUTH_COOKIE, result.authToken);
    const response = NextResponse.next({ request });
    // ...and persist it in the browser for the next ones.
    setAccessCookie(response, result.authToken);
    return response;
  }

  if (result.reason === "invalid") {
    // WordPress rejected the refresh token: end the session cleanly.
    request.cookies.delete(AUTH_COOKIE);
    request.cookies.delete(REFRESH_COOKIE);
    const response = NextResponse.next({ request });
    clearSessionCookies(response);
    return response;
  }

  // WordPress unreachable or misconfigured: keep the cookies, let the page decide.
  return NextResponse.next();
}

export const config = {
  // Only the pages that depend on the session. API routes handle their own auth.
  matcher: ["/", "/profile/:path*", "/login", "/register"],
};
