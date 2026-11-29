import { cookies } from "next/headers";
import { VISIT_ID } from "../../../../lib/backend";
import { DEMO_PROJECT } from "../../../../lib/demo";
import {
  REQUEST_COOKIE, cancelVerification, checkCode, customerPhone, issuePass, maskPhone,
  openRequest, passCookie, sealRequest, startVerification, verifyEnabled,
} from "../../../../lib/share-verify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => Response.json({ error }, { status });
const secure = process.env.NODE_ENV === "production";

// GET → the masked number the code goes to, for the planner's share dialog.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (id !== DEMO_PROJECT) return fail("Unknown project.", 404);
  const phone = verifyEnabled() ? await customerPhone(VISIT_ID) : "";
  return Response.json({ enabled: verifyEnabled(), phone_masked: phone ? maskPhone(phone) : null });
}

// POST {} → sends an SMS code to the customer's number on file. POST { code } → checks it and sets the share pass.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (id !== DEMO_PROJECT) return fail("Unknown project.", 404);
  if (!verifyEnabled()) return fail("Verification is not configured.", 503);
  const body = (await request.json().catch(() => ({}))) as { code?: string };
  const jar = await cookies();
  const pending = openRequest(id, jar.get(REQUEST_COOKIE)?.value);

  if (body.code !== undefined) {
    const code = String(body.code).replace(/\D/g, "");
    if (!pending) return fail("The code expired. Send a new one.", 410);
    if (code.length !== 6) return fail("Enter the 6-digit code.");
    const { status } = await checkCode(pending, code);
    if (status === 200) {
      const pass = issuePass(id);
      jar.set(passCookie(id), pass.value, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: pass.maxAge });
      jar.delete(REQUEST_COOKIE);
      return Response.json({ ok: true });
    }
    if (status === 400) return fail("That code is not right. Check the SMS and try again.");
    if (status === 429) return fail("Too many tries right now. Wait a minute, then enter the same code again.", 429);
    jar.delete(REQUEST_COOKIE);
    if (status === 410) return fail("Too many wrong tries. Send a new code.", 410);
    return fail("The code expired. Send a new one.", 410);
  }

  const to = await customerPhone(VISIT_ID);
  if (!to) return fail("No mobile number is on file for this plan. Please ask your consultant.", 503);
  if (pending) await cancelVerification(pending); // a resend replaces the open request
  const { status, data } = await startVerification(to);
  if (status !== 202 || !data.request_id) {
    console.error("Vonage Verify start failed", status, data);
    if (status === 409) return fail("A code was just sent to this number. Wait a minute and try again.", 409);
    if (status === 429) return fail("Too many requests. Wait a minute and try again.", 429);
    return fail("Could not send the SMS. Please try again later.", 502);
  }
  jar.set(REQUEST_COOKIE, sealRequest(id, data.request_id), { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 600 });
  return Response.json({ sent: true });
}
