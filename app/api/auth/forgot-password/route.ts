import type { NextRequest } from "next/server";
import { getGraphqlUrl, wpGraphQL } from "@/lib/auth-server";
import { enforceRateLimits, rateLimitResponse } from "@/lib/rate-limit";
import {
  failure,
  getClientIp,
  guardPost,
  jsonResponse,
  readJsonObject,
} from "@/lib/security";

/**
 * POST /api/auth/forgot-password   body: { identifier }  (username or email)
 *
 * Triggers WordPress's own reset email (WPGraphQL `sendPasswordResetEmail`).
 *
 * Anti-enumeration: the response is IDENTICAL whether or not an account
 * matches, and the per-account throttle is applied silently (it never changes
 * the response). Only the per-IP throttle can answer 429, because that decision
 * does not depend on the account.
 */

// WPGraphQL always answers success for this mutation, so only `success` is selected.
const SEND_RESET_MUTATION = /* GraphQL */ `
  mutation SendPasswordResetEmail($username: String!) {
    sendPasswordResetEmail(input: { username: $username }) {
      success
    }
  }
`;

const GENERIC_SUCCESS = {
  success: true,
  ok: true,
  message:
    "If an account matches, we've sent password reset instructions to its email address.",
};

const MAX_IDENTIFIER_LENGTH = 254;

export async function POST(req: NextRequest) {
  const blocked = guardPost(req);
  if (blocked) return blocked;

  const ipLimit = await enforceRateLimits([["forgot:ip", getClientIp(req)]]);
  if (ipLimit.status !== "ok") return rateLimitResponse(ipLimit, failure);

  const endpoint = getGraphqlUrl();
  if (!endpoint) return jsonResponse(failure("Server configuration error."), 500);

  const parsed = await readJsonObject(req);
  if (!parsed.ok) return parsed.response;

  const identifier =
    typeof parsed.body.identifier === "string" ? parsed.body.identifier.trim() : "";
  if (!identifier || identifier.length > MAX_IDENTIFIER_LENGTH) {
    return jsonResponse(failure("Enter your username or email address."), 400);
  }

  // Silent per-account throttle: when exceeded we skip the email but answer the
  // same generic success, so an attacker learns nothing and cannot mail-bomb a victim.
  const accountLimit = await enforceRateLimits([["forgot:account", identifier]]);
  if (accountLimit.status === "limited") {
    return jsonResponse(GENERIC_SUCCESS);
  }
  if (accountLimit.status === "unavailable") {
    return rateLimitResponse(accountLimit, failure);
  }

  try {
    const result = await wpGraphQL<{
      sendPasswordResetEmail?: { success?: boolean | null } | null;
    }>(endpoint, SEND_RESET_MUTATION, { username: identifier });

    if (result.status >= 500 || result.body === null) {
      console.error("[forgot-password] WordPress returned status", result.status);
      return jsonResponse(failure("Unable to reach the account service."), 502);
    }

    if (result.body.errors?.length) {
      // Logged for operators, never shown to the visitor.
      console.error(
        "[forgot-password] sendPasswordResetEmail errors:",
        result.body.errors[0]?.message ?? "(no message)",
      );
    }
  } catch (error) {
    console.error("[forgot-password] WordPress unreachable:", error);
    return jsonResponse(failure("Unable to reach the account service."), 502);
  }

  return jsonResponse(GENERIC_SUCCESS);
}
