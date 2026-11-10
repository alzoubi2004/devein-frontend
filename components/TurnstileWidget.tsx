"use client";

/**
 * TurnstileWidget: Cloudflare Turnstile CAPTCHA for the registration form.
 *
 * - The script is loaded once, on demand, from challenges.cloudflare.com.
 *   If you add a Content-Security-Policy, allow that origin in `script-src`,
 *   `frame-src` and `connect-src`.
 * - The token is single-use. Whenever a submission fails (or succeeds and the
 *   form stays mounted) bump `resetSignal` so the widget issues a fresh one.
 * - Fail-closed: without NEXT_PUBLIC_TURNSTILE_SITE_KEY no token is ever
 *   produced, so the form cannot be submitted.
 */
import { useEffect, useRef, useState } from "react";

interface TurnstileApi {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
}

const SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let scriptPromise: Promise<void> | null = null;

function getTurnstile(): TurnstileApi | undefined {
  return (window as unknown as { turnstile?: TurnstileApi }).turnstile;
}

function loadTurnstileScript(): Promise<void> {
  if (getTurnstile()) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromise = null; // allow a retry on the next mount
      reject(new Error("Turnstile script failed to load"));
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

interface TurnstileWidgetProps {
  /** Receives the token, or null when it expires / errors / is reset. */
  onToken: (token: string | null) => void;
  /** Increment to discard the current token and request a new challenge. */
  resetSignal?: number;
  className?: string;
}

export default function TurnstileWidget({
  onToken,
  resetSignal = 0,
  className,
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

  // Always call the latest callback without re-rendering the widget.
  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    if (!siteKey) return;

    let cancelled = false;

    loadTurnstileScript()
      .then(() => {
        const api = getTurnstile();
        const container = containerRef.current;
        if (cancelled || !api || !container || widgetIdRef.current) return;

        widgetIdRef.current = api.render(container, {
          sitekey: siteKey,
          theme: "dark",
          action: "register",
          callback: (token: string) => onTokenRef.current(token),
          "expired-callback": () => onTokenRef.current(null),
          "error-callback": () => onTokenRef.current(null),
        });
        setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });

    return () => {
      cancelled = true;
      const api = getTurnstile();
      if (api && widgetIdRef.current) {
        try {
          api.remove(widgetIdRef.current);
        } catch {
          /* widget already gone */
        }
      }
      widgetIdRef.current = null;
    };
  }, [siteKey]);

  // Parent asked for a fresh challenge (previous token was consumed or failed).
  useEffect(() => {
    if (resetSignal === 0) return;
    const api = getTurnstile();
    if (api && widgetIdRef.current) {
      onTokenRef.current(null);
      try {
        api.reset(widgetIdRef.current);
      } catch {
        /* ignore: the next render cycle creates a new widget if needed */
      }
    }
  }, [resetSignal]);

  if (!siteKey) {
    return (
      <p
        role="alert"
        className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200"
      >
        The security check is not configured. Registration is unavailable.
      </p>
    );
  }

  return (
    <div className={className}>
      <div ref={containerRef} className="min-h-[65px]" />
      {status === "loading" && (
        <p className="mt-2 text-xs text-slate-500">Loading security check…</p>
      )}
      {status === "error" && (
        <p role="alert" className="mt-2 text-xs text-red-300">
          The security check couldn&apos;t load. Refresh the page and try again.
        </p>
      )}
    </div>
  );
}
