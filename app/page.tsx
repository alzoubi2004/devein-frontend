import type { Metadata } from "next";
import { Suspense } from "react";
import SummaryGrid from "@/components/SummaryGrid";
import HomeForm from "@/components/HomeForm";
import HomeHeader from "@/components/HomeHeader";
import SiteHeader from "@/components/SiteHeader";
import { getAccountSession } from "@/lib/account-session";
import { getHeaderUser } from "@/lib/account-presentation";

export const metadata: Metadata = {
  title: "DEVE Initiative | Analytics Platform",
  description: "Executive intelligence and deep-dive analytics by DEVE Initiative.",
};

export default function HomePage() {
  return (
    <HomeForm
      header={
        <Suspense fallback={<SiteHeader state={{ status: "loading" }} />}>
          <AccountHeader />
        </Suspense>
      }
    >
      <h1 className="font-display mb-8 text-3xl font-semibold sm:text-5xl">Latest summaries</h1>
      <Suspense fallback={<p className="text-slate-400">Loading summaries…</p>}>
        <SummaryGrid />
      </Suspense>
    </HomeForm>
  );
}

async function AccountHeader() {
  const session = await getAccountSession();
  // The public header receives only a display name, membership and scheduling
  // metadata. Profile fields (including email) and tokens stay on the server.
  if (session.status !== "authenticated") {
    return <HomeHeader key={session.status} state={{ status: session.status }} />;
  }
  const user = getHeaderUser(session.user, session.membership);
  return (
    <HomeHeader
      key={`${session.expiresAt}:${user.name}:${user.membership}`}
      state={{ status: "authenticated", user }}
      expiresAt={session.expiresAt}
      canRefresh={session.canRefresh}
    />
  );
}
