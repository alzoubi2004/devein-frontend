import type { NextRequest } from "next/server";
import {
  getGraphqlUrl,
  loginWithPassword,
  setAccessCookie,
  setRefreshCookie,
  wpGraphQL,
  type WpResponse,
} from "@/lib/auth-server";
import { verifyTurnstileToken } from "@/lib/captcha";
import { enforceRateLimits, rateLimitResponse } from "@/lib/rate-limit";
import {
  failure,
  getClientIp,
  guardPost,
  jsonResponse,
  readJsonObject,
} from "@/lib/security";

const REGISTER_MUTATION = /* GraphQL */ `
  mutation RegisterUser(
    $username: String!
    $email: String!
    $password: String!
    $firstName: String!
    $lastName: String!
  ) {
    registerUser(
      input: {
        clientMutationId: "register"
        username: $username
        email: $email
        password: $password
        firstName: $firstName
        lastName: $lastName
      }
    ) {
      clientMutationId
    }
  }
`;

/* ------------------------------- Types -------------------------------- */

type FieldErrors = Partial<
  Record<"firstName" | "lastName" | "username" | "email" | "password", string>
>;

type Values = {
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  password: string;
};

/* ----------------------------- Validation ----------------------------- */

// Keep these in sync with components/RegisterForm.tsx
const USERNAME_REGEX = /^[A-Za-z0-9_.-]{3,60}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function validate(body: Record<string, unknown>): {
  values: Values;
  fieldErrors: FieldErrors;
} {
  const values: Values = {
    firstName: readString(body.firstName).trim(),
    lastName: readString(body.lastName).trim(),
    username: readString(body.username).trim(),
    email: readString(body.email).trim(),
    password: readString(body.password),
  };

  const fieldErrors: FieldErrors = {};

  if (!values.firstName || values.firstName.length > 50)
    fieldErrors.firstName = "Enter a valid first name.";
  if (!values.lastName || values.lastName.length > 50)
    fieldErrors.lastName = "Enter a valid last name.";
  if (!USERNAME_REGEX.test(values.username))
    fieldErrors.username = "Use 3–60 letters, numbers, dots, dashes or underscores.";
  if (!EMAIL_REGEX.test(values.email) || values.email.length > 254)
    fieldErrors.email = "Enter a valid email address.";

  const p = values.password;
  if (
    p.length < 8 ||
    p.length > 128 ||
    !/\d/.test(p) ||
    !/[A-Z]/.test(p) ||
    !/[a-z]/.test(p) ||
    !/[^A-Za-z0-9\s]/.test(p)
  ) {
    fieldErrors.password = "Password does not meet the requirements.";
  }

  return { values, fieldErrors };
}

/** Translate WordPress/WPGraphQL registration errors into safe, friendly messages. */
function mapRegisterError(raw: string): {
  status: number;
  message: string;
  fieldErrors?: FieldErrors;
} {
  const m = raw.toLowerCase();
  const taken = /exist|already|taken|in use|used/.test(m);

  if (m.includes("username")) {
    return taken
      ? {
          status: 409,
          message: "That username is already taken.",
          fieldErrors: { username: "This username is already taken." },
        }
      : {
          status: 400,
          message: "That username isn't allowed.",
          fieldErrors: { username: "This username isn't allowed." },
        };
  }

  if (m.includes("email")) {
    return taken
      ? {
          status: 409,
          message: "An account with this email already exists.",
          fieldErrors: { email: "An account with this email already exists." },
        }
      : {
          status: 400,
          message: "Please enter a valid email address.",
          fieldErrors: { email: "Enter a valid email address." },
        };
  }

  if (m.includes("registration") && /disabled|not allowed|closed|not enabled/.test(m)) {
    return { status: 403, message: "Registration is currently disabled." };
  }

  return { status: 400, message: "We couldn't create your account. Please try again." };
}

/* -------------------------------- Handler ------------------------------ */

export async function POST(req: NextRequest) {
  // 1. CSRF (Origin) + Content-Type enforcement.
  const blocked = guardPost(req);
  if (blocked) return blocked;

  // 2. Distributed per-IP throttle (Upstash Redis).
  const ip = getClientIp(req);
  const limit = await enforceRateLimits([["register:ip", ip]]);
  if (limit.status !== "ok") return rateLimitResponse(limit, failure);

  // 3. Fail-closed configuration check (no hardcoded fallback URL).
  const endpoint = getGraphqlUrl();
  if (!endpoint) {
    return jsonResponse(failure("Server configuration error."), 500);
  }

  const parsed = await readJsonObject(req);
  if (!parsed.ok) return parsed.response;

  // 4. Field validation.
  const { values, fieldErrors } = validate(parsed.body);
  if (Object.keys(fieldErrors).length > 0) {
    return jsonResponse(
      failure("Please fix the highlighted fields.", { fieldErrors }),
      400,
    );
  }

  // 5. CAPTCHA (Cloudflare Turnstile). Verified BEFORE touching WordPress.
  const captcha = await verifyTurnstileToken(parsed.body.captchaToken, ip);
  if (captcha === "unavailable") {
    return jsonResponse(
      failure("Registration is temporarily unavailable. Please try again later."),
      503,
    );
  }
  if (captcha === "failed") {
    return jsonResponse(
      failure("Security check failed. Please try again.", { captcha: true }),
      400,
    );
  }

  /* Step 1: create the user */
  let registration: WpResponse<{
    registerUser?: { clientMutationId?: string | null } | null;
  }>;
  try {
    registration = await wpGraphQL<{
      registerUser?: { clientMutationId?: string | null } | null;
    }>(endpoint, REGISTER_MUTATION, {
      username: values.username,
      email: values.email,
      password: values.password,
      firstName: values.firstName,
      lastName: values.lastName,
    });
  } catch (error) {
    console.error("[register] WordPress unreachable:", error);
    return jsonResponse(failure("Unable to reach the registration server."), 502);
  }

  if (!registration.body) {
    return jsonResponse(
      failure("Unexpected response from the registration server."),
      502,
    );
  }

  if (registration.body.errors?.length || !registration.body.data?.registerUser) {
    const raw = registration.body.errors?.[0]?.message ?? "";
    // Raw WordPress text stays in the server log; the client only gets mapped copy.
    console.error("[register] registerUser failed:", raw || "(no message)");
    const mapped = mapRegisterError(raw);
    return jsonResponse(
      failure(mapped.message, mapped.fieldErrors ? { fieldErrors: mapped.fieldErrors } : {}),
      mapped.status,
    );
  }

  /* Step 2: sign the new user in (registerUser does not return a session) */
  const login = await loginWithPassword(values.username, values.password);

  if (!login.ok) {
    // The account exists, but no session could be issued (pending approval, etc.).
    return jsonResponse(
      {
        success: true,
        ok: true,
        authenticated: false,
        message: "Account created. Please sign in to continue.",
      },
      201,
    );
  }

  const response = jsonResponse({ success: true, ok: true, authenticated: true }, 201);
  setAccessCookie(response, login.authToken);
  // Registration behaves like a login without "Keep me signed in":
  // the refresh cookie is a browser-session cookie.
  if (login.refreshToken) setRefreshCookie(response, login.refreshToken, false);

  return response;
}
