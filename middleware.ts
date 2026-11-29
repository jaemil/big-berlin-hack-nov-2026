import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, safeNextPath, verifySession } from "./lib/auth";

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);

  if (pathname === "/login" || pathname.startsWith("/login/")) {
    if (session) {
      const target = safeNextPath(request.nextUrl.searchParams.get("next"));
      return NextResponse.redirect(new URL(target, request.url));
    }
    return NextResponse.next();
  }

  if (!session) {
    const loginUrl = new URL("/login", request.url);
    if (pathname !== "/" && pathname !== "/projects") {
      loginUrl.searchParams.set("next", pathname + search);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    // Protect app pages while keeping Next internals, APIs, customer share links, login endpoint, and static public files open.
    "/((?!_next/|api/|share(?:/|$)|login/session(?:/|$)|media/|rooms/|models/|worlds/|.*\\.[^/]+$).*)",
  ],
};
