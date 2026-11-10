import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import SessionKeeper from "@/components/SessionKeeper";
import { AUTH_COOKIE, decodeJwtExpiry, getGraphqlUrl } from "@/lib/auth-server";
import ProfileForm, {
  type Membership,
  type ProfileUser,
} from "@/components/ProfileForm";

export const metadata: Metadata = {
  title: "Profile",
  robots: { index: false, follow: false },
};
export const instant = false;

/**
 * Server-only configuration.
 * - WORDPRESS_GRAPHQL_URL: your WPGraphQL endpoint (read through `getGraphqlUrl()`,
 *   which fails closed: there is no hardcoded fallback and it is never NEXT_PUBLIC_).
 * - UM_VIP_ROLES: comma-separated Ultimate Member role slugs that count as VIP.
 */

const VIP_ROLES = (process.env.UM_VIP_ROLES ?? "um_vip,vip,vip_member")
  .split(",")
  .map((role) => role.trim().toLowerCase())
  .filter(Boolean);

const VIEWER_QUERY = /* GraphQL */ `
  query ProfileViewer {
    viewer {
      firstName
      lastName
      email
      username
      roles {
        nodes {
          name
        }
      }
    }
  }
`;

interface ViewerPayload {
  data?: {
    viewer: {
      firstName: string | null;
      lastName: string | null;
      email: string | null;
      username: string | null;
      roles: { nodes: Array<{ name: string }> } | null;
    } | null;
  };
  errors?: Array<{ message: string }>;
}

type ViewerResult =
  | { status: "ok"; user: ProfileUser; membership: Membership }
  | { status: "unauthorized" }
  | { status: "error" };

async function fetchViewer(token: string): Promise<ViewerResult> {
  const graphqlUrl = getGraphqlUrl();
  if (!graphqlUrl) {
    return { status: "error" };
  }

  try {
    const response = await fetch(graphqlUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ query: VIEWER_QUERY }),
      cache: "no-store",
    });

    if (response.status === 401 || response.status === 403) {
      return { status: "unauthorized" };
    }
    if (!response.ok) {
      return { status: "error" };
    }

    const payload = (await response.json()) as ViewerPayload;
    const viewer = payload.data?.viewer;

    // WPGraphQL answers `viewer: null` when the token is missing, invalid or expired.
    if (payload.data && viewer === null) {
      return { status: "unauthorized" };
    }
    if (!viewer) {
      return { status: "error" };
    }

    const roles = (viewer.roles?.nodes ?? []).map((node) =>
      node.name.toLowerCase(),
    );

    return {
      status: "ok",
      user: {
        firstName: viewer.firstName ?? "",
        lastName: viewer.lastName ?? "",
        email: viewer.email ?? "",
        username: viewer.username ?? "",
      },
      membership: roles.some((role) => VIP_ROLES.includes(role))
        ? "vip"
        : "free",
    };
  } catch (error) {
    console.error("[profile] Failed to reach WPGraphQL:", error);
    return { status: "error" };
  }
}

export default async function ProfilePage() {
  // `proxy.ts` has already swapped an expired access token for a fresh one
  // (when a refresh cookie exists), so a missing token here means "signed out".
  const token = (await cookies()).get(AUTH_COOKIE)?.value;
  if (!token) {
    redirect("/login");
  }

  const result = await fetchViewer(token);
  // redirect() works by throwing, so it must stay outside any try/catch.
  if (result.status === "unauthorized") {
    redirect("/login");
  }

  if (result.status === "ok") {
    return (
      <>
        {/* Keeps the short-lived access token fresh while this tab stays open. */}
        <SessionKeeper expiresAt={decodeJwtExpiry(token)} />
        <ProfileForm
          initialUser={result.user}
          membership={result.membership}
        />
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
