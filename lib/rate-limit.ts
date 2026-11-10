/**
 * lib/rate-limit.ts
 *
 * Distributed sliding-window rate limiting backed by Upstash Redis, so limits
 * hold across every server instance / serverless invocation.
 *
 * Behaviour matrix (this is the "what happens when Redis is not there" contract):
 *   - Redis configured + healthy      -> shared limits (the intended state).
 *   - Redis configured but erroring   -> per-instance in-memory fallback + loud log.
 *                                        Degraded, but never silently "open".
 *   - Redis NOT configured, dev       -> in-memory limiter (fine for local work).
 *   - Redis NOT configured, production-> FAIL CLOSED (503) unless
 *                                        RATE_LIMIT_ALLOW_MEMORY_FALLBACK=true.
 *
 * Env: UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN
 */
import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

/* -------------------------------------------------------------------------- */
/*  Policies                                                                   */
/* -------------------------------------------------------------------------- */

// Tune limits here only. Windows use the "<number> <s|m|h|d>" format.
const POLICIES = {
  // Credential endpoints
  "login:ip": { limit: 20, window: "15 m" },
  "login:account": { limit: 10, window: "15 m" },
  "register:ip": { limit: 10, window: "1 h" },
  // Password recovery (anti email-bombing / enumeration probing)
  "forgot:ip": { limit: 5, window: "15 m" },
  "forgot:account": { limit: 3, window: "1 h" },
  "reset:ip": { limit: 10, window: "15 m" },
  // Session lifecycle
  "refresh:ip": { limit: 60, window: "15 m" },
  // Authenticated profile mutations (keyed by the verified WordPress user id)
  "profile:user": { limit: 20, window: "15 m" },
  // Current-password verification is a password oracle: keep it very tight.
  "profile:password-check": { limit: 5, window: "15 m" },
} as const;

export type RateLimitPolicy = keyof typeof POLICIES;

export type RateLimitOutcome =
  | { status: "ok" }
  | { status: "limited"; retryAfterSeconds: number }
  | { status: "unavailable" };

const REDIS_TIMEOUT_MS = 2_500;

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                    */
/* -------------------------------------------------------------------------- */

/** Keys never contain raw usernames, emails or IPs. */
function hashIdentifier(value: string): string {
  return createHash("sha256")
    .update(value.trim().toLowerCase())
    .digest("hex")
    .slice(0, 32);
}

function windowToMs(window: string): number {
  const [amount, unit] = window.split(" ");
  const value = Number(amount);
  switch (unit) {
    case "s":
      return value * 1_000;
    case "m":
      return value * 60_000;
    case "h":
      return value * 3_600_000;
    default:
      return value * 86_400_000;
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("rate-limit timeout")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/* -------------------------------------------------------------------------- */
/*  Redis-backed limiter                                                       */
/* -------------------------------------------------------------------------- */

let redisClient: Redis | null | undefined;

function getRedis(): Redis | null {
  if (redisClient !== undefined) return redisClient;
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  redisClient = url && token ? new Redis({ url, token }) : null;
  return redisClient;
}

const limiters = new Map<RateLimitPolicy, Ratelimit>();

function getLimiter(policy: RateLimitPolicy): Ratelimit | null {
  const redis = getRedis();
  if (!redis) return null;

  let limiter = limiters.get(policy);
  if (!limiter) {
    const config = POLICIES[policy];
    limiter = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(config.limit, config.window),
      prefix: `deve:rl:${policy}`,
      analytics: false,
    });
    limiters.set(policy, limiter);
  }
  return limiter;
}

/* -------------------------------------------------------------------------- */
/*  In-memory fallback (per instance)                                          */
/* -------------------------------------------------------------------------- */

interface MemoryEntry {
  hits: number[];
  windowMs: number;
}

const memoryStore = new Map<string, MemoryEntry>();

function memoryCheck(
  key: string,
  limit: number,
  windowMs: number,
): { success: boolean; retryAfterSeconds: number } {
  const now = Date.now();

  if (memoryStore.size > 5_000) {
    for (const [storedKey, entry] of memoryStore) {
      const last = entry.hits[entry.hits.length - 1] ?? 0;
      if (last < now - entry.windowMs) memoryStore.delete(storedKey);
    }
  }

  const entry = memoryStore.get(key) ?? { hits: [], windowMs };
  entry.hits = entry.hits.filter((timestamp) => timestamp > now - windowMs);

  if (entry.hits.length >= limit) {
    memoryStore.set(key, entry);
    const retryAfterMs = entry.hits[0] + windowMs - now;
    return { success: false, retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)) };
  }

  entry.hits.push(now);
  memoryStore.set(key, entry);
  return { success: true, retryAfterSeconds: 0 };
}

/* -------------------------------------------------------------------------- */
/*  Public API                                                                 */
/* -------------------------------------------------------------------------- */

async function checkOne(
  policy: RateLimitPolicy,
  identifier: string,
): Promise<RateLimitOutcome> {
  const config = POLICIES[policy];
  const key = hashIdentifier(identifier);
  const limiter = getLimiter(policy);

  if (limiter) {
    try {
      const result = await withTimeout(limiter.limit(key), REDIS_TIMEOUT_MS);
      if (result.success) return { status: "ok" };
      return {
        status: "limited",
        retryAfterSeconds: Math.max(1, Math.ceil((result.reset - Date.now()) / 1000)),
      };
    } catch (error) {
      console.error(
        `[rate-limit] Redis check failed for "${policy}". Using per-instance fallback:`,
        error,
      );
      // fall through to the in-memory limiter below
    }
  } else if (
    process.env.NODE_ENV === "production" &&
    process.env.RATE_LIMIT_ALLOW_MEMORY_FALLBACK !== "true"
  ) {
    console.error(
      "[rate-limit] UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN are missing in " +
        "production. Failing closed.",
    );
    return { status: "unavailable" };
  }

  const local = memoryCheck(`${policy}:${key}`, config.limit, windowToMs(config.window));
  return local.success
    ? { status: "ok" }
    : { status: "limited", retryAfterSeconds: local.retryAfterSeconds };
}

/**
 * Runs the checks in order and stops at the first one that is not "ok".
 *
 *   const outcome = await enforceRateLimits([["login:ip", ip], ["login:account", username]]);
 *   if (outcome.status !== "ok") return rateLimitResponse(outcome, failure);
 */
export async function enforceRateLimits(
  checks: ReadonlyArray<readonly [RateLimitPolicy, string]>,
): Promise<RateLimitOutcome> {
  for (const [policy, identifier] of checks) {
    const outcome = await checkOne(policy, identifier);
    if (outcome.status !== "ok") return outcome;
  }
  return { status: "ok" };
}

/** Maps a non-ok outcome to a 429 / 503 response in the caller's body shape. */
export function rateLimitResponse(
  outcome: Exclude<RateLimitOutcome, { status: "ok" }>,
  shape: (message: string) => Record<string, unknown>,
): NextResponse {
  if (outcome.status === "limited") {
    return NextResponse.json(
      shape("Too many attempts. Please try again later."),
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(Math.max(1, outcome.retryAfterSeconds)),
        },
      },
    );
  }

  return NextResponse.json(
    shape("Service temporarily unavailable. Please try again shortly."),
    {
      status: 503,
      headers: { "Cache-Control": "no-store", "Retry-After": "30" },
    },
  );
}
