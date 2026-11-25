"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import SiteHeader from "@/components/SiteHeader";
import SessionKeeper from "@/components/SessionKeeper";
import type { HeaderState } from "@/lib/account-presentation";

export default function HomeHeader({
  state,
  expiresAt,
  canRefresh = false,
}: {
  state: HeaderState;
  expiresAt?: number | null;
  canRefresh?: boolean;
}) {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  // A fresh server result supersedes this failure, even if the name/expiry did
  // not change. Do not let a local outage flag mask successful Retry results.
  const [failedState, setFailedState] = useState<HeaderState | null>(null);
  const logoutInFlight = useRef(false);
  const renewalFailed = useRef(false);

  const onSessionExpired = useCallback(() => {
    // Drop session-bound client state without redirecting this public page.
    window.location.replace("/");
  }, []);
  const onUnavailable = useCallback(() => {
    renewalFailed.current = true;
    setFailedState(state);
  }, [state]);
  const onRenewed = useCallback(() => {
    // Normal renewal needs no extra viewer query. After an outage, verify the
    // identity again before restoring account presentation.
    if (renewalFailed.current) {
      renewalFailed.current = false;
      router.refresh();
    }
  }, [router]);

  const logout = async () => {
    if (logoutInFlight.current) return;
    logoutInFlight.current = true;
    setLoggingOut(true);
    setLogoutError(null);
    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });
      if (!response.ok) throw new Error("Logout failed");
      window.location.replace("/");
    } catch {
      setLogoutError("We couldn't log you out. Try again.");
      logoutInFlight.current = false;
      setLoggingOut(false);
    }
  };

  return (
    <>
      <SiteHeader
        state={failedState === state ? { status: "unavailable" } : state}
        onLogout={logout}
        logoutDisabled={loggingOut}
        loggingOut={loggingOut}
        onRetry={() => router.refresh()}
      />
      {logoutError && (
        <p role="alert" className="relative px-4 py-2 text-center text-sm text-[#EF4444]">
          {logoutError}
        </p>
      )}
      {state.status === "authenticated" && !loggingOut && (
        <SessionKeeper
          expiresAt={expiresAt}
          canRefresh={canRefresh}
          onSessionExpired={onSessionExpired}
          onUnavailable={onUnavailable}
          onRenewed={onRenewed}
        />
      )}
    </>
  );
}
