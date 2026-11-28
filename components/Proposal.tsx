"use client";
import { useState } from "react";
import { Drawer, useSaved } from "./Shared";
import { initialLines, currency, address } from "../lib/visit";
export default function Proposal({
  visible,
  close,
  warnings,
}: {
  visible: boolean;
  close: () => void;
  warnings: string[];
}) {
  const [lines, set] = useSaved("copilot:proposal:v1", initialLines),
    [stage, step] = useState("edit");
  const total = lines.reduce((s, l) => s + (l.on ? l.price * l.qty : 0), 0);
  function done() {
    step("edit");
    close();
  }
  if (!visible) return null;
  return (
    <Drawer
      title={stage === "confirmed" ? "Boiler-room demo confirmation" : "Heating proposal · boiler-room demo notes"}
      close={done}
    >
      {stage === "confirmed" ? (
        <>
          <p>Demo proposal confirmed for the boiler room.</p>
          <button className="primary" onClick={done}>
            Done
          </button>
        </>
      ) : (
        <>
          <p className="muted">{address} · Illustrative pricing</p>
          {lines.map((line, i) => (
            <div className="line" key={line.name}>
              <label>
                <input
                  type="checkbox"
                  disabled={stage === "review"}
                  checked={line.on}
                  onChange={(e) =>
                    set(
                      lines.map((l, j) =>
                        j === i ? { ...l, on: e.target.checked } : l,
                      ),
                    )
                  }
                />
                {line.name}
              </label>
              <div className="line-grid">
                {(["qty", "price"] as const).map((k) => (
                  <label key={k}>
                    {k === "qty" ? "Quantity" : "Unit price (€)"}
                    <input
                      aria-label={line.name + " " + k}
                      type="number"
                      min="0"
                      step={k === "qty" ? "1" : "0.01"}
                      disabled={stage === "review" || !line.on}
                      value={line[k]}
                      onChange={(e) => {
                        const n = Math.max(0, Number(e.target.value) || 0);
                        set(
                          lines.map((l, j) =>
                            j === i
                              ? {
                                  ...l,
                                  [k]:
                                    k === "qty"
                                      ? Math.floor(n)
                                      : Math.round(n * 100) / 100,
                                }
                              : l,
                          ),
                        );
                      }}
                    />
                  </label>
                ))}
                <b>{currency(line.on ? line.price * line.qty : 0)}</b>
              </div>
            </div>
          ))}
          <div className="totals">
            <p>
              Subtotal <b>{currency(total)}</b>
            </p>
            <p>
              Illustrative tax (19%) <b>{currency(total * 0.19)}</b>
            </p>
            <p>
              Total <strong>{currency(total * 1.19)}</strong>
            </p>
          </div>
          {stage === "review" && warnings.length > 0 && (
            <p className="warning">Pending review · {warnings.join(", ")}</p>
          )}
          <button
            className="primary"
            onClick={() => step(stage === "edit" ? "review" : "confirmed")}
          >
            {stage === "edit" ? "Review proposal" : "Confirm demo proposal"}
          </button>
          {stage === "review" && (
            <button className="secondary" onClick={() => step("edit")}>
              Edit proposal
            </button>
          )}
        </>
      )}
    </Drawer>
  );
}
