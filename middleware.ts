import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, safeNextPath, verifySession } from "./lib/auth";

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);

  if (pathname === "/login" || pathname.startsWith("/login/")) {
    if (session) {
      const target = safeNextPath(request.nextUrl.searchParams.get("next"));
      const { pathname, search, hash } = new URL(target, request.url);
      const destination = request.nextUrl.clone();
      destination.pathname = pathname;
      destination.search = search;
      destination.hash = hash;
      return NextResponse.redirect(destination);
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
