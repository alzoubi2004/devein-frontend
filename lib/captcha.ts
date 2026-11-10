/**
 * lib/captcha.ts
 *
 * Server-side verification of Cloudflare Turnstile tokens (registration CAPTCHA).
 *
 * Fail-closed: if the secret is missing or Cloudflare cannot be reached the
 * outcome is "unavailable" and the caller must reject the request. There is
 * intentionally no development bypass in code; use Cloudflare's published test
 * keys locally instead (see .env.example).
 *
 * Env: TURNSTILE_SECRET_KEY (server only). The public site key lives in
 * NEXT_PUBLIC_TURNSTILE_SITE_KEY and is only used by the widget.
 */

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const MAX_TOKEN_LENGTH = 2048; // Cloudflare documents a 2048 character maximum

export type CaptchaOutcome = "ok" | "failed" | "unavailable";

export async function verifyTurnstileToken(
  token: unknown,
  ip: string,
): Promise<CaptchaOutcome> {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) {
    console.error("[captcha] TURNSTILE_SECRET_KEY is not set. Failing closed.");
    return "unavailable";
  }

  if (typeof token !== "string" || token.length === 0 || token.length > MAX_TOKEN_LENGTH) {
    return "failed";
  }

  const form = new URLSearchParams({ secret, response: token });
  if (ip !== "unknown") form.set("remoteip", ip);

  try {
    const response = await fetch(VERIFY_URL, {
      method: "POST",
      body: form,
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });

    if (!response.ok) {
      console.error("[captcha] Turnstile verification endpoint returned", response.status);
      return "unavailable";
    }

    const data = (await response.json()) as {
      success?: boolean;
      "error-codes"?: string[];
    };

    if (data.success === true) return "ok";

    const codes = data["error-codes"] ?? [];
    // A bad/missing secret is OUR misconfiguration, not the visitor's fault.
    if (codes.includes("missing-input-secret") || codes.includes("invalid-input-secret")) {
      console.error("[captcha] Turnstile rejected the configured secret key:", codes);
      return "unavailable";
    }

    return "failed";
  } catch (error) {
    console.error("[captcha] Turnstile verification failed:", error);
    return "unavailable";
  }
}
