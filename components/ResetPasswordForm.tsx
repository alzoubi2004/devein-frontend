"use client";

/**
 * ResetPasswordForm: step 2 of password recovery.
 *
 * `resetKey` and `login` come from the link WordPress emailed; the server page
 * reads them from the URL and passes them down as props. They are only ever
 * sent to POST /api/auth/reset-password (never stored, never logged client-side).
 */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { FormEvent, MouseEvent } from "react";

interface ResetPasswordFormProps {
  resetKey: string | null;
  login: string | null;
}

const PASSWORD_RULES: ReadonlyArray<{
  id: string;
  label: string;
  test: (value: string) => boolean;
}> = [
  { id: "length", label: "At least 8 characters", test: (v) => v.length >= 8 },
  { id: "lower", label: "One lowercase letter", test: (v) => /[a-z]/.test(v) },
  { id: "upper", label: "One uppercase letter", test: (v) => /[A-Z]/.test(v) },
  { id: "number", label: "One number", test: (v) => /\d/.test(v) },
  { id: "symbol", label: "One symbol", test: (v) => /[^A-Za-z0-9]/.test(v) },
];

type View = "form" | "invalid-link" | "done";

export default function ResetPasswordForm({ resetKey, login }: ResetPasswordFormProps) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<View>(resetKey && login ? "form" : "invalid-link");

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

  const passedRules = PASSWORD_RULES.map((rule) => rule.test(password));
  const allRulesPassed = passedRules.every(Boolean);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading || !resetKey || !login) return;
    setError(null);

    if (!allRulesPassed) {
      setError("Your new password doesn't meet every requirement yet.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords don't match.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ key: resetKey, login, password }),
      });

      const data = (await response.json().catch(() => null)) as {
        success?: boolean;
        message?: string;
        invalidLink?: boolean;
        errors?: { password?: string };
      } | null;

      if (response.ok && data?.success) {
        setPassword("");
        setConfirm("");
        setView("done");
        return;
      }

      if (data?.invalidLink) {
        setView("invalid-link");
        return;
      }

      setError(
        data?.errors?.password ??
          data?.message ??
          (response.status === 429
            ? "Too many attempts. Please try again later."
            : "We couldn't reset your password. Please try again."),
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

  const linkButtonClass =
    "flex w-full items-center justify-center rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-medium text-slate-200 transition-all duration-300 hover:border-[#4A7BE0]/60 hover:bg-[#4A7BE0]/10 hover:text-white";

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

        {view === "invalid-link" && (
          <div role="alert" className="space-y-6 text-center">
            <h1 className="text-2xl font-bold tracking-tight text-white">
              This link can&apos;t be used
            </h1>
            <p className="text-sm text-slate-400">
              The reset link is invalid or has expired. Request a new one to continue.
            </p>
            <Link href="/forgot-password" className={linkButtonClass}>
              Request a new link
            </Link>
          </div>
        )}

        {view === "done" && (
          <div role="status" className="space-y-6 text-center">
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Password updated
            </h1>
            <p className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-4 text-sm text-emerald-200">
              Your password has been changed. You can now sign in with it.
            </p>
            <Link href="/login" className={linkButtonClass}>
              Continue to sign in
            </Link>
          </div>
        )}

        {view === "form" && (
          <>
            <header className="mb-8 text-center">
              <h1 className="text-3xl font-bold tracking-tight text-white">
                Choose a <span className="text-[#7FA3F0]">new password</span>
              </h1>
              <p className="mt-2 text-sm text-slate-400">
                Pick a strong password you don&apos;t use anywhere else.
              </p>
            </header>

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
                  htmlFor="reset-password"
                  className="mb-2 block text-sm font-medium text-slate-300"
                >
                  New password
                </label>
                <div className="relative">
                  <input
                    id="reset-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={password}
                    disabled={loading}
                    placeholder="••••••••"
                    onChange={(event) => {
                      setPassword(event.target.value);
                      if (error) setError(null);
                    }}
                    className={`${inputClass} pr-20`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute inset-y-0 right-0 flex w-20 items-center justify-center text-xs font-medium text-slate-400 transition-colors hover:text-[#7FA3F0]"
                  >
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>

                <ul className="mt-3 grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-2" aria-label="Password requirements">
                  {PASSWORD_RULES.map((rule, index) => (
                    <li
                      key={rule.id}
                      className={passedRules[index] ? "text-emerald-300" : "text-slate-500"}
                    >
                      <span aria-hidden="true">{passedRules[index] ? "✓" : "○"}</span>{" "}
                      {rule.label}
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <label
                  htmlFor="reset-confirm"
                  className="mb-2 block text-sm font-medium text-slate-300"
                >
                  Confirm new password
                </label>
                <input
                  id="reset-confirm"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={confirm}
                  disabled={loading}
                  placeholder="••••••••"
                  onChange={(event) => {
                    setConfirm(event.target.value);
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
                {loading ? "Updating..." : "Update password"}
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  );
}
