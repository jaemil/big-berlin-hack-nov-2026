import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { SESSION_COOKIE, SESSION_MAX_AGE, signSession } from "../../../lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isHttps(request: Request): boolean {
  const proto = request.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0].trim() === "https";
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

function safeEquals(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    mode?: string;
    email?: string;
    password?: string;
  };
  const jar = await cookies();
  const secure = isHttps(request);

  if (body.mode === "demo") {
    const token = await signSession({ mode: "demo", name: "Demo account", email: "demo@plenum.energy" });
    jar.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: SESSION_MAX_AGE,
    });
    return Response.json({ ok: true, mode: "demo" });
  }

  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  if (!email || !password) {
    return Response.json({ error: "Please enter both email and password." }, { status: 400 });
  }

  const configuredEmail = (process.env.LOGIN_EMAIL ?? "demo@plenum.energy").trim().toLowerCase();
  const configuredPassword = process.env.LOGIN_PASSWORD ?? "demo";

  if (!safeEquals(email, configuredEmail) || !safeEquals(password, configuredPassword)) {
    return Response.json(
      { error: "Invalid email or password. Use the demo account below to explore without signing in." },
      { status: 401 },
    );
  }

  const displayName = email.split("@")[0] || "Planner";
  const token = await signSession({ mode: "account", name: displayName, email });
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: SESSION_MAX_AGE,
  });
  return Response.json({ ok: true, mode: "account" });
}

export async function DELETE(request: Request) {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps(request),
    path: "/",
    maxAge: 0,
  });
  return Response.json({ ok: true });
}
