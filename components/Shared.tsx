"use client";
import { useEffect, useState, useRef, useId, type ReactNode } from "react";
import { RiCloseLine as X } from "@remixicon/react";

export function Title({ title }: { title: string }) {
  return <h1 className="sr-only">{title}</h1>;
}

/** Centered modal dialog for small forms. */
export function Drawer({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog aria-labelledby={heading} className="modal-dialog" ref={ref}
      onCancel={(e) => { e.preventDefault(); close(); }}
      onClick={(e) => { if (e.target === ref.current) close(); }}>
      <div className="modal-panel">
        <div className="sheet-head">
          <h2 id={heading}>{title}</h2>
          <button className="icon-btn" onClick={close} aria-label="Close"><X /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function useSaved<T>(key: string, initial: T) {
  const [value, set] = useState<T>(initial),
    [ready, loaded] = useState(false);
  useEffect(() => {
    try {
      const v = localStorage.getItem(key);
      if (v) set(JSON.parse(v));
    } catch {}
    loaded(true);
  }, [key]);
  useEffect(() => {
    if (ready)
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {}
  }, [ready, value, key]);
  return [value, set] as const;
}
