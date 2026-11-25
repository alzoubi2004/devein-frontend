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
 *   401 -> the session is over: /login on protected pages, callback on public pages
 *   other / network error -> keep the session, retry soon (backend hiccup)
 */
import { useEffect, useRef } from "react";

interface SessionKeeperProps {
  /** Unix timestamp (seconds) at which the current access token expires. */
  expiresAt?: number | null;
  canRefresh?: boolean;
  /** Public pages can reload themselves instead of redirecting to Login. */
  onSessionExpired?: () => void;
  onUnavailable?: () => void;
  onRenewed?: () => void;
}

const RENEW_BEFORE_EXPIRY_SECONDS = 60;
const MIN_DELAY_MS = 5_000;
const RETRY_DELAY_MS = 30_000;
const FALLBACK_DELAY_MS = 4 * 60_000;

export default function SessionKeeper({
  expiresAt,
  canRefresh = true,
  onSessionExpired,
  onUnavailable,
  onRenewed,
}: SessionKeeperProps) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextRunRef = useRef<number>(0);
  const inFlightRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    const expire = () => {
      if (onSessionExpired) onSessionExpired();
      else window.location.replace("/login");
    };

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
      // An access-only session remains valid until expiry. Calling the refresh
      // endpoint early would return 401 even while its access token is valid.
      if (!canRefresh) {
        expire();
        return;
      }
      inFlightRef.current = true;

      try {
        const response = await fetch("/api/auth/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });

        if (cancelled) return;

        if (response.status === 401) {
          // Hard navigation: drops all client state tied to the dead session.
          expire();
          return;
        }

        if (!response.ok) {
          onUnavailable?.();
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
        onRenewed?.();
      } catch {
        if (!cancelled) {
          onUnavailable?.();
          schedule(RETRY_DELAY_MS);
        }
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
      schedule(
        msUntilExpiry - (canRefresh ? RENEW_BEFORE_EXPIRY_SECONDS * 1000 : 0),
      );
    } else {
      schedule(
        FALLBACK_DELAY_MS + (canRefresh ? 0 : RENEW_BEFORE_EXPIRY_SECONDS * 1000),
      );
    }

    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      controller.abort();
      clearTimer();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [expiresAt, canRefresh, onSessionExpired, onUnavailable, onRenewed]);

  return null;
}
