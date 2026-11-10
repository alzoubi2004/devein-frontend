import { Suspense } from "react";
import type { Metadata } from "next";
import AuthGateSkeleton from "@/components/AuthGateSkeleton";
import ResetPasswordForm from "@/components/ResetPasswordForm";

export const metadata: Metadata = {
  title: "Choose a new password - DEVE Initiative",
  robots: { index: false, follow: false },
  // The reset key lives in this page's URL: never leak it through the Referer header.
  referrer: "no-referrer",
};

// Reading searchParams is request-time work (Cache Components), so it stays inside <Suspense>.
export const instant = false;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstValue(value: string | string[] | undefined): string | null {
  const single = Array.isArray(value) ? value[0] : value;
  return single && single.trim() ? single.trim() : null;
}

async function ResetGate({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;

  return (
    <ResetPasswordForm
      resetKey={firstValue(params.key)}
      login={firstValue(params.login)}
    />
  );
}

export default function ResetPasswordPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[#070B14] px-4 py-10">
          <AuthGateSkeleton />
        </main>
      }
    >
      <ResetGate searchParams={searchParams} />
    </Suspense>
  );
}
