/**
 * lib/session.ts
 *
 * Server-side session lookup for Server Components (login / register gates).
 *
 * SECURITY CHANGES (Phase 1):
 *  - The old `"use server"` directive was removed. In a "use server" file every
 *    exported function becomes a publicly callable Server Action endpoint, which
 *    is not what a read-only session helper should be.
 *  - `logoutAction` was removed: it was unused (the UI logs out through
 *    POST /api/auth/logout) and cleared the cookie with `secure: false`, which
 *    does not match the flags used at login.
 *  - The WordPress URL comes from `getGraphqlUrl()` (fail-closed, no LAN fallback).
 *
 * This file imports `next/headers`, so Next.js refuses to bundle it into client code.
 */
import { cookies } from "next/headers";
import { connection } from "next/server";
import { AUTH_COOKIE, getGraphqlUrl, wpGraphQL } from "@/lib/auth-server";

const VIEWER_USERNAME_QUERY = /* GraphQL */ `
  query ViewerUsername {
    viewer {
      username
    }
  }
`;

export async function getSignedInUsername(): Promise<string | null> {
  // Session state is request-time data: opt out of prerendering (Cache Components).
  await connection();

  const token = (await cookies()).get(AUTH_COOKIE)?.value;
  if (!token) return null;

  const endpoint = getGraphqlUrl();
  if (!endpoint) return null; // fail closed: treat as signed out

  try {
    const result = await wpGraphQL<{
      viewer?: { username?: string | null } | null;
    }>(endpoint, VIEWER_USERNAME_QUERY, undefined, token);

    if (result.status >= 400) return null;
    return result.body?.data?.viewer?.username || null;
  } catch (error) {
    console.error("[session] Failed to reach WPGraphQL:", error);
    return null;
  }
}
