"use client";
import { useEffect, useState } from "react";
import { RiCheckLine as Check, RiFileCopyLine as Copy, RiExternalLinkLine as ExternalLink, RiLinksLine as Link2, RiLockLine as LockKeyhole, RiChat1Line as MessageSquareText, RiSurveyLine as Sparkles } from "@remixicon/react";
import { DEMO_PROJECT } from "../../lib/demo";
import type { Review } from "../useReview";
import { Sheet } from "../ui";

export default function ShareDialog({ review, close }: { review: Review; close: () => void }) {
  const [result, setResult] = useState(true);
  const [ask, setAsk] = useState(true);
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  const [gate, setGate] = useState<{ enabled: boolean; phone_masked: string | null } | null>(null);
  useEffect(() => setOrigin(window.location.origin), []);
  useEffect(() => {
    fetch(`/share/${DEMO_PROJECT}/verify`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then(setGate).catch(() => setGate(null));
  }, []);
  const asks = review.openFlags.filter((f) => f.ask);
  const query = new URLSearchParams({ ...(result ? {} : { result: "0" }), ask: ask ? asks.map((f) => f.id).join(",") || "0" : "0" }).toString();
  const url = `${origin}/share/${DEMO_PROJECT}?${query}`;

  return (
    <Sheet close={close} eyebrow="Customer link" title="Share the plan with Mara & Jonas">
      <p className="fs-desc">The customer sees the technical room in 3D with the planned heat pump, and can send what is still missing.</p>
      <div className="share-link">
        <Link2 />
        <input className="input" readOnly value={url} onFocus={(e) => e.currentTarget.select()} aria-label="Share link" />
        <button className="btn primary" onClick={() => { navigator.clipboard?.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800); }}>
          {copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy"}
        </button>
      </div>
      {gate?.enabled && (
        <div className="share-gate-phone share-dialog-lock">
          <LockKeyhole />
          {gate.phone_masked
            ? <span>Opens after an SMS code to <b>{gate.phone_masked}</b> (Vonage Verify)</span>
            : <span>No mobile number on file: the customer can't open the link yet</span>}
        </div>
      )}
      <section className="correct">
        <h3>Include</h3>
        <label className="option check on-soft">
          <input type="checkbox" checked={result} onChange={(e) => setResult(e.target.checked)} />
          <Sparkles /> 3D result: heat pump in the back-right corner
        </label>
        <label className="option check on-soft">
          <input type="checkbox" checked={ask} onChange={(e) => setAsk(e.target.checked)} />
          <MessageSquareText /> Ask for {asks.length} missing {asks.length === 1 ? "item" : "items"}
        </label>
        {ask && asks.length > 0 && (
          <ul className="ask-preview">
            {asks.map((f) => <li key={f.id}>{f.ask}</li>)}
          </ul>
        )}
      </section>
      <div className="fs-actions">
        <a className="btn primary" href={url} target="_blank" rel="noreferrer"><ExternalLink />Open customer view</a>
        <button className="btn" onClick={close}>Done</button>
      </div>
      {gate && <small className="hint">{gate.enabled ? "The link alone is not enough: the customer needs the SMS code sent to their phone." : "Demo link: anyone with it can open the page. Answers stay in that browser."}</small>}
    </Sheet>
  );
}
