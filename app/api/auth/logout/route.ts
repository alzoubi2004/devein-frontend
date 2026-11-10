import type { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { clearSessionCookies } from "@/lib/auth-server";
import { guardPost, jsonResponse } from "@/lib/security";

export async function POST(req: NextRequest) {
  // Logout is sent without a body, so only the Origin check applies here.
  const blocked = guardPost(req, { requireJson: false });
  if (blocked) return blocked;

  const response = jsonResponse({ ok: true });

  // Expire BOTH cookies (access + refresh) with the same flags used at login.
  // The old route derived `secure` from the request, which could differ from
  // the login flags and leave the cookie behind.
  clearSessionCookies(response);

  // One call on the root layout covers /login, /register and /profile.
  revalidatePath("/", "layout");

  return response;
}
