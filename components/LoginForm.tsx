"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState, useRef } from "react";

// Redirects must be relative paths (never hardcoded absolute/LAN URLs), so the
// app works behind any host, port or reverse proxy.
const SUCCESS_REDIRECT_URL = "/profile";

export default function LoginForm() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [error, setError] = useState({ message: "", visible: false });

  // حالات خاصة بحركة الماوس (Mouse Hover Glow)
  const cardRef = useRef<HTMLDivElement>(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [isHovered, setIsHovered] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  // حساب مكان الماوس نسبة للكارد
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    setMousePos({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  };

  const showError = (message: string) => setError({ message, visible: true });
  const clearError = () =>
    setError((prev) => (prev.visible ? { ...prev, visible: false } : prev));

  async function handleLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (loading) return;
    clearError();

    const trimmed = username.trim();
    if (!trimmed || !password) {
      showError("Please enter your username and password.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ username: trimmed, password, remember }),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.success) {
        showError(data?.message ?? "Sign in failed. Please try again.");
        setLoading(false);
        return;
      }

      window.location.href = SUCCESS_REDIRECT_URL;
    } catch {
      showError("Network error. Please check your connection and try again.");
      setLoading(false);
    }
  }

  const inputClass =
    "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder:text-slate-500 " +
    "transition-all duration-300 hover:border-white/20 focus:border-[#4A7BE0] focus:bg-white/[0.08] " +
    "focus:outline-none focus:ring-4 focus:ring-[#4A7BE0]/20 disabled:cursor-not-allowed disabled:opacity-60";

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#070B14] px-4 py-12">
      {/* هالات الإضاءة الخلفية العامة للموقع */}
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[30rem] w-[30rem] -translate-x-1/2 rounded-full bg-[#1E3F87]/25 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-48 -right-24 h-[26rem] w-[26rem] rounded-full bg-[#4A7BE0]/10 blur-3xl" />

      <section
        ref={cardRef}
        onMouseMove={handleMouseMove}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        className={`group relative w-full max-w-md rounded-3xl border border-white/10 bg-zinc-950/40 p-8 shadow-2xl backdrop-blur-xl transition-all duration-700 ease-out sm:p-10 ${
          mounted ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
        }`}
      >
        {/* هالة تتبع الماوس الخلفية (Mouse Spotlight Glow) */}
        <div
          className="pointer-events-none absolute -inset-px rounded-3xl opacity-0 transition-opacity duration-500 group-hover:opacity-100"
          style={{
            opacity: isHovered ? 1 : 0,
            background: `radial-gradient(350px circle at ${mousePos.x}px ${mousePos.y}px, rgba(74, 123, 224, 0.15), transparent 80%)`,
          }}
        />

        {/* خط توهج علوي خفيف */}
        <div className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-[#4A7BE0]/50 to-transparent" />

        <header className="mb-8 text-center">
          <h1 className="text-3xl font-bold tracking-tight text-white">
            Welcome <span className="text-[#7FA3F0]">back</span>
          </h1>
          <p className="mt-2 text-sm text-slate-400">Sign in to access your dashboard.</p>
        </header>

        {error.visible && (
          <div className="mb-5 flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            <span>{error.message}</span>
          </div>
        )}

        <form onSubmit={handleLogin} noValidate className="space-y-5">
          <div>
            <label className="mb-2 block text-sm font-medium text-slate-300">Username or email</label>
            <input
              type="text"
              value={username}
              disabled={loading}
              placeholder="Enter your username"
              onChange={(e) => {
                setUsername(e.target.value);
                clearError();
              }}
              className={inputClass}
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-slate-300">Password</label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                value={password}
                disabled={loading}
                placeholder="••••••••"
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearError();
                }}
                className={`${inputClass} pr-12`}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-slate-400 hover:text-[#7FA3F0] transition-colors"
              >
                {showPassword ? (
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.1A9.8 9.8 0 0112 5c5 0 9 4 10 7a11.6 11.6 0 01-3.1 4.4M6.6 6.6A11.5 11.5 0 002 12c1 3 5 7 10 7a9.7 9.7 0 004.2-.9" />
                  </svg>
                ) : (
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2.5 text-sm text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="h-4 w-4 rounded bg-white/5 accent-[#4A7BE0] cursor-pointer"
              />
              Keep me signed in
            </label>
            <Link href="/forgot-password" className="text-sm text-[#7FA3F0] hover:text-white hover:underline transition-colors">
              Forgot password?
            </Link>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full relative overflow-hidden rounded-xl bg-gradient-to-r from-[#1E3F87] to-[#4A7BE0] px-4 py-3 text-sm font-semibold text-white shadow-[0_10px_30px_-10px_rgba(74,123,224,0.4)] transition-all hover:-translate-y-0.5 active:translate-y-0 hover:shadow-[0_14px_40px_-8px_rgba(74,123,224,0.6)] disabled:opacity-70 disabled:hover:translate-y-0"
          >
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <svg className="h-4 w-4 animate-spin text-white" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-90" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                </svg>
                Authenticating...
              </span>
            ) : (
              "Sign in"
            )}
          </button>
        </form>

        <div className="my-6 flex items-center gap-4">
          <div className="h-px flex-1 bg-white/10" />
          <span className="text-xs uppercase tracking-widest text-slate-500">New here?</span>
          <div className="h-px flex-1 bg-white/10" />
        </div>

        <Link
          href="/register"
          className="flex w-full items-center justify-center rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-medium text-slate-200 transition-all duration-300 hover:border-[#4A7BE0]/60 hover:bg-[#4A7BE0]/10 hover:text-white"
        >
          Create an account
        </Link>
      </section>
    </main>
  );
}
