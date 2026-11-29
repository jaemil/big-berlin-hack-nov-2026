// Vonage Verify v2 gate for the customer share link.
// The customer gets an SMS code; a correct code sets a signed, httpOnly cookie for that project.
import { createHmac, timingSafeEqual } from "node:crypto";

const VERIFY_URL = "https://api.nexmo.com/v2/verify";
const PASS_DAYS = 7;
export const passCookie = (project: string) => `share_pass_${project}`;
export const REQUEST_COOKIE = "share_verify_req";

const key = () => process.env.VONAGE_API_KEY ?? "";
const secret = () => process.env.VONAGE_API_SECRET ?? "";

/** The gate is on when Vonage credentials are set, unless SHARE_VERIFY=off. */
export const verifyEnabled = () => Boolean(key() && secret()) && process.env.SHARE_VERIFY !== "off";

/**
 * The number the code goes to: SHARE_CUSTOMER_PHONE overrides it for a live demo (a trial
 * Vonage account only reaches its own test numbers); otherwise the customer's number stored
 * with the visit in ClickHouse, read through the backend's internal endpoint.
 */
export async function customerPhone(visitId: string): Promise<string> {
  const override = normalizePhone(process.env.SHARE_CUSTOMER_PHONE ?? "");
  if (override) return override;
  try {
    const backend = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";
    const res = await fetch(`${backend}/internal/visits/${encodeURIComponent(visitId)}/contact`, {
      headers: { "x-internal-token": process.env.INTERNAL_API_TOKEN ?? "" },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return "";
    return normalizePhone(String(((await res.json()) as { phone?: string }).phone ?? ""));
  } catch {
    return "";
  }
}

export function normalizePhone(raw: string): string {
  let digits = raw.replace(/[^\d+]/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("0")) digits = "49" + digits.slice(1); // German number without country code
  return /^\d{8,15}$/.test(digits) ? digits : "";
}

export const maskPhone = (e164: string) => `+${e164.slice(0, 2)} ••• ••${e164.slice(-3)}`;

function sign(value: string) {
  return createHmac("sha256", `share-pass:${secret()}`).update(value).digest("base64url");
}

/** `project.expiry.mac` */
export function issuePass(project: string) {
  const body = `${project}.${Date.now() + PASS_DAYS * 864e5}`;
  return { value: `${body}.${sign(body)}`, maxAge: PASS_DAYS * 86400 };
}

export function checkPass(project: string, value: string | undefined): boolean {
  if (!value) return false;
  const i = value.lastIndexOf(".");
  const body = value.slice(0, i), mac = Buffer.from(value.slice(i + 1));
  const want = Buffer.from(sign(body));
  if (mac.length !== want.length || !timingSafeEqual(mac, want)) return false;
  const [p, exp] = body.split(".");
  return p === project && Number(exp) > Date.now();
}

/** Signed `project.requestId`, so a code can only be checked for the request this browser started. */
export const sealRequest = (project: string, id: string) => `${project}.${id}.${sign(`${project}.${id}`)}`;
export function openRequest(project: string, value: string | undefined): string | null {
  const [p, id, mac] = (value ?? "").split(".");
  return p === project && id && mac === sign(`${p}.${id}`) ? id : null;
}

async function vonage(path: string, init: RequestInit) {
  const res = await fetch(VERIFY_URL + path, {
    ...init,
    headers: { "content-type": "application/json", authorization: "Basic " + Buffer.from(`${key()}:${secret()}`).toString("base64") },
    cache: "no-store",
  });
  const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
  return { status: res.status, data: data as { request_id?: string; status?: string; title?: string; detail?: string } };
}

export function startVerification(to: string) {
  return vonage("", {
    method: "POST",
    body: JSON.stringify({ brand: "Plenum", code_length: 6, channel_timeout: 120, workflow: [{ channel: "sms", to }] }),
  });
}

export const checkCode = (requestId: string, code: string) =>
  vonage(`/${requestId}`, { method: "POST", body: JSON.stringify({ code }) });

export const cancelVerification = (requestId: string) => vonage(`/${requestId}`, { method: "DELETE" });
