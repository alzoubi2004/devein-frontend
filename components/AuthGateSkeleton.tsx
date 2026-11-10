/**
 * Suspense fallback for /login and /register while the session check runs.
 * Keeps the layout stable and avoids flashing the form to signed-in users.
 */
export default function AuthGateSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="w-full max-w-md rounded-3xl border border-white/10 bg-zinc-950/40 p-8 shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-10"
    >
      <span className="sr-only">Checking your session…</span>
      <div className="flex flex-col items-center" aria-hidden="true">
        <div className="h-20 w-20 animate-pulse rounded-3xl bg-white/5" />
        <div className="mt-6 h-7 w-44 animate-pulse rounded-lg bg-white/5" />
        <div className="mt-3 h-6 w-52 animate-pulse rounded-full bg-white/5" />
        <div className="mt-8 w-full space-y-3">
          <div className="h-12 w-full animate-pulse rounded-xl bg-white/5" />
          <div className="h-12 w-full animate-pulse rounded-xl bg-white/5" />
        </div>
      </div>
    </div>
  );
}
