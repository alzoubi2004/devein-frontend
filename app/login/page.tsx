import { Suspense } from "react";
import type { Metadata } from "next";
import AuthGateSkeleton from "@/components/AuthGateSkeleton";
import LoginForm from "@/components/LoginForm";
import SignedInCard from "@/components/SignedInCard";
import { getSignedInUsername } from "@/lib/session";

export const metadata: Metadata = {
  title: "Sign in - DEVE Initiative",
};

// Opts this segment out of instant-navigation validation (Cache Components).
export const instant = false;

async function LoginGate() {
  const username = await getSignedInUsername();

  if (username) {
    // نغلف بطاقة تسجيل الخروج بالخلفية والسنترة عشان تطلع بنص الشاشة
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#070B14] px-4 py-10">
        <SignedInCard username={username} />
      </main>
    );
  }

  // الفورم تبعك جاهز وفيه كلاسات الخلفية تبعته، فبنرجعه مباشرة بدون تغليف!
  return <LoginForm />;
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[#070B14] px-4 py-10">
          <AuthGateSkeleton />
        </main>
      }
    >
      <LoginGate />
    </Suspense>
  );
}