"use client";
import { useState } from "react";
import { RiErrorWarningLine as AlertTriangle, RiCheckLine as Check, RiCheckboxCircleLine as CheckCircle2 } from "@remixicon/react";
import { useSaved } from "../Shared";
import { currency, flags, initialLines, type ProposalLine as Line } from "../../lib/demo";
import type { Review } from "../useReview";
import type { Nav } from "./Project";

export default function ProposalView({ review, nav }: { review: Review; nav: Nav }) {
  const [lines, set] = useSaved<Line[]>("plenum:proposal:v2", initialLines);
  const [stage, setStage] = useState<"edit" | "review" | "confirmed">("edit");
  const subtotal = lines.reduce((s, l) => s + (l.on ? l.price * l.qty : 0), 0);
  const update = (i: number, patch: Partial<Line>) => set(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const locked = stage !== "edit";

  return (
    <div className="proposal-layout">
      <section className="proposal-card">
        <header>
          <div><div className="eyebrow">Draft from the checklist</div><h2>Heat pump</h2></div>
          <span className="badge light">Illustrative prices</span>
        </header>
        <div className="lines">
          <div className="pline head"><span /><span>Item</span><span>Qty</span><span>Unit price</span><span>Total</span></div>
          {lines.map((l, i) => {
            const flag = l.flag ? flags.find((f) => f.id === l.flag) : undefined;
            return (
              <div key={l.name} className={"pline" + (l.on ? "" : " off")}>
                <input type="checkbox" checked={l.on} disabled={locked} onChange={(e) => update(i, { on: e.target.checked })} aria-label={`Include ${l.name}`} />
                <span className="pname">
                  <b>{l.name}</b>
                  {l.detail && <small>{l.detail}</small>}
                  {flag && (
                    <button className={"chip " + (review.flagOpen(flag) ? "warn" : "ok")} onClick={() => nav.openField(flag.fields[0])}>
                      {review.flagOpen(flag) ? <AlertTriangle /> : <Check />}{review.flagOpen(flag) ? "Flag still open" : "Confirmed in checklist"}
                    </button>
                  )}
                </span>
                <input className="num" type="number" min={0} step={1} value={l.qty} disabled={locked || !l.on}
                  onChange={(e) => update(i, { qty: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} aria-label={`${l.name} quantity`} />
                <input className="num" type="number" min={0} step={50} value={l.price} disabled={locked || !l.on}
                  onChange={(e) => update(i, { price: Math.max(0, Math.round(Number(e.target.value) || 0)) })} aria-label={`${l.name} unit price`} />
                <b className="ltotal">{currency(l.on ? l.price * l.qty : 0)}</b>
              </div>
            );
          })}
        </div>
      </section>

      <aside className="proposal-side">
        <div className="totals-card">
          <p><span>Items</span><b>{lines.filter((l) => l.on).length}</b></p>
          <p className="grand"><span>Net total</span><b>{currency(subtotal)}</b></p>
          <small>Illustrative net prices, VAT not included. No order is placed from this demo.</small>
          {stage === "confirmed" ? (
            <div className="confirmed"><CheckCircle2 /><b>Handed to planning</b><span>Demo confirmation only.</span>
              <button className="btn" onClick={() => setStage("edit")}>Edit again</button></div>
          ) : stage === "review" ? (
            <>
              {review.openFlags.length > 0 && (
                <div className="carry">
                  <b>{review.openFlags.length} open flags travel with this proposal</b>
                  {review.openFlags.map((f) => (
                    <button key={f.id} className={"flag-line " + f.severity} onClick={() => nav.openField(f.fields[0])}><i />{f.title}</button>
                  ))}
                </div>
              )}
              <button className="btn primary block" onClick={() => setStage("confirmed")}>Confirm demo proposal</button>
              <button className="btn block" onClick={() => setStage("edit")}>Back to editing</button>
            </>
          ) : (
            <button className="btn primary block" onClick={() => setStage("review")}>Review proposal</button>
          )}
        </div>
      </aside>
    </div>
  );
}
