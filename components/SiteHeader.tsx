"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, CircleUserRound, Crown, Loader2, LogOut } from "lucide-react";
import type { HeaderState, HeaderUser } from "@/lib/account-presentation";

interface SiteHeaderProps {
  state: HeaderState;
  onLogout?: () => void;
  logoutDisabled?: boolean;
  loggingOut?: boolean;
  onRetry?: () => void;
}

const blueHoverGlow =
  "transition-[filter] duration-300 ease-out group-hover:[filter:drop-shadow(0_0_5px_rgba(59,130,246,0.6))_drop-shadow(0_0_11px_rgba(29,78,216,0.32))]";

function DeveLogo({ className = "" }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <span
      className={`group inline-flex items-center gap-2 sm:gap-2.5 ${className}`}
    >
      <svg
        viewBox="0 0 48 68"
        className="h-10 aspect-[48/68] shrink-0 overflow-visible sm:h-12"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`${id}-blue`} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#2563EB" />
            <stop offset="1" stopColor="#1D4ED8" />
          </linearGradient>
          <linearGradient id={`${id}-slate`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#64748B" />
            <stop offset="1" stopColor="#334155" />
          </linearGradient>
        </defs>
        <g fill={`url(#${id}-slate)`}>
          {/* top-left */}
          <path d="M22 40 V14 Q21.2 36 3 40 Z" />
          {/* bottom-left */}
          <path d="M22 44 V66 Q21.2 48 3 44 Z" />
          {/* bottom-right */}
          <path d="M26 44 V66 Q26.8 48 45 44 Z" />
        </g>
        {/* top-right (royal blue) — glows on hover */}
        <path
          d="M26 40 V2 Q26.9 36 45 40 Z"
          fill={`url(#${id}-blue)`}
          className={blueHoverGlow}
        />
      </svg>

      <span className="inline-flex flex-col leading-none">
        <span
          className={`font-logo text-xl font-black tracking-wide text-[#1D4ED8] sm:text-[1.7rem] ${blueHoverGlow}`}
        >
          DEVE
        </span>
        <span
          className="font-logo mt-0.5 flex w-0 min-w-full justify-between text-[0.5rem] font-extrabold text-[#64748B] sm:text-[0.58rem]"
          aria-label="Initiative"
        >
          {"Initiative".split("").map((c, i) => (
            <span key={i} aria-hidden="true">
              {c}
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/*  <Header /> + profile dropdown                                              */
/* -------------------------------------------------------------------------- */

const uiLabel = "font-body font-semibold uppercase tracking-[0.06em]";

function ProfileMenu({
  user,
  onLogout,
  logoutDisabled,
  loggingOut,
}: {
  user: HeaderUser;
  onLogout: () => void;
  logoutDisabled: boolean;
  loggingOut: boolean;
}) {
  const [open, setOpen] = useState<boolean>(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const itemBase = `${uiLabel} deve-focus flex w-full items-center gap-3 rounded-lg px-3 py-3 text-start text-[0.68rem] transition-colors`;

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`${uiLabel} deve-focus flex min-h-[40px] items-center gap-2 rounded-full border border-slate-700/70 bg-white/[0.03] py-1 pe-2.5 ps-1 text-[0.62rem] text-[#F8FAFC] backdrop-blur-md transition hover:border-blue-500/60 hover:shadow-[0_0_18px_-4px_rgba(59,130,246,0.6)] sm:pe-3 sm:text-[0.68rem] ${
          user.membership === "vip" ? "border-[#E59A3C]/40" : ""
        }`}
      >
        <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full border border-slate-700 bg-slate-900">
          <CircleUserRound
            className="h-4 w-4 text-[#94A3B8]"
            aria-hidden="true"
          />
          {user.membership === "vip" && (
            <span
              className="absolute -end-0.5 -top-0.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-[#E59A3C] shadow-[0_0_10px_2px_rgba(229,154,60,0.55)]"
              title="VIP"
            >
              <Crown className="h-2 w-2 text-[#080A09]" aria-hidden="true" />
            </span>
          )}
        </span>
        <span className="max-w-[5.5rem] truncate sm:max-w-[10rem]">
          {user.name}
        </span>
        {user.membership === "vip" && (
          <span className="hidden rounded border border-[#E59A3C]/50 px-1 py-px text-[0.55rem] text-[#E59A3C] sm:inline">
            VIP
          </span>
        )}
        <ChevronDown
          className={`h-3.5 w-3.5 text-[#94A3B8] transition-transform ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute end-0 top-[calc(100%+0.5rem)] w-[min(15rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-slate-800/80 bg-[#0B0F0D]/85 p-1.5 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.8)] backdrop-blur-xl"
        >
          <Link
            href="/profile"
            role="menuitem"
            onClick={() => setOpen(false)}
            className={`${itemBase} text-[#F8FAFC] hover:bg-white/[0.05]`}
          >
            <CircleUserRound
              className="h-4 w-4 text-[#94A3B8]"
              aria-hidden="true"
            />
            Profile
          </Link>
          <a
            href="#"
            role="menuitem"
            className={`${itemBase} text-[#E59A3C] hover:bg-[#E59A3C]/10 hover:shadow-[0_0_20px_-8px_rgba(229,154,60,0.9)]`}
          >
            <Crown className="h-4 w-4" aria-hidden="true" />
            VIP Subscription
          </a>
          <div className="mx-2 my-1 h-px bg-slate-800/80" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onLogout();
            }}
            disabled={logoutDisabled}
            aria-busy={loggingOut}
            className={`${itemBase} text-[#EF4444] hover:bg-[#EF4444]/10 disabled:cursor-not-allowed disabled:opacity-50`}
          >
            {loggingOut ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <LogOut className="h-4 w-4" aria-hidden="true" />
            )}
            {loggingOut ? "Logging out…" : "Logout"}
          </button>
        </div>
      )}
    </div>
  );
}

export default function SiteHeader({
  state,
  onLogout,
  logoutDisabled = false,
  loggingOut = false,
  onRetry,
}: SiteHeaderProps) {
  const pathname = usePathname();
  const isHome = pathname === "/";

  // Smart logo navigation: on "/" go to About, anywhere else go Home.
  const logoHref = isHome ? "/about" : "/";
  const logoTitle = isHome ? "Go to About Us" : "Go to Homepage";

  return (
    <header className="sticky top-0 z-50 w-full border-b border-slate-800/60 bg-[#080A09]/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-2 px-3 sm:h-[4.5rem] sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center">
          <Link
            href={logoHref}
            title={logoTitle}
            aria-label={`DEVE Initiative — ${logoTitle}`}
            className="deve-focus rounded-md"
          >
            <DeveLogo />
          </Link>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          {state.status === "loading" ? (
            <div role="status" aria-label="Loading account" className="h-10 w-28 animate-pulse rounded-full bg-white/[0.04]" />
          ) : state.status === "unavailable" ? (
            <div className="flex items-center gap-2 text-[0.62rem] text-[#94A3B8] sm:text-xs">
              <span role="status">Account unavailable</span>
              <button type="button" onClick={onRetry} className="deve-focus rounded px-1 py-2 text-[#F8FAFC]">Retry</button>
            </div>
          ) : state.status === "authenticated" ? (
            <ProfileMenu
              user={state.user}
              onLogout={onLogout ?? (() => {})}
              logoutDisabled={logoutDisabled || !onLogout}
              loggingOut={loggingOut}
            />
          ) : (
            <>
              <Link
                href="/login"
                className={`${uiLabel} deve-focus inline-flex min-h-[40px] items-center rounded-lg border border-slate-700/70 bg-white/[0.03] px-2.5 text-[0.62rem] text-[#F8FAFC] backdrop-blur-md transition hover:border-blue-500/60 hover:shadow-[0_0_18px_-4px_rgba(59,130,246,0.6)] sm:px-4 sm:text-[0.68rem]`}
              >
                Login
              </Link>
              <Link
                href="/register"
                className={`${uiLabel} deve-focus inline-flex min-h-[40px] items-center rounded-lg border border-blue-500/50 bg-[#1D4ED8] px-2.5 text-[0.62rem] text-white shadow-[0_0_20px_-6px_rgba(59,130,246,0.9)] transition hover:bg-[#2563EB] sm:px-4 sm:text-[0.68rem]`}
              >
                Register
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

