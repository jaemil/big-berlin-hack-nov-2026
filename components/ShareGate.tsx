"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, LockKeyhole, MessageSquareText } from "lucide-react";

/** Customer share link guard: an SMS code (Vonage Verify) before the plan opens. */
export default function ShareGate({ project, customer, address, phone }: {
  project: string; customer: string; address: string;
  /** Masked number on file; without one no code can be sent. */
  phone?: string;
}) {
  const router = useRouter();
  const [step, setStep] = useState<"send" | "code">("send");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function call(body: object) {
    setBusy(true); setError("");
    try {
      const res = await fetch(`/share/${project}/verify`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error ?? "Something went wrong."); if (res.status === 410) { setStep("send"); setCode(""); } return null; }
      return data;
    } catch { setError("No connection. Try again."); return null; }
    finally { setBusy(false); }
  }

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    if (await call({})) { setStep("code"); setCode(""); }
  }

  async function check(e: React.FormEvent) {
    e.preventDefault();
    if (await call({ code })) router.refresh();
  }

  return (
    <div className="share">
      <header className="share-bar">
        <div className="share-brand"><img src="/plenum.svg" width="24" height="26" alt="" /><b>Plenum</b></div>
        <div className="share-for">Heat pump plan for <b>{customer}</b> · {address}</div>
      </header>
      <main className="share-gate">
        <div className="share-gate-card">
          <span className="share-gate-icon"><LockKeyhole /></span>
          <h1>Confirm it's you</h1>
          {step === "send" ? (
            <form onSubmit={send}>
              <p className="muted">This plan shows your home in 3D. We send a one-time code by SMS before it opens.</p>
              {phone ? (
                <div className="share-gate-phone"><MessageSquareText /><span>Code goes to <b>{phone}</b></span></div>
              ) : (
                <p className="share-gate-error">No mobile number is on file for this plan. Please ask your consultant.</p>
              )}
              <button className="btn primary big block" disabled={busy || !phone}>{busy ? <Loader2 className="spin" /> : <MessageSquareText />}Send code</button>
            </form>
          ) : (
            <form onSubmit={check}>
              <p className="muted">Enter the 6-digit code we sent to {phone}.</p>
              <input className="input share-gate-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="••••••" autoFocus
                value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} aria-label="SMS code" />
              <button className="btn primary big block" disabled={busy || code.length !== 6}>{busy ? <Loader2 className="spin" /> : <ArrowRight />}Open my plan</button>
              <button type="button" className="btn block" disabled={busy} onClick={() => send()}>Send a new code</button>
            </form>
          )}
          {error && <p className="share-gate-error" role="alert">{error}</p>}
          <small className="hint">Secured with Vonage Verify</small>
        </div>
      </main>
    </div>
  );
}
