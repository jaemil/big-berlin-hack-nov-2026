// Demo workspace session cookie helpers (Web Crypto API — safe in Edge middleware and Node routes).

export const SESSION_COOKIE = "plenum_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

export type Session = {
  mode: "demo" | "account";
  name: string;
  email: string;
  exp: number;
};

const FALLBACK_SECRET = "plenum-berlin-demo-session-v1";
const encoder = new TextEncoder();

function secretKey(): string {
  return process.env.SESSION_SECRET || process.env.INTERNAL_API_TOKEN || FALLBACK_SECRET;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): Uint8Array | null {
  try {
    const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (str.length % 4)) % 4);
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

async function importHmacKey() {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(`plenum-session:${secretKey()}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function signSession(session: Omit<Session, "exp">): Promise<string> {
  const payload: Session = { ...session, exp: Date.now() + SESSION_MAX_AGE * 1000 };
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await importHmacKey();
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(body)));
  return `${body}.${toBase64Url(sig)}`;
}

export async function verifySession(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  const sigBytes = fromBase64Url(token.slice(dot + 1));
  if (!sigBytes) return null;
  try {
    const key = await importHmacKey();
    const ok = await crypto.subtle.verify("HMAC", key, sigBytes as BufferSource, encoder.encode(body));
    if (!ok) return null;
    const bodyBytes = fromBase64Url(body);
    if (!bodyBytes) return null;
    const parsed = JSON.parse(new TextDecoder().decode(bodyBytes)) as Partial<Session>;
    if (typeof parsed.exp !== "number" || parsed.exp <= Date.now()) return null;
    if (parsed.mode !== "demo" && parsed.mode !== "account") return null;
    return {
      mode: parsed.mode,
      name: typeof parsed.name === "string" ? parsed.name : "Demo account",
      email: typeof parsed.email === "string" ? parsed.email : "",
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

/** Ensures post-login redirects stay inside this app and never loop back to /login. */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw?.startsWith("/") || raw.startsWith("//") || /[\\\x00-\x1f]/.test(raw)) return "/projects";
  const origin = "https://local.invalid";
  const target = new URL(raw, origin);
  if (target.origin !== origin || target.pathname.startsWith("//") || target.pathname.startsWith("/login")) return "/projects";
  return target.pathname + target.search + target.hash;
}
