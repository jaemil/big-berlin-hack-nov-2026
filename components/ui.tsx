"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { RiErrorWarningLine as AlertTriangle, RiCheckLine as Check, RiCheckboxBlankCircleLine as CircleDashed, RiQuestionLine as HelpCircle, RiSubtractLine as Minus, RiQuillPenLine as PenLine, RiCloseLine as X } from "@remixicon/react";
import { statusLabel, type Status } from "../lib/checklist";

export function StatusIcon({ status, signature }: { status: Status; signature?: boolean }) {
  if (signature)
    return <span className="sicon sig" aria-label="Signature pending"><PenLine /></span>;
  const Icon = { filled: Check, missing: CircleDashed, conflict: AlertTriangle, needs_human: HelpCircle, not_applicable: Minus }[status];
  return <span className={"sicon " + status} aria-label={statusLabel[status]}><Icon /></span>;
}

export function StatusPill({ status, signature }: { status: Status; signature?: boolean }) {
  if (signature) return <span className="pill sig">Signature</span>;
  return <span className={"pill " + status}>{statusLabel[status]}</span>;
}

export function Ring({ value, total, size = 44, label }: { value: number; total: number; size?: number; label?: string }) {
  const r = size / 2 - 4;
  const c = 2 * Math.PI * r;
  const share = total ? value / total : 0;
  return (
    <span className="prog-ring" style={{ width: size, height: size }} role="img" aria-label={label ?? `${value} of ${total} done`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" />
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-value"
          strokeDasharray={`${c * share} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <b>{Math.round(share * 100)}<small>%</small></b>
    </span>
  );
}

export function Bar({ value, total }: { value: number; total: number }) {
  return <span className="bar"><i style={{ width: `${total ? (value / total) * 100 : 0}%` }} /></span>;
}

export function Confidence({ value }: { value: number }) {
  const level = value >= 0.8 ? "high" : value >= 0.55 ? "mid" : "low";
  return (
    <span className={"conf " + level} title={`Confidence ${Math.round(value * 100)}%`}>
      <i /><i /><i />
      <span>{Math.round(value * 100)}%</span>
    </span>
  );
}

/** Side sheet on the right, modal so focus stays inside. */
export function Sheet({ title, eyebrow, close, children, wide }: {
  title: ReactNode; eyebrow?: ReactNode; close: () => void; children: ReactNode; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    el.querySelector<HTMLElement>(".sheet-panel")?.focus();
    return () => el.close();
  }, []);
  return (
    <dialog ref={ref} className={"sheet-dialog" + (wide ? " wide" : "")} aria-labelledby={heading}
      onCancel={(e) => { e.preventDefault(); close(); }}
      onClick={(e) => { if (e.target === ref.current) close(); }}>
      <div className="sheet-panel" tabIndex={-1}>
        <header className="sheet-head">
          <div>
            {eyebrow && <div className="eyebrow">{eyebrow}</div>}
            <h2 id={heading}>{title}</h2>
          </div>
          <button className="icon-btn" onClick={close} aria-label="Close"><X /></button>
        </header>
        <div className="sheet-body">{children}</div>
      </div>
    </dialog>
  );
}
