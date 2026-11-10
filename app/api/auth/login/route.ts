import type { NextRequest } from "next/server";
import {
  loginWithPassword,
  setAccessCookie,
  setRefreshCookie,
} from "@/lib/auth-server";
import { enforceRateLimits, rateLimitResponse } from "@/lib/rate-limit";
import {
  failure,
  getClientIp,
  guardPost,
  jsonResponse,
  readJsonObject,
} from "@/lib/security";

// Upper bounds protect WordPress from oversized inputs (usernames may be emails).
const MAX_USERNAME_LENGTH = 254;
const MAX_PASSWORD_LENGTH = 256;

export async function POST(req: NextRequest) {
  // 1. CSRF (Origin) + Content-Type enforcement.
  const blocked = guardPost(req);
  if (blocked) return blocked;

  // 2. Per-IP throttle runs before any body parsing or upstream call.
  const ip = getClientIp(req);
  const ipLimit = await enforceRateLimits([["login:ip", ip]]);
  if (ipLimit.status !== "ok") return rateLimitResponse(ipLimit, failure);

  const parsed = await readJsonObject(req);
  if (!parsed.ok) return parsed.response;

  // 3. Strict input typing: a non-string value must never reach `.trim()`.
  const username =
    typeof parsed.body.username === "string" ? parsed.body.username.trim() : "";
  const password =
    typeof parsed.body.password === "string" ? parsed.body.password : "";
  const remember = parsed.body.remember === true;

  if (
    !username ||
    !password ||
    username.length > MAX_USERNAME_LENGTH ||
    password.length > MAX_PASSWORD_LENGTH
  ) {
    return jsonResponse(failure("Please enter your username and password."), 400);
  }

  // 4. Per-account throttle slows distributed brute force against one account.
  const accountLimit = await enforceRateLimits([["login:account", username]]);
  if (accountLimit.status !== "ok") return rateLimitResponse(accountLimit, failure);

  // 5. Authenticate against WordPress.
  const outcome = await loginWithPassword(username, password);

  if (!outcome.ok) {
    switch (outcome.reason) {
      case "invalid":
        // One generic message: never reveal whether the username exists.
        return jsonResponse(failure("Invalid username or password."), 401);
      case "unreachable":
        return jsonResponse(
          failure("Unable to reach the authentication server."),
          502,
        );
      default:
        return jsonResponse(failure("Server configuration error."), 500);
    }
  }

  // 6. Issue the session: short-lived access cookie + refresh cookie.
  const response = jsonResponse({ success: true, ok: true });
  setAccessCookie(response, outcome.authToken);

  if (outcome.refreshToken) {
    setRefreshCookie(response, outcome.refreshToken, remember);
  }
  // Without a refresh token the session simply ends when the access token
  // expires (fail-safe). The failure is already logged by `loginWithPassword`.

  return response;
}
