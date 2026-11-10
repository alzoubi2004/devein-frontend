import type { NextRequest, NextResponse } from "next/server";
import {
  authenticateRequest,
  clearSessionCookies,
  getGraphqlUrl,
  setAccessCookie,
  verifyPassword,
  wpGraphQL,
  type AuthResult,
  type WpResponse,
} from "@/lib/auth-server";
import { enforceRateLimits, rateLimitResponse } from "@/lib/rate-limit";
import { failure, guardPost, jsonResponse, readJsonObject } from "@/lib/security";

/**
 * POST /api/profile/update
 *
 * Request body (JSON, only changed fields are sent by <ProfileForm />):
 *   { firstName?, lastName?, email?, username?, currentPassword?, newPassword? }
 *
 * Security model (Zero Trust):
 *  - The user being modified is ALWAYS the one resolved from the validated
 *    session (`authenticateRequest`). Any `id` in the payload is ignored, which
 *    closes the IDOR hole of the previous version.
 *  - Changing the email or the password requires `currentPassword`, verified
 *    against WordPress before any mutation runs (rate limited separately).
 *  - Unknown payload keys are ignored (strict allow-list), including the legacy
 *    `password` alias that used to bypass the current-password check.
 *  - Raw WordPress/GraphQL error strings never reach the client.
 */

const UPDATE_MUTATION = /* GraphQL */ `
  mutation UpdateUserProfile($input: UpdateUserInput!) {
    updateUser(input: $input) {
      user {
        firstName
        lastName
        email
        username
      }
    }
  }
`;

type FieldKey =
  | "firstName"
  | "lastName"
  | "email"
  | "username"
  | "currentPassword"
  | "newPassword";
type FieldErrors = Partial<Record<FieldKey, string>>;

// Keep these in sync with components/ProfileForm.tsx
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_RE = /^[A-Za-z0-9._-]{3,60}$/;
const MAX_NAME_LENGTH = 60;
const MAX_EMAIL_LENGTH = 254;
const MAX_PASSWORD_LENGTH = 128;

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

/** Reads an optional string field; flags non-string values instead of coercing. */
function optionalString(
  body: Record<string, unknown>,
  key: FieldKey,
  errors: FieldErrors,
  { trim }: { trim: boolean },
): string | undefined {
  const value = body[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    errors[key] = "Invalid value.";
    return undefined;
  }
  return trim ? value.trim() : value;
}

/** Translates WordPress mutation errors into safe, field-level responses. */
function mapUpdateError(raw: string): {
  status: number;
  message: string;
  errors?: FieldErrors;
} {
  const m = raw.toLowerCase();
  const taken = /exist|already|taken|in use|used/.test(m);

  if (/expired|invalid token|jwt|not authenticated|must be logged in/.test(m)) {
    return { status: 401, message: "Your session has expired. Please sign in again." };
  }
  if (m.includes("email")) {
    return taken
      ? {
          status: 409,
          message: "That email is already in use.",
          errors: { email: "This email is already in use." },
        }
      : {
          status: 400,
          message: "Please enter a valid email address.",
          errors: { email: "Enter a valid email address." },
        };
  }
  if (m.includes("nickname") || m.includes("username")) {
    return taken
      ? {
          status: 409,
          message: "That username is already taken.",
          errors: { username: "This username is already taken." },
        }
      : {
          status: 400,
          message: "That username isn't allowed.",
          errors: { username: "This username isn't allowed." },
        };
  }
  if (m.includes("password")) {
    return {
      status: 400,
      message: "That password isn't allowed.",
      errors: { newPassword: "That password isn't allowed." },
    };
  }
  if (/not allowed|permission|sorry|cannot|can't/.test(m)) {
    return { status: 403, message: "You're not allowed to make this change." };
  }
  return { status: 400, message: "We couldn't save your changes. Try again." };
}

function authFailureResponse(
  auth: Extract<AuthResult, { ok: false }>,
): NextResponse {
  const message =
    auth.status === 401
      ? "Your session has expired. Please sign in again."
      : auth.status === 502
        ? "We couldn't reach the account service. Try again."
        : "Server configuration error.";

  const response = jsonResponse(failure(message), auth.status);
  if (auth.clearCookies) clearSessionCookies(response);
  return response;
}

export async function POST(req: NextRequest) {
  // 1. CSRF (Origin) + Content-Type enforcement.
  const blocked = guardPost(req);
  if (blocked) return blocked;

  // 2. Authenticate. Identity comes from the session, never from the payload.
  const auth = await authenticateRequest(req);
  if (!auth.ok) return authFailureResponse(auth);
  const { ctx } = auth;

  /** Every response goes through here so a silently renewed token is persisted. */
  const reply = (
    body: Record<string, unknown>,
    status = 200,
  ): NextResponse => {
    const response = jsonResponse(body, status);
    if (ctx.renewedToken) setAccessCookie(response, ctx.renewedToken);
    return response;
  };

  // 3. Per-user throttle (keyed by the verified WordPress user id).
  const limit = await enforceRateLimits([["profile:user", ctx.viewerId]]);
  if (limit.status !== "ok") return rateLimitResponse(limit, failure);

  const endpoint = getGraphqlUrl();
  if (!endpoint) return reply(failure("Server configuration error."), 500);

  const parsed = await readJsonObject(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.body;

  // 4. Strict allow-list + validation.
  const errors: FieldErrors = {};
  const firstName = optionalString(body, "firstName", errors, { trim: true });
  const lastName = optionalString(body, "lastName", errors, { trim: true });
  const email = optionalString(body, "email", errors, { trim: true });
  const username = optionalString(body, "username", errors, { trim: true });
  const currentPassword = optionalString(body, "currentPassword", errors, { trim: false });
  const newPassword = optionalString(body, "newPassword", errors, { trim: false });

  if (firstName !== undefined && firstName.length > MAX_NAME_LENGTH) {
    errors.firstName = `First name must be ${MAX_NAME_LENGTH} characters or fewer.`;
  }
  if (lastName !== undefined && lastName.length > MAX_NAME_LENGTH) {
    errors.lastName = `Last name must be ${MAX_NAME_LENGTH} characters or fewer.`;
  }
  if (email !== undefined && (!EMAIL_RE.test(email) || email.length > MAX_EMAIL_LENGTH)) {
    errors.email = "Enter a valid email address.";
  }
  if (username !== undefined && !USERNAME_RE.test(username)) {
    errors.username = "Use 3 to 60 letters, numbers, dots, dashes or underscores.";
  }
  if (newPassword !== undefined) {
    if (!isStrongPassword(newPassword)) {
      errors.newPassword = "Your new password doesn't meet every requirement yet.";
    } else if (currentPassword !== undefined && newPassword === currentPassword) {
      errors.newPassword = "Choose a password different from your current one.";
    }
  }
  if (currentPassword !== undefined && currentPassword.length > MAX_PASSWORD_LENGTH) {
    errors.currentPassword = "Your current password is incorrect.";
  }

  if (Object.keys(errors).length > 0) {
    return reply(failure("Check the highlighted fields and try again.", { errors }), 400);
  }

  // An email equal to the current one is not a change.
  const emailChanged =
    email !== undefined && email.toLowerCase() !== ctx.email.toLowerCase();
  const passwordChanged = newPassword !== undefined;
  const hasProfileChange =
    firstName !== undefined || lastName !== undefined || username !== undefined;

  if (!emailChanged && !passwordChanged && !hasProfileChange) {
    return reply(failure("There is nothing to update."), 400);
  }

  // 5. Sensitive operations require the current password, verified server-side.
  if (emailChanged || passwordChanged) {
    if (!currentPassword) {
      return reply(
        failure("Enter your current password to confirm this change.", {
          errors: { currentPassword: "Enter your current password to confirm this change." },
        }),
        400,
      );
    }

    // The check below is a password oracle: throttle it hard, per user.
    const passwordLimit = await enforceRateLimits([
      ["profile:password-check", ctx.viewerId],
    ]);
    if (passwordLimit.status !== "ok") {
      return rateLimitResponse(passwordLimit, failure);
    }

    const verdict = await verifyPassword(ctx.username, currentPassword);
    if (verdict === "invalid") {
      return reply(
        failure("Your current password is incorrect.", {
          errors: { currentPassword: "Your current password is incorrect." },
        }),
        400,
      );
    }
    if (verdict === "unreachable") {
      return reply(failure("We couldn't reach the account service. Try again."), 502);
    }
    if (verdict === "config") {
      return reply(failure("Server configuration error."), 500);
    }
  }

  // 6. Build the mutation input. `id` is derived from the session ONLY.
  const input: Record<string, string> = { id: ctx.viewerId };
  if (firstName !== undefined) input.firstName = firstName;
  if (lastName !== undefined) input.lastName = lastName;
  if (emailChanged && email !== undefined) input.email = email;
  if (passwordChanged && newPassword !== undefined) input.password = newPassword;
  // WPGraphQL rejects `username` on updateUser, so the handle is stored as the
  // user's nickname (existing behaviour, unchanged in this phase).
  if (username !== undefined) input.nickname = username;

  let result: WpResponse<{
    updateUser?: {
      user?: {
        firstName?: string | null;
        lastName?: string | null;
        email?: string | null;
        username?: string | null;
      } | null;
    } | null;
  }>;
  try {
    result = await wpGraphQL<{
      updateUser?: {
        user?: {
          firstName?: string | null;
          lastName?: string | null;
          email?: string | null;
          username?: string | null;
        } | null;
      } | null;
    }>(endpoint, UPDATE_MUTATION, { input }, ctx.token);
  } catch (error) {
    console.error("[profile] WordPress unreachable:", error);
    return reply(failure("We couldn't reach the account service. Try again."), 502);
  }

  if (!result.body) {
    return reply(failure("Unexpected response from the account service."), 502);
  }

  if (result.body.errors?.length || !result.body.data?.updateUser?.user) {
    const raw = result.body.errors?.[0]?.message ?? "";
    console.error("[profile] updateUser failed:", raw || "(no message)");
    const mapped = mapUpdateError(raw);

    const response = jsonResponse(
      failure(mapped.message, mapped.errors ? { errors: mapped.errors } : {}),
      mapped.status,
    );
    if (mapped.status === 401) clearSessionCookies(response);
    else if (ctx.renewedToken) setAccessCookie(response, ctx.renewedToken);
    return response;
  }

  const updated = result.body.data.updateUser.user;
  return reply({
    ok: true,
    success: true,
    user: {
      firstName: updated.firstName ?? "",
      lastName: updated.lastName ?? "",
      email: updated.email ?? "",
      username: updated.username ?? "",
    },
  });
}
