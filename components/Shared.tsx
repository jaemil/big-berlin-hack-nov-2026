"use client";
import { useEffect, useState, useRef, useId, type ReactNode } from "react";
import Link from "next/link";
import {
  Layers3,
  LayoutDashboard,
  ScanLine,
  RotateCcw,
  X,
  FlaskConical,
} from "lucide-react";
export function Header({
  capture = false,
  reset,
}: {
  capture?: boolean;
  reset: () => void;
}) {
  return (
    <header>
      <div className="header-inner">
        <Link href="/workspace" className="brand">
          <i>
            <Layers3 size={21} />
          </i>
          Site Visit Copilot
        </Link>
        <nav aria-label="Scenes">
          <Link href="/workspace" aria-current={!capture ? "page" : undefined}>
            <LayoutDashboard />
            Workspace
          </Link>
          <Link href="/record" aria-current={capture ? "page" : undefined}>
            <ScanLine />
            Capture
          </Link>
        </nav>
        <div className="header-end">
          <span className="demo">
            <FlaskConical /> Demo
          </span>
          <button
            className="reset"
            title="Reset demo"
            aria-label="Reset demo"
            onClick={reset}
          >
            <RotateCcw />
          </button>
        </div>
      </div>
    </header>
  );
}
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
