import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import SessionKeeper from "@/components/SessionKeeper";
import ProfileForm from "@/components/ProfileForm";
import { getAccountSession } from "@/lib/account-session";

export const metadata: Metadata = {
  title: "Profile",
  robots: { index: false, follow: false },
};
export const instant = false;

export default async function ProfilePage() {
  const result = await getAccountSession();
  if (result.status === "guest") redirect("/login");

  if (result.status === "authenticated") {
    return (
      <>
        <SessionKeeper expiresAt={result.expiresAt} canRefresh={result.canRefresh} />
        <ProfileForm initialUser={result.user} membership={result.membership} />
      </>
    );
  }

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-[#080A09] px-4 py-10 text-[#F8FAFC] sm:py-16">
      <div
        role="alert"
        className="mx-auto w-full max-w-md rounded-2xl border border-slate-800/80 bg-[#0B0F0D]/75 p-8 text-center shadow-2xl shadow-black/40 backdrop-blur-xl"
      >
        <h1 className="text-lg font-semibold text-[#F8FAFC]">
          We couldn&apos;t load your profile
        </h1>
        <p className="mt-2 text-sm text-[#94A3B8]">
          The account service didn&apos;t respond. Try again in a moment.
        </p>
        <Link
          href="/profile"
          className="mt-6 inline-flex items-center justify-center rounded-xl border border-blue-500/50 bg-[#1D4ED8] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_0_20px_-6px_rgba(59,130,246,0.9)] transition hover:bg-[#2563EB] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3B82F6]/40"
        >
          Try again
        </Link>
      </div>
    </main>
  );
}
