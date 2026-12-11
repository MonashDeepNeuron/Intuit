import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, cookieOptions, validSessionId } from "@/lib/session";

// Gives each browser its session id (see lib/session.ts) when it loads the page, before any API call, so the
// first few requests of a visit can't each make a different one. Only the page itself: the API routes don't
// pass through here, so their bodies aren't buffered twice.
export function proxy(request: NextRequest) {
  const res = NextResponse.next();
  if (!validSessionId(request.cookies.get(SESSION_COOKIE)?.value)) {
    res.cookies.set(SESSION_COOKIE, crypto.randomUUID(), cookieOptions(request.nextUrl.protocol === "https:"));
  }
  return res;
}

export const config = { matcher: "/" };
