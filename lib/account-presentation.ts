/** Display membership only; never an authorization decision. */
export type Membership = "free" | "vip";

export interface ProfileUser {
  firstName: string;
  lastName: string;
  email: string;
  username: string;
}

export interface HeaderUser {
  name: string;
  membership: Membership;
}

export type HeaderState =
  | { status: "authenticated"; user: HeaderUser }
  | { status: "guest" | "loading" | "unavailable" };

export function getHeaderUser(
  user: Pick<ProfileUser, "firstName" | "lastName" | "username">,
  membership: Membership,
): HeaderUser {
  const full = [user.firstName, user.lastName].filter(Boolean).join(" ");
  return { name: full || user.username || "Member", membership };
}
