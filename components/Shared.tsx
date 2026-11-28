"use client";
import { useEffect, useState, useRef, useId, type ReactNode } from "react";
import { X } from "lucide-react";
export function Title({ title }: { title: string }) {
  return <div className="title"><h1>{title}</h1></div>;
}
export function Drawer({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      aria-labelledby={heading}
      className={title === "Room preview" ? "expanded" : undefined}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="sheet">
        <div className="drawer-head">
          <h2 id={heading}>{title}</h2>
          <button onClick={close} aria-label="Close details">
            <X />
          </button>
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
