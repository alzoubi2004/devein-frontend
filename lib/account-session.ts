import "server-only";
import { cookies } from "next/headers";
import { connection } from "next/server";
import {
  AUTH_COOKIE,
  REFRESH_COOKIE,
  decodeJwtExpiry,
  getGraphqlUrl,
  isJwtExpired,
  wpGraphQL,
} from "@/lib/auth-server";
import type { Membership, ProfileUser } from "@/lib/account-presentation";

// Preserve Profile's existing display contract: configured VIP roles => VIP;
// all other verified roles (including Administrator and Editor) => Free.
// Administrative privileges are separate and are never inferred from this label.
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
      roles { nodes { name } }
    }
  }
`;

export type AccountSession =
  | {
      status: "authenticated";
      user: ProfileUser;
      membership: Membership;
      expiresAt: number | null;
      canRefresh: boolean;
    }
  | { status: "guest" | "unavailable" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Request-only viewer lookup, shared by Home and Profile. Never cache this. */
export async function getAccountSession(): Promise<AccountSession> {
  // Partial prefetching can resolve cookies during runtime prerendering, before
  // clock reads are allowed. Wait for the dynamic request stage before checking
  // expiry. Home calls this inside its header Suspense boundary; Profile keeps
  // its existing request-time page rendering.
  await connection();
  const jar = await cookies();
  const token = jar.get(AUTH_COOKIE)?.value;
  const canRefresh = Boolean(jar.get(REFRESH_COOKIE)?.value);

  // Proxy has already attempted renewal on these pages. If a refresh cookie
  // remains without usable access, renewal failed transiently: NOT signed out.
  if (!token) return { status: canRefresh ? "unavailable" : "guest" };
  if (canRefresh && isJwtExpired(token)) return { status: "unavailable" };

  const endpoint = getGraphqlUrl();
  if (!endpoint) return { status: "unavailable" };

  try {
    const result = await wpGraphQL<{ viewer?: unknown }>(
      endpoint, VIEWER_QUERY, undefined, token,
    );
    if (result.status === 401 || result.status === 403) return { status: "guest" };
    if (result.status >= 400 || !result.body) return { status: "unavailable" };

    const { data, errors } = result.body;
    // GraphQL execution failures can also produce null/partial data. Do not
    // present those as a confirmed logout or silently default missing roles.
    if (errors?.length) return { status: "unavailable" };
    const viewer = data?.viewer;
    if (viewer === null) return { status: "guest" };
    if (!isRecord(viewer)) return { status: "unavailable" };
    if (typeof viewer.username !== "string" || !viewer.username) {
      return { status: "unavailable" };
    }
    for (const field of ["firstName", "lastName", "email"]) {
      if (viewer[field] !== null && typeof viewer[field] !== "string") {
        return { status: "unavailable" };
      }
    }
    if (!isRecord(viewer.roles) || !Array.isArray(viewer.roles.nodes)) {
      return { status: "unavailable" };
    }
    const roles: string[] = [];
    for (const node of viewer.roles.nodes) {
      if (!isRecord(node) || typeof node.name !== "string") {
        return { status: "unavailable" };
      }
      roles.push(node.name.toLowerCase());
    }

    return {
      status: "authenticated",
      user: {
        firstName: (viewer.firstName as string | null) ?? "",
        lastName: (viewer.lastName as string | null) ?? "",
        email: (viewer.email as string | null) ?? "",
        username: viewer.username,
      },
      membership: roles.some((role) => VIP_ROLES.includes(role)) ? "vip" : "free",
      expiresAt: decodeJwtExpiry(token),
      canRefresh,
    };
  } catch {
    return { status: "unavailable" };
  }
}
