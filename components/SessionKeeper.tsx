"use client";

/**
 * SessionKeeper: invisible component that keeps a signed-in tab authenticated.
 *
 * The access token lives in an HttpOnly cookie, so JavaScript cannot read it
 * (by design). The server therefore tells us WHEN it expires (`expiresAt`, a
 * Unix timestamp in seconds) and this component calls POST /api/auth/refresh a
 * little before that moment, then reschedules itself from the response.
 *
 * It also renews right away when a sleeping tab becomes visible again, because
 * timers are throttled while the tab is in the background.
 *
 * Outcomes of a refresh call:
 *   200 -> schedule the next renewal
 *   401 -> the session is really over: send the visitor to /login
 *   other / network error -> keep the session, retry soon (backend hiccup)
 */
import { useEffect, useRef } from "react";

interface SessionKeeperProps {
  /** Unix timestamp (seconds) at which the current access token expires. */
  expiresAt?: number | null;
}

const RENEW_BEFORE_EXPIRY_SECONDS = 60;
const MIN_DELAY_MS = 5_000;
const RETRY_DELAY_MS = 30_000;
const FALLBACK_DELAY_MS = 4 * 60_000;

export default function SessionKeeper({ expiresAt }: SessionKeeperProps) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextRunRef = useRef<number>(0);
  const inFlightRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    const clearTimer = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
    };

    const schedule = (delayMs: number) => {
      clearTimer();
      const delay = Math.max(MIN_DELAY_MS, delayMs);
      nextRunRef.current = Date.now() + delay;
      timerRef.current = setTimeout(() => void renew(), delay);
    };

    const renew = async () => {
      if (cancelled || inFlightRef.current) return;
      inFlightRef.current = true;

      try {
        const response = await fetch("/api/auth/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          cache: "no-store",
        });

        if (cancelled) return;

        if (response.status === 401) {
          // Hard navigation: drops all client state tied to the dead session.
          window.location.replace("/login");
          return;
        }

        if (!response.ok) {
          schedule(RETRY_DELAY_MS);
          return;
        }

        const data = (await response.json().catch(() => null)) as {
          expiresIn?: number;
        } | null;
        const lifetimeMs =
          typeof data?.expiresIn === "number" && data.expiresIn > 0
            ? data.expiresIn * 1000
            : FALLBACK_DELAY_MS + RENEW_BEFORE_EXPIRY_SECONDS * 1000;

        schedule(lifetimeMs - RENEW_BEFORE_EXPIRY_SECONDS * 1000);
      } catch {
        if (!cancelled) schedule(RETRY_DELAY_MS);
      } finally {
        inFlightRef.current = false;
      }
    };

    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      // If the scheduled renewal should already have happened, do it now.
      if (Date.now() >= nextRunRef.current - 1_000) void renew();
    };

    // First schedule: derived from the server-provided expiry when available.
    if (typeof expiresAt === "number" && Number.isFinite(expiresAt)) {
      const msUntilExpiry = expiresAt * 1000 - Date.now();
      schedule(msUntilExpiry - RENEW_BEFORE_EXPIRY_SECONDS * 1000);
    } else {
      schedule(FALLBACK_DELAY_MS);
    }

    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearTimer();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [expiresAt]);

  return null;
}
