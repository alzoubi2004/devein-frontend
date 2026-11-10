import { Suspense } from "react";
import type { Metadata } from "next";
import AuthGateSkeleton from "@/components/AuthGateSkeleton";
import RegisterForm from "@/components/RegisterForm";
import SignedInCard from "@/components/SignedInCard";
import { getSignedInUsername } from "@/lib/session";

export const metadata: Metadata = {
  title: "Create account",
};

// Opts this segment out of instant-navigation validation (Cache Components).
// The session check below is request-time work, so it stays inside <Suspense>.
export const instant = false;

async function RegisterGate() {
  const username = await getSignedInUsername();

  if (username) {
    return <SignedInCard username={username} />;
  }

  return <RegisterForm />;
}

export default function RegisterPage() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#070B14] px-4 py-12">
      {/* Ambient brand glows (shared by skeleton, signed-in card and form) */}
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[30rem] w-[30rem] -translate-x-1/2 rounded-full bg-[#1E3F87]/25 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-48 -right-24 h-[26rem] w-[26rem] rounded-full bg-[#4A7BE0]/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-40 -left-32 h-[22rem] w-[22rem] rounded-full bg-[#1E3F87]/25 blur-3xl" />

      {/* z-10 keeps the card above the glows regardless of what it renders */}
      <div className="relative z-10 flex w-full justify-center">
        <Suspense fallback={<AuthGateSkeleton />}>
          <RegisterGate />
        </Suspense>
      </div>
    </main>
  );
}
