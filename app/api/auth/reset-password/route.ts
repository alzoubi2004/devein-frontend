import type { NextRequest } from "next/server";
import { clearSessionCookies, getGraphqlUrl, wpGraphQL } from "@/lib/auth-server";
import { enforceRateLimits, rateLimitResponse } from "@/lib/rate-limit";
import {
  failure,
  getClientIp,
  guardPost,
  jsonResponse,
  readJsonObject,
} from "@/lib/security";

/**
 * POST /api/auth/reset-password   body: { key, login, password }
 *
 * Completes the recovery flow started by /api/auth/forgot-password using the
 * key + login pair WordPress put in the email link (WPGraphQL `resetUserPassword`).
 */

const RESET_MUTATION = /* GraphQL */ `
  mutation ResetUserPassword($key: String!, $login: String!, $password: String!) {
    resetUserPassword(input: { key: $key, login: $login, password: $password }) {
      user {
        id
      }
    }
  }
`;

const MAX_KEY_LENGTH = 128;
const MAX_LOGIN_LENGTH = 254;
const MAX_PASSWORD_LENGTH = 128;

const INVALID_LINK_MESSAGE =
  "This reset link is invalid or has expired. Request a new one.";

// Same policy as registration and the profile form.
function isStrongPassword(value: string): boolean {
  return (
    value.length >= 8 &&
    value.length <= MAX_PASSWORD_LENGTH &&
    /[a-z]/.test(value) &&
    /[A-Z]/.test(value) &&
    /\d/.test(value) &&
    /[^A-Za-z0-9]/.test(value)
  );
}

export async function POST(req: NextRequest) {
  const blocked = guardPost(req);
  if (blocked) return blocked;

  // Guessing reset keys is the attack here, so the per-IP throttle is mandatory.
  const limit = await enforceRateLimits([["reset:ip", getClientIp(req)]]);
  if (limit.status !== "ok") return rateLimitResponse(limit, failure);

  const endpoint = getGraphqlUrl();
  if (!endpoint) return jsonResponse(failure("Server configuration error."), 500);

  const parsed = await readJsonObject(req);
  if (!parsed.ok) return parsed.response;

  const key = typeof parsed.body.key === "string" ? parsed.body.key.trim() : "";
  const login = typeof parsed.body.login === "string" ? parsed.body.login.trim() : "";
  const password =
    typeof parsed.body.password === "string" ? parsed.body.password : "";

  if (!key || !login || key.length > MAX_KEY_LENGTH || login.length > MAX_LOGIN_LENGTH) {
    return jsonResponse(failure(INVALID_LINK_MESSAGE, { invalidLink: true }), 400);
  }

  if (!isStrongPassword(password)) {
    return jsonResponse(
      failure("Your new password doesn't meet every requirement yet.", {
        errors: { password: "Your new password doesn't meet every requirement yet." },
      }),
      400,
    );
  }

  try {
    const result = await wpGraphQL<{
      resetUserPassword?: { user?: { id?: string } | null } | null;
    }>(endpoint, RESET_MUTATION, { key, login, password });

    if (result.status >= 500 || result.body === null) {
      return jsonResponse(failure("Unable to reach the account service."), 502);
    }

    if (result.body.errors?.length || !result.body.data?.resetUserPassword) {
      const raw = (result.body.errors?.[0]?.message ?? "").toLowerCase();
      console.error("[reset-password] resetUserPassword failed:", raw || "(no message)");

      // Key/link problems are checked first: WordPress phrases them as
      // "Invalid password reset key", which also contains the word "password".
      if (/key|expired|link|invalid/.test(raw)) {
        return jsonResponse(failure(INVALID_LINK_MESSAGE, { invalidLink: true }), 400);
      }
      if (raw.includes("password")) {
        return jsonResponse(
          failure("That password isn't allowed.", {
            errors: { password: "That password isn't allowed." },
          }),
          400,
        );
      }
      return jsonResponse(failure(INVALID_LINK_MESSAGE, { invalidLink: true }), 400);
    }
  } catch (error) {
    console.error("[reset-password] WordPress unreachable:", error);
    return jsonResponse(failure("Unable to reach the account service."), 502);
  }

  const response = jsonResponse({ success: true, ok: true });
  // Drop any session this browser still holds so nobody stays signed in on a
  // password the owner just replaced.
  clearSessionCookies(response);
  return response;
}
