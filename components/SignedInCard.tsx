"use client";

import { useCallback, useRef, useState } from "react";
import type { PointerEvent } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Loader2,
  LogOut,
  TriangleAlert,
  UserRound,
} from "lucide-react";

interface SignedInCardProps {
  username: string;
}

function useSpotlight() {
  const cardRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);

  const onPointerMove = useCallback((event: PointerEvent<HTMLDivElement>) => {
    const card = cardRef.current;
    const glow = glowRef.current;
    if (!card || !glow) return;

    const rect = card.getBoundingClientRect();
    glow.style.setProperty("--mx", `${event.clientX - rect.left}px`);
    glow.style.setProperty("--my", `${event.clientY - rect.top}px`);
    glow.style.opacity = "1";
  }, []);

  const onPointerLeave = useCallback(() => {
    if (glowRef.current) glowRef.current.style.opacity = "0";
  }, []);

  return { cardRef, glowRef, onPointerMove, onPointerLeave };
}

export default function SignedInCard({ username }: SignedInCardProps) {
  const { cardRef, glowRef, onPointerMove, onPointerLeave } = useSpotlight();

  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogout = async () => {
    if (isBusy) return;

    setIsBusy(true);
    setError(null);

    try {
      const response = await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(`Logout failed with status ${response.status}`);
      }

      // تحويل مباشر من المتصفح يتجاوز طابور راوتر Next.js وكاش كروم بالكامل
      window.location.replace("/login");
    } catch {
      setError("We couldn't sign you out. Check your connection and try again.");
      setIsBusy(false);
    }
  };

  return (
    <div
      ref={cardRef}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      className="relative w-full max-w-md overflow-hidden rounded-3xl border border-white/10 bg-zinc-950/40 p-8 shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-10"
    >
      {/* Mouse spotlight */}
      <div
        ref={glowRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300"
        style={{
          background:
            "radial-gradient(520px circle at var(--mx, 50%) var(--my, 50%), rgba(74,123,224,0.15), transparent 60%)",
        }}
      />

      <div className="relative z-10 flex flex-col items-center text-center">
        <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-white/10 bg-white/5 text-[#7FA3EE] shadow-[0_0_48px_-12px_rgba(74,123,224,0.6)]">
          <UserRound aria-hidden="true" className="h-10 w-10" />
        </div>

        <h1 className="mt-6 max-w-full break-all text-2xl font-bold tracking-tight text-white">
          {username}
        </h1>

        <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-xs font-medium text-emerald-300">
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full bg-emerald-400"
          />
          You are currently signed in
        </p>

        <div className="mt-8 w-full space-y-3">
          <Link
            href="/profile"
            prefetch={false}
            aria-disabled={isBusy}
            tabIndex={isBusy ? -1 : undefined}
            className={`group inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#4A7BE0] px-6 py-3 text-sm font-semibold text-white shadow-[0_8px_30px_-8px_rgba(74,123,224,0.6)] transition hover:bg-[#5B8AEC] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#4A7BE0]/30 ${
              isBusy ? "pointer-events-none opacity-50" : ""
            }`}
          >
            Go to Profile
            <ArrowRight
              aria-hidden="true"
              className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
            />
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            disabled={isBusy}
            aria-busy={isBusy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-6 py-3 text-sm font-semibold text-white/80 transition hover:border-red-400/30 hover:bg-red-400/10 hover:text-red-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-400/15 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-white/10 disabled:hover:bg-white/5 disabled:hover:text-white/80"
          >
            {isBusy ? (
              <>
                <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                Signing out…
              </>
            ) : (
              <>
                <LogOut aria-hidden="true" className="h-4 w-4" />
                Log Out
              </>
            )}
          </button>
        </div>

        {error ? (
          <div
            role="alert"
            className="mt-5 flex w-full items-start gap-3 rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-left text-sm text-red-200"
          >
            <TriangleAlert
              aria-hidden="true"
              className="mt-0.5 h-4 w-4 shrink-0"
            />
            <span>{error}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}