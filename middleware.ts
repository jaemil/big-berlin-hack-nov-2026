import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, safeNextPath, verifySession } from "./lib/auth";

// API paths that stay open without a session: the container health check, and the capture bundle
// SpAItial downloads by its unguessable 32-hex id.
const PUBLIC_API = [/^\/api\/health$/, /^\/api\/captures\/[a-f0-9]{32}\/bundle\.zip$/];

/** The FastAPI backend posts walkthroughs to /api/captures from inside the container with the shared internal token. */
function internalCaller(request: NextRequest): boolean {
  if (request.method !== "POST" || request.nextUrl.pathname !== "/api/captures") return false;
  const expected = process.env.INTERNAL_API_TOKEN ?? "";
  const given = request.headers.get("x-internal-token") ?? "";
  if (!expected || given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);

  if (pathname.startsWith("/api/")) {
    if (session || PUBLIC_API.some((re) => re.test(pathname)) || internalCaller(request)) return NextResponse.next();
    return NextResponse.json({ error: "Sign in first. The demo account on /login works." }, { status: 401 });
  }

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
    // Every API call (Next route handlers and the FastAPI rewrite) needs a session, see PUBLIC_API.
    "/api/:path*",
    // Protect app pages while keeping Next internals, customer share links, login endpoint, and static public files open.
    "/((?!_next/|api/|share(?:/|$)|login/session(?:/|$)|media/|rooms/|models/|worlds/|.*\\.[^/]+$).*)",
  ],
};
