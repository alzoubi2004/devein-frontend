import type { NextRequest } from "next/server";
import {
  REFRESH_COOKIE,
  clearSessionCookies,
  getAccessTtlSeconds,
  refreshAccessToken,
  setAccessCookie,
} from "@/lib/auth-server";
import { enforceRateLimits, rateLimitResponse } from "@/lib/rate-limit";
import { failure, getClientIp, guardPost, jsonResponse } from "@/lib/security";

/**
 * POST /api/auth/refresh
 *
 * Silent renewal of the short-lived access token using the HttpOnly refresh
 * cookie. Called by <SessionKeeper /> shortly before the access token expires.
 *
 * Responses:
 *   200 { ok: true, expiresIn }   new access cookie issued
 *   401 { ok: false }             refresh token missing/rejected -> cookies cleared
 *   502 { ok: false }             WordPress unreachable -> cookies KEPT, retry later
 */
export async function POST(req: NextRequest) {
  // Body-less request: Origin check only.
  const blocked = guardPost(req, { requireJson: false });
  if (blocked) return blocked;

  const limit = await enforceRateLimits([["refresh:ip", getClientIp(req)]]);
  if (limit.status !== "ok") return rateLimitResponse(limit, failure);

  const refreshToken = req.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) {
    return jsonResponse(failure("Not signed in."), 401);
  }

  const result = await refreshAccessToken(refreshToken);

  if (!result.ok) {
    if (result.reason === "invalid") {
      // WordPress rejected the refresh token: the session is over.
      const response = jsonResponse(failure("Session expired."), 401);
      clearSessionCookies(response);
      return response;
    }
    // Transient problem: do NOT sign the user out because of a backend hiccup.
    return jsonResponse(
      failure("Unable to refresh the session right now."),
      result.reason === "config" ? 500 : 502,
    );
  }

  const response = jsonResponse({
    ok: true,
    success: true,
    expiresIn: getAccessTtlSeconds(result.authToken),
  });
  setAccessCookie(response, result.authToken);
  return response;
}
