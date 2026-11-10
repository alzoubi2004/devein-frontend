"use client";

/**
 * ForgotPasswordForm: step 1 of password recovery.
 *
 * Posts the username/email to /api/auth/forgot-password. The server answers
 * with the same generic message whether or not an account matches, and so does
 * this UI (no "user not found" state exists, on purpose).
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { FormEvent, MouseEvent } from "react";

export default function ForgotPasswordForm() {
  const [identifier, setIdentifier] = useState("");
  const [loading, setLoading] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentMessage, setSentMessage] = useState<string | null>(null);

  // Mouse spotlight (same effect as the login card)
  const cardRef = useRef<HTMLElement>(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });
  const [isHovered, setIsHovered] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => cancelAnimationFrame(id);
  }, []);

  const handleMouseMove = (event: MouseEvent<HTMLElement>) => {
    if (!cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    setMousePos({ x: event.clientX - rect.left, y: event.clientY - rect.top });
  };

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    setError(null);

    const trimmed = identifier.trim();
    if (!trimmed) {
      setError("Enter your username or email address.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ identifier: trimmed }),
      });

      const data = (await response.json().catch(() => null)) as {
        success?: boolean;
        message?: string;
      } | null;

      if (!response.ok || !data?.success) {
        setError(
          data?.message ??
            (response.status === 429
              ? "Too many attempts. Please try again later."
              : "We couldn't process your request. Please try again."),
        );
        return;
      }

      setSentMessage(
        data.message ??
          "If an account matches, we've sent password reset instructions to its email address.",
      );
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder:text-slate-500 " +
    "transition-all duration-300 hover:border-white/20 focus:border-[#4A7BE0] focus:bg-white/[0.08] " +
    "focus:outline-none focus:ring-4 focus:ring-[#4A7BE0]/20 disabled:cursor-not-allowed disabled:opacity-60";

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#070B14] px-4 py-12">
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
        <div
          className="pointer-events-none absolute -inset-px rounded-3xl opacity-0 transition-opacity duration-500"
          style={{
            opacity: isHovered ? 1 : 0,
            background: `radial-gradient(350px circle at ${mousePos.x}px ${mousePos.y}px, rgba(74, 123, 224, 0.15), transparent 80%)`,
          }}
        />
        <div className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-[#4A7BE0]/50 to-transparent" />

        <header className="mb-8 text-center">
          <h1 className="text-3xl font-bold tracking-tight text-white">
            Reset your <span className="text-[#7FA3F0]">password</span>
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            Enter your username or email and we&apos;ll send you a reset link.
          </p>
        </header>

        {sentMessage ? (
          <div role="status" className="space-y-6 text-center">
            <p className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-4 text-sm text-emerald-200">
              {sentMessage}
            </p>
            <p className="text-xs text-slate-500">
              The link expires after a while. Didn&apos;t get an email? Check your spam
              folder, then try again.
            </p>
            <Link
              href="/login"
              className="flex w-full items-center justify-center rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-medium text-slate-200 transition-all duration-300 hover:border-[#4A7BE0]/60 hover:bg-[#4A7BE0]/10 hover:text-white"
            >
              Back to sign in
            </Link>
          </div>
        ) : (
          <>
            {error && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200"
              >
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              <div>
                <label
                  htmlFor="forgot-identifier"
                  className="mb-2 block text-sm font-medium text-slate-300"
                >
                  Username or email
                </label>
                <input
                  id="forgot-identifier"
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={identifier}
                  disabled={loading}
                  placeholder="Enter your username or email"
                  onChange={(event) => {
                    setIdentifier(event.target.value);
                    if (error) setError(null);
                  }}
                  className={inputClass}
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full relative overflow-hidden rounded-xl bg-gradient-to-r from-[#1E3F87] to-[#4A7BE0] px-4 py-3 text-sm font-semibold text-white shadow-[0_10px_30px_-10px_rgba(74,123,224,0.4)] transition-all hover:-translate-y-0.5 active:translate-y-0 hover:shadow-[0_14px_40px_-8px_rgba(74,123,224,0.6)] disabled:opacity-70 disabled:hover:translate-y-0"
              >
                {loading ? "Sending..." : "Send reset link"}
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-slate-400">
              Remembered it?{" "}
              <Link
                href="/login"
                className="text-[#7FA3F0] transition-colors hover:text-white hover:underline"
              >
                Back to sign in
              </Link>
            </p>
          </>
        )}
      </section>
    </main>
  );
}
