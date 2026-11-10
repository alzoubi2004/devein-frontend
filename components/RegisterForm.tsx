"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import TurnstileWidget from "@/components/TurnstileWidget";
import {
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";

// Redirects must be relative paths (never hardcoded absolute/LAN URLs).
const SUCCESS_REDIRECT_URL = "/profile";

/* ----------------------------- Validation ----------------------------- */

type FieldName =
| "firstName"
| "lastName"
| "username"
| "email"
| "password"
| "confirmPassword";

type Values = Record<FieldName, string>;
type FieldErrors = Partial<Record<FieldName, string>>;

const EMPTY_VALUES: Values = {
  firstName: "",
  lastName: "",
  username: "",
  email: "",
  password: "",
  confirmPassword: "",
};

const FIELD_ORDER: FieldName[] = [
  "firstName",
"lastName",
"username",
"email",
"password",
"confirmPassword",
];

// Keep these in sync with app/api/auth/register/route.ts
const USERNAME_REGEX = /^[A-Za-z0-9_.-]{3,60}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const PASSWORD_RULES = [
  { id: "length", label: "At least 8 characters", test: (p: string) => p.length >= 8 },
  { id: "number", label: "One number", test: (p: string) => /\d/.test(p) },
  { id: "upper", label: "One uppercase letter", test: (p: string) => /[A-Z]/.test(p) },
  { id: "lower", label: "One lowercase letter", test: (p: string) => /[a-z]/.test(p) },
  { id: "special", label: "One special symbol", test: (p: string) => /[^A-Za-z0-9\s]/.test(p) },
] as const;

const STRENGTH = [
  { label: "", bar: "", text: "text-slate-500" },
{ label: "Weak", bar: "bg-red-500", text: "text-red-400" },
{ label: "Fair", bar: "bg-orange-500", text: "text-orange-400" },
{ label: "Good", bar: "bg-yellow-400", text: "text-yellow-300" },
{ label: "Strong", bar: "bg-emerald-500", text: "text-emerald-400" },
] as const;

type StrengthLevel = 0 | 1 | 2 | 3 | 4;

function getStrengthLevel(metRules: number): StrengthLevel {
  if (metRules === 0) return 0;
  if (metRules <= 2) return 1;
  if (metRules === 3) return 2;
  if (metRules === 4) return 3;
  return 4;
}

function getClientError(name: FieldName, v: Values): string | undefined {
  const value = v[name];
  switch (name) {
    case "firstName":
      return value.trim() ? undefined : "First name is required.";
    case "lastName":
      return value.trim() ? undefined : "Last name is required.";
    case "username":
      if (!value.trim()) return "Username is required.";
      if (!USERNAME_REGEX.test(value.trim()))
        return "Use 3–60 letters, numbers, dots, dashes or underscores.";
    return undefined;
    case "email":
      if (!value.trim()) return "Email is required.";
      if (!EMAIL_REGEX.test(value.trim())) return "Enter a valid email address.";
      return undefined;
    case "password":
      return value ? undefined : "Password is required.";
    case "confirmPassword":
      if (!value) return "Please confirm your password.";
      return value === v.password ? undefined : "Passwords do not match.";
  }
}

/* ------------------------------ Styling ------------------------------- */

const INPUT_BASE =
"w-full rounded-xl border bg-white/5 px-4 py-3 text-sm text-white placeholder:text-slate-500 " +
"transition-all duration-300 focus:bg-white/[0.08] focus:outline-none focus:ring-4 " +
"disabled:cursor-not-allowed disabled:opacity-60";
      const INPUT_OK =
      "border-white/10 hover:border-white/20 focus:border-[#4A7BE0] focus:ring-[#4A7BE0]/20";
const INPUT_ERROR =
"border-red-500/50 hover:border-red-500/70 focus:border-red-400 focus:ring-red-500/20";

/* ----------------------------- Subcomponents --------------------------- */

function EyeIcon({ open }: { open: boolean }) {
  return open ? (
    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.1A9.8 9.8 0 0112 5c5 0 9 4 10 7a11.6 11.6 0 01-3.1 4.4M6.6 6.6A11.5 11.5 0 002 12c1 3 5 7 10 7a9.7 9.7 0 004.2-.9" />
    </svg>
  ) : (
    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function Spinner() {
  return (
    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
    <path className="opacity-90" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
    </svg>
  );
}

type FieldProps = {
  id: FieldName;
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur: () => void;
  error?: string;
  disabled: boolean;
  autoComplete: string;
  maxLength: number;
  placeholder?: string;
  type?: string;
  trailing?: ReactNode;
  children?: ReactNode;
};

function Field({
  id,
  label,
  value,
  onChange,
  onBlur,
  error,
  disabled,
  autoComplete,
  maxLength,
  placeholder,
  type = "text",
  trailing,
  children,
}: FieldProps) {
  // Remember the last message so the collapse animation doesn't flash empty text.
  const lastError = useRef("");
  if (error) lastError.current = error;

  return (
    <div>
    <label htmlFor={id} className="mb-2 block text-sm font-medium text-slate-300">
    {label}
    </label>
    <div className="relative">
    <input
    id={id}
    name={id}
    type={type}
    value={value}
    disabled={disabled}
    autoComplete={autoComplete}
    maxLength={maxLength}
    placeholder={placeholder}
    aria-invalid={Boolean(error)}
    aria-describedby={error ? `${id}-error` : undefined}
    onChange={(e) => onChange(e.target.value)}
    onBlur={onBlur}
    className={`${INPUT_BASE} ${error ? INPUT_ERROR : INPUT_OK} ${trailing ? "pr-12" : ""}`}
    />
    {trailing}
    </div>
    <div
    aria-hidden={!error}
    className={`grid transition-all duration-200 ease-out motion-reduce:transition-none ${
      error ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
    }`}
    >
    <div className="overflow-hidden">
    <p id={`${id}-error`} role={error ? "alert" : undefined} className="pt-1.5 text-xs text-red-400">
    {error ?? lastError.current}
    </p>
    </div>
    </div>
    {children}
    </div>
  );
}

/* ------------------------------ Component ------------------------------ */

type Notice = { kind: "error" | "success"; message: string; visible: boolean };

type RegisterResponse = {
  success?: boolean;
  authenticated?: boolean;
  message?: string;
  fieldErrors?: FieldErrors;
};

export default function RegisterForm() {
  const router = useRouter();

  const [values, setValues] = useState<Values>(EMPTY_VALUES);
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  const [showPasswords, setShowPasswords] = useState(false);
  const [status, setStatus] = useState<"idle" | "submitting" | "success">("idle");
  const [mounted, setMounted] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [notice, setNotice] = useState<Notice>({ kind: "error", message: "", visible: false });

  // CAPTCHA (Cloudflare Turnstile). A token is single-use, so after every failed
  // attempt we bump `captchaReset` to make the widget issue a fresh one.
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaReset, setCaptchaReset] = useState(0);

  const cardRef = useRef<HTMLElement>(null);
  const redirectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true));
    return () => {
      cancelAnimationFrame(id);
      if (redirectTimer.current) clearTimeout(redirectTimer.current);
    };
  }, []);

  /* ---- Derived validation state ---- */
  const loading = status !== "idle";
  const ruleResults = PASSWORD_RULES.map((rule) => ({ ...rule, met: rule.test(values.password) }));
  const metCount = ruleResults.filter((r) => r.met).length;
  const allRulesMet = metCount === PASSWORD_RULES.length;
  const level = getStrengthLevel(metCount);
  const passwordsMatch = values.confirmPassword.length > 0 && values.confirmPassword === values.password;

  const clientErrors: FieldErrors = {};
  for (const name of FIELD_ORDER) {
    const err = getClientError(name, values);
    if (err) clientErrors[name] = err;
  }

  const formValid = Object.keys(clientErrors).length === 0 && allRulesMet;
  const canSubmit = formValid && Boolean(captchaToken) && !loading;

  function visibleError(name: FieldName): string | undefined {
    if (serverErrors[name]) return serverErrors[name];
    if (name === "password") return undefined; // the checklist covers it
    if (name === "confirmPassword") return values.confirmPassword ? clientErrors.confirmPassword : undefined;
    return touched[name] ? clientErrors[name] : undefined;
  }

  /* ---- Handlers ---- */
  const showNotice = (kind: Notice["kind"], message: string) =>
  setNotice({ kind, message, visible: true });
  const hideErrorNotice = () =>
  setNotice((prev) => (prev.visible && prev.kind === "error" ? { ...prev, visible: false } : prev));

  const setField = (name: FieldName, value: string) => {
    setValues((prev) => ({ ...prev, [name]: value }));
    setServerErrors((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
    hideErrorNotice();
  };

  const markTouched = (name: FieldName) =>
  setTouched((prev) => (prev[name] ? prev : { ...prev, [name]: true }));

  function handleMouseMove(e: ReactMouseEvent<HTMLElement>) {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    el.style.setProperty("--my", `${e.clientY - rect.top}px`);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canSubmit) return;

    hideErrorNotice();
    setServerErrors({});
    setStatus("submitting");

    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          firstName: values.firstName.trim(),
                             lastName: values.lastName.trim(),
                             username: values.username.trim(),
                             email: values.email.trim(),
                             password: values.password,
          captchaToken,
        }),
      });

      const data: RegisterResponse | null = await res.json().catch(() => null);

      if (!res.ok || !data?.success) {
        if (data?.fieldErrors) setServerErrors(data.fieldErrors);
        showNotice(
          "error",
          data?.message ??
          (data?.fieldErrors
          ? "Please fix the highlighted fields."
          : "Registration failed. Please try again.")
        );
        setStatus("idle");
        setCaptchaToken(null);
        setCaptchaReset((n) => n + 1);
        return;
      }

      // Keep the loading state on during navigation to prevent double submits.
      setStatus("success");

      if (data.authenticated) {
        showNotice("success", "Account created! Redirecting…");
        window.location.href = SUCCESS_REDIRECT_URL;
        return;
      }

      // Registered, but no session was issued (e.g. account awaiting approval).
      showNotice("success", data.message ?? "Account created. Please sign in.");
      redirectTimer.current = setTimeout(() => router.push("/login"), 2500);
    } catch {
      showNotice("error", "Network error. Please check your connection and try again.");
      setStatus("idle");
      setCaptchaToken(null);
      setCaptchaReset((n) => n + 1);
    }
  }

  /* ---- Render ---- */
  const passwordToggle = (
    <button
    type="button"
    onClick={() => setShowPasswords((v) => !v)}
    disabled={loading}
    aria-label={showPasswords ? "Hide passwords" : "Show passwords"}
    className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-xl text-slate-400 transition-colors hover:text-[#7FA3F0] focus:outline-none focus-visible:text-[#7FA3F0]"
    >
    <EyeIcon open={showPasswords} />
    </button>
  );

  const passwordType = showPasswords ? "text" : "password";

  // The page (app/register/page.tsx) owns the <main> shell, background and ambient
  // glows so the skeleton, SignedInCard and this form all share one layout.
  return (
    <section
    ref={cardRef}
    onMouseMove={handleMouseMove}
    onMouseEnter={() => setHovering(true)}
    onMouseLeave={() => setHovering(false)}
    className={`relative w-full max-w-xl rounded-3xl border border-white/10 bg-zinc-950/40 shadow-[0_0_80px_-20px_rgba(74,123,224,0.35)] backdrop-blur-xl transition-all duration-700 ease-out motion-reduce:transition-none ${
      mounted ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
    }`}
    >
    {/* Mouse-tracking spotlight (behind the content) */}
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
    <div
    className={`absolute inset-0 transition-opacity duration-500 ${hovering ? "opacity-100" : "opacity-0"}`}
    style={{
      background:
      "radial-gradient(420px circle at var(--mx, 50%) var(--my, 50%), rgba(74, 123, 224, 0.15), transparent 70%)",
    }}
    />
    </div>

    {/* Top highlight line */}
    <div className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-[#4A7BE0]/70 to-transparent" />

    <div className="relative z-10 p-8 sm:p-10">
    {/* Logo */}


    <header className="mb-8 text-center">
    <h1 className="text-2xl font-semibold tracking-tight text-white">
    Create your <span className="text-[#7FA3F0]">account</span>
    </h1>
    <p className="mt-2 text-sm text-slate-400">Fill in your details to get started.</p>
    </header>

    {/* Animated notice banner */}
    <div
    aria-live="polite"
    aria-hidden={!notice.visible}
    className={`grid transition-all duration-300 ease-out motion-reduce:transition-none ${
      notice.visible ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
    }`}
    >
    <div className="overflow-hidden">
    <div className="pb-5">
    <div
    className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${
      notice.kind === "error"
      ? "border-red-500/30 bg-red-500/10 text-red-200"
      : "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
    }`}
    >
    {notice.kind === "error" ? (
      <svg className="mt-0.5 h-4 w-4 shrink-0 text-red-400" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-4a1 1 0 00-1 1v3a1 1 0 002 0V7a1 1 0 00-1-1zm0 8a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" />
      </svg>
    ) : (
      <svg className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.7-9.3a1 1 0 00-1.4-1.4L9 10.6 7.7 9.3a1 1 0 00-1.4 1.4l2 2a1 1 0 001.4 0l4-4z" clipRule="evenodd" />
      </svg>
    )}
    <span>{notice.message}</span>
    </div>
    </div>
    </div>
    </div>

    <form onSubmit={handleSubmit} noValidate className="space-y-5">
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
    <Field
    id="firstName"
    label="First name"
    value={values.firstName}
    onChange={(v) => setField("firstName", v)}
    onBlur={() => markTouched("firstName")}
    error={visibleError("firstName")}
    disabled={loading}
    autoComplete="given-name"
    maxLength={50}
    placeholder="Jane"
    />
    <Field
    id="lastName"
    label="Last name"
    value={values.lastName}
    onChange={(v) => setField("lastName", v)}
    onBlur={() => markTouched("lastName")}
    error={visibleError("lastName")}
    disabled={loading}
    autoComplete="family-name"
    maxLength={50}
    placeholder="Doe"
    />
    </div>

    <Field
    id="username"
    label="Username"
    value={values.username}
    onChange={(v) => setField("username", v)}
    onBlur={() => markTouched("username")}
    error={visibleError("username")}
    disabled={loading}
    autoComplete="username"
    maxLength={60}
    placeholder="janedoe"
    />

    <Field
    id="email"
    label="Email"
    type="email"
    value={values.email}
    onChange={(v) => setField("email", v)}
    onBlur={() => markTouched("email")}
    error={visibleError("email")}
    disabled={loading}
    autoComplete="email"
    maxLength={254}
    placeholder="you@example.com"
    />

    <Field
    id="password"
    label="Password"
    type={passwordType}
    value={values.password}
    onChange={(v) => setField("password", v)}
    onBlur={() => markTouched("password")}
    error={visibleError("password")}
    disabled={loading}
    autoComplete="new-password"
    maxLength={128}
    placeholder="••••••••"
    trailing={passwordToggle}
    >
    {/* Strength meter */}
    <div className="mt-3 flex items-center gap-3">
    <div
    role="progressbar"
    aria-label="Password strength"
    aria-valuemin={0}
    aria-valuemax={4}
    aria-valuenow={level}
    className="flex flex-1 gap-1.5"
    >
    {[1, 2, 3, 4].map((segment) => (
      <span
      key={segment}
      className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${
        segment <= level ? STRENGTH[level].bar : "bg-white/10"
      }`}
      />
    ))}
    </div>
    <span
    className={`w-14 text-right text-xs font-medium transition-colors duration-300 ${STRENGTH[level].text}`}
    >
    {STRENGTH[level].label}
    </span>
    </div>

    {/* Rules checklist */}
    <ul className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2" aria-label="Password requirements">
    {ruleResults.map((rule) => (
      <li
      key={rule.id}
      className={`flex items-center gap-2 text-xs transition-colors duration-300 ${
        rule.met ? "text-emerald-400" : "text-slate-500"
      }`}
      >
      <span
      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-all duration-300 ${
        rule.met ? "border-emerald-500/60 bg-emerald-500/20" : "border-white/15 bg-white/5"
      }`}
      >
      <svg
      className={`h-2.5 w-2.5 transition-all duration-300 ${
        rule.met ? "scale-100 opacity-100" : "scale-50 opacity-0"
      }`}
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden="true"
      >
      <path strokeLinecap="round" strokeLinejoin="round" d="M2.5 6.5l2.2 2.2L9.5 3.8" />
      </svg>
      </span>
      <span>
      {rule.label}
      <span className="sr-only">{rule.met ? " (met)" : " (not met)"}</span>
      </span>
      </li>
    ))}
    </ul>
    </Field>

    <Field
    id="confirmPassword"
    label="Confirm password"
    type={passwordType}
    value={values.confirmPassword}
    onChange={(v) => setField("confirmPassword", v)}
    onBlur={() => markTouched("confirmPassword")}
    error={visibleError("confirmPassword")}
    disabled={loading}
    autoComplete="new-password"
    maxLength={128}
    placeholder="••••••••"
    >
    {passwordsMatch && (
      <p className="pt-1.5 text-xs text-emerald-400">Passwords match</p>
    )}
    </Field>

    <TurnstileWidget
    onToken={setCaptchaToken}
    resetSignal={captchaReset}
    className="flex justify-center"
    />

    <div className="space-y-3 pt-1">
    <button
    type="submit"
    disabled={!canSubmit}
    className="group relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-gradient-to-r from-[#1E3F87] to-[#4A7BE0] px-4 py-3 text-sm font-semibold text-white shadow-[0_10px_30px_-10px_rgba(74,123,224,0.8)] transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_14px_40px_-8px_rgba(74,123,224,0.9)] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#4A7BE0]/40 active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-70 disabled:shadow-none disabled:hover:translate-y-0 disabled:hover:shadow-none"
    >
    {/* Shine sweep */}
    <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/20 to-transparent transition-transform duration-700 group-hover:translate-x-full group-disabled:hidden" />
    {loading ? (
      <>
      <Spinner />
      <span className="relative">
      {status === "success" ? "Redirecting…" : "Creating account…"}
      </span>
      </>
    ) : (
      <span className="relative">Create account</span>
    )}
    </button>

    <p
    className={`text-center text-xs text-slate-500 transition-opacity duration-300 ${
      !canSubmit && !loading ? "opacity-100" : "opacity-0"
    }`}
    aria-hidden={canSubmit || loading}
    >
    Complete every field, meet all password rules and pass the security check to continue.
    </p>
    </div>
    </form>

    <p className="mt-6 text-center text-sm text-slate-400">
    Already have an account?{" "}
    <Link
    href="/login"
    aria-disabled={loading}
    tabIndex={loading ? -1 : undefined}
    className={`font-medium text-[#7FA3F0] transition-colors hover:text-white hover:underline focus:outline-none focus-visible:underline ${
      loading ? "pointer-events-none opacity-50" : ""
    }`}
    >
    Sign in
    </Link>
    </p>
    </div>
    </section>
  );
}
