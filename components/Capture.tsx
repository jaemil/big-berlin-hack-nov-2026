"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { RiCameraLine as Camera, RiPauseFill as Pause, RiPlayFill as Play, RiCheckLine as Check, RiUploadLine as Upload, RiFocus3Line as Focus, RiTimerLine as Timer, RiDeleteBinLine as Trash2, RiScanLine as ScanLine } from "@remixicon/react";
import { Drawer, useSaved } from "./Shared";
import type { World } from "../lib/world";
import { clock } from "../lib/demo";
type CaptureState = {
  mode: "idle" | "recording" | "paused" | "processing" | "ready";
  seconds: number;
  shots: number;
  imports: number;
};
const initial: CaptureState = {
  mode: "idle",
  seconds: 0,
  shots: 0,
  imports: 0,
};
export default function Capture({ world }: { world: World }) {
  const [s, set] = useSaved("copilot:capture:v1", initial),
    [files, select] = useState<File[]>([]),
    [importing, open] = useState(false);
  useEffect(() => {
    if (s.mode === "recording") {
      const id = setInterval(
        () => set((v) => ({ ...v, seconds: v.seconds + 1 })),
        1000,
      );
      return () => clearInterval(id);
    }
    if (s.mode === "processing") {
      const id = setTimeout(() => set((v) => ({ ...v, mode: "ready" })), 1100);
      return () => clearTimeout(id);
    }
  }, [s.mode, set]);
  const finished = s.mode === "ready" || s.mode === "processing";
  function reset() {
    set(initial);
    select([]);
    open(false);
  }
  return (
    <>
      <main className="capture">
        <h1 className="sr-only">Capture · Lindenstraße 24</h1>
        <section className="capture-card">
          <div className="capture-image">
            <img src={world.still} alt={world.title} />
            <span className="camera-label">
              <ScanLine />
              Simulated capture
            </span>
            <span className="timer">
              <Timer />
              {clock(s.seconds)}
            </span>
          </div>
          <div className="capture-content">
            {finished ? (
              <div aria-live="polite">
                <h2>
                  {s.mode === "processing"
                    ? "Preparing review…"
                    : "Visit ready for review"}
                </h2>
                {s.mode === "ready" && (
                  <>
                    <p>
                      {s.shots} {s.shots === 1 ? "capture" : "captures"} ·{" "}
                      {s.imports} imported {s.imports === 1 ? "clip" : "clips"}
                    </p>
                    <p>The workspace includes the boiler-room demo notes.</p>
                    <Link className="primary" href="/workspace">
                      Open workspace
                    </Link>
                    <button className="new-capture" onClick={reset}>New capture</button>
                  </>
                )}
              </div>
            ) : (
              <>
                <div className="guide">
                  <Focus />
                  <span>Capture a view of the workspace.</span>
                </div>
                <div className="capture-controls">
                  <button
                    className="primary"
                    onClick={() =>
                      set((v) => ({
                        ...v,
                        mode: v.mode === "recording" ? "paused" : "recording",
                      }))
                    }
                  >
                    {s.mode === "recording" ? <Pause /> : <Play />}
                    {s.mode === "recording"
                      ? "Pause"
                      : s.mode === "paused"
                        ? "Resume"
                        : "Start recording"}
                  </button>
                  <button
                    className="secondary"
                    disabled={s.mode !== "recording"}
                    onClick={() => set((v) => ({ ...v, shots: v.shots + 1 }))}
                  >
                    <Camera />
                    Capture photo
                  </button>
                </div>
                <div className="capture-links">
                  <button onClick={() => open(true)}>
                    <Upload />
                    Import clips
                  </button>
                  <button
                    disabled={s.mode === "idle"}
                    onClick={() => set((v) => ({ ...v, mode: "processing" }))}
                  >
                    <Check />
                    Finish
                  </button>
                </div>
              </>
            )}
          </div>
        </section>
        <section className="capture-evidence card">
          <h2>
            Captured evidence <span className="count">{s.shots}</span>
          </h2>
          {s.shots === 0 ? (
            <p>Captured photos will appear here.</p>
          ) : (
            <div className="shots">
              {Array.from({ length: s.shots }, (_, i) => (
                <img
                  key={i}
                  src={world.still}
                  alt={world.title + " · capture " + (i + 1)}
                />
              ))}
            </div>
          )}
        </section>
      </main>
      {importing && (
        <Drawer title="Import clips" close={() => open(false)}>
          <label className="upload">
            <Upload />
            Select phone or glasses clips
            <input
              type="file"
              multiple
              accept="video/*"
              onChange={(e) => {
                const clips = Array.from(e.currentTarget.files ?? []);
                select((v) => [...v, ...clips]);
                e.target.value = "";
              }}
            />
          </label>
          {files.map((f, i) => (
            <div className="file" key={i}>
              <span>
                {f.name}
                <small>
                  {Math.ceil(f.size / 1024)} KB · {f.type || "Video"}
                </small>
              </span>
              <button
                aria-label={"Remove " + f.name}
                onClick={() => select((v) => v.filter((_, j) => j !== i))}
              >
                <Trash2 />
              </button>
            </div>
          ))}
          <button
            className="primary"
            disabled={!files.length}
            onClick={() => {
              set((v) => ({ ...v, mode: "processing", imports: files.length }));
              open(false);
              select([]);
            }}
          >
            Prepare review
          </button>
        </Drawer>
      )}
    </>
  );
}
