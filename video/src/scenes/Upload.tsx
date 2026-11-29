import React from "react";
import { AbsoluteFill, Easing, Freeze, Img, OffthreadVideo, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Check, Glasses, Loader2 } from "lucide-react";
import { brand, copy, visit } from "../config";
import { Backdrop, Logo, Sfx, font, mono } from "../components/ui";

type Rect = { x: number; y: number; w: number; h: number; r: number };
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const ease = Easing.bezier(0.65, 0, 0.35, 1);

function rectAt(frame: number, keys: [number, Rect][]): Rect {
  const f = keys.map((k) => k[0]);
  const v = (p: keyof Rect) => interpolate(frame, f, keys.map((k) => k[1][p]), { ...clamp, easing: ease });
  return { x: v("x"), y: v("y"), w: v("w"), h: v("h"), r: v("r") };
}

const PANEL = { x: 900, y: 200, w: 800, h: 660 };
const ROW = { top: PANEL.y + 116, h: 80 };
const TILE = (i: number): Rect => ({ x: 220, y: 200 + i * 240, w: 400, h: 210, r: 18 });
const THUMB = (i: number): Rect => ({ x: PANEL.x + 28, y: ROW.top + i * ROW.h + 13, w: 96, h: 54, r: 8 });
const FLY = (i: number) => 46 + i * 9; // frame the tile leaves for the panel
const LAND = (i: number) => FLY(i) + 26;
const STEP0 = 104, STEP = 15;

/** Handshake freezes, the visit's recordings fly into Plenum, and the agent works through them. */
export const Upload: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const { files, steps, result } = copy.upload;
  const panelIn = interpolate(frame, [18, 40], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const doneAt = STEP0 + steps.length * STEP;
  const resultIn = interpolate(frame, [doneAt, doneAt + 14], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.4)) });

  return (
    <AbsoluteFill style={{ fontFamily: font }}>
      <Backdrop />
      {/* left: what the glasses recorded */}
      <div style={{ position: "absolute", left: TILE(0).x, top: 118, display: "flex", alignItems: "center", gap: 12, fontSize: 24, fontWeight: 620, color: brand.ink,
        opacity: interpolate(frame, [20, 32, FLY(2) + 10, LAND(2)], [0, 1, 1, 0], clamp) }}>
        <Glasses size={26} color={brand.accent} /> Visit recorded · {files.length} clips
      </div>

      {/* right: Plenum */}
      <div style={{ position: "absolute", left: PANEL.x, top: PANEL.y, width: PANEL.w, height: PANEL.h, borderRadius: 22, background: "#fff",
        boxShadow: "0 30px 80px rgb(20 35 28 / 18%), 0 4px 14px rgb(20 35 28 / 8%)", border: "1px solid rgb(20 35 28 / 8%)",
        opacity: panelIn, transform: `translateY(${(1 - panelIn) * 30}px) scale(${0.97 + 0.03 * panelIn})` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "26px 28px 20px", borderBottom: `1px solid ${brand.line}` }}>
          <Logo size={34} />
          <div>
            <div style={{ fontSize: 24, fontWeight: 650, letterSpacing: "-0.02em", color: brand.ink }}>Lindenstraße 24</div>
            <div style={{ fontSize: 16, color: brand.muted }}>{frame < doneAt ? (frame < LAND(2) + 20 ? "Uploading site visit…" : "Agent at work…") : "Ready for review"}</div>
          </div>
        </div>
        {files.map((file, i) => {
          const landed = interpolate(frame, [LAND(i) - 4, LAND(i) + 6], [0, 1], clamp);
          const progress = interpolate(frame, [LAND(i), LAND(i) + 22 + i * 4], [0, 1], { ...clamp, easing: Easing.inOut(Easing.quad) });
          return (
            <div key={file.title} style={{ position: "absolute", left: 28 + 96 + 18, right: 28, top: ROW.top - PANEL.y + i * ROW.h + 14, opacity: landed }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <span style={{ fontSize: 19, fontWeight: 600, color: brand.ink }}>{file.title}</span>
                <span style={{ fontSize: 15, color: brand.muted, fontFamily: mono }}>{progress < 1 ? `${Math.round(progress * 100)}%` : "uploaded"}</span>
              </div>
              <div style={{ fontSize: 14, color: brand.muted, marginTop: 1 }}>{file.meta}</div>
              <div style={{ height: 5, borderRadius: 9, background: brand.line, marginTop: 8, overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${progress * 100}%`, background: progress < 1 ? brand.brandLight : brand.ok, borderRadius: 9 }} />
              </div>
            </div>
          );
        })}
        <div style={{ position: "absolute", left: 28, right: 28, top: ROW.top - PANEL.y + files.length * ROW.h + 24, borderTop: `1px solid ${brand.line}`, paddingTop: 20 }}>
          {steps.map((s, i) => {
            const start = STEP0 + i * STEP;
            const shown = interpolate(frame, [start - 8, start], [0, 1], clamp);
            const done = frame >= start + STEP - 2;
            return (
              <div key={s} style={{ display: "flex", alignItems: "center", gap: 14, height: 44, fontSize: 20, fontWeight: 520, color: done ? brand.ink : brand.ink2, opacity: shown, transform: `translateX(${(1 - shown) * 10}px)` }}>
                <span style={{ width: 28, height: 28, borderRadius: 99, display: "grid", placeItems: "center", background: done ? brand.ok : brand.brandSoft, color: done ? "#fff" : brand.brand }}>
                  {done ? <Check size={17} strokeWidth={3} /> : <Loader2 size={17} style={{ transform: `rotate(${frame * 14}deg)` }} />}
                </span>
                {s}
              </div>
            );
          })}
        </div>
        <div style={{ position: "absolute", left: 28, right: 28, bottom: 26, display: "flex", justifyContent: "center", opacity: resultIn, transform: `scale(${0.85 + 0.15 * resultIn})` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 24px", borderRadius: 999, background: brand.brand, color: "#fff", fontSize: 22, fontWeight: 620 }}>
            <Check size={22} strokeWidth={3} /> {result}
          </div>
        </div>
      </div>

      {/* the recordings, flying from the left into the file rows */}
      {files.map((file, i) => {
        const appear = i === 0 ? 0 : 14 + i * 7;
        const keys: [number, Rect][] = i === 0
          ? [[0, { x: 0, y: 0, w: width, h: height, r: 0 }], [24, TILE(0)], [FLY(0), TILE(0)], [LAND(0), THUMB(0)]]
          : [[appear, { ...TILE(i), y: TILE(i).y + 40 }], [appear + 14, TILE(i)], [FLY(i), TILE(i)], [LAND(i), THUMB(i)]];
        const r = rectAt(frame, keys);
        const o = i === 0 ? 1 : interpolate(frame, [appear, appear + 10], [0, 1], clamp);
        const label = interpolate(frame, [i === 0 ? 20 : appear + 6, i === 0 ? 30 : appear + 16, FLY(i), FLY(i) + 8], [0, 1, 1, 0], clamp);
        return (
          <div key={file.title} style={{ position: "absolute", left: r.x, top: r.y, width: r.w, height: r.h, borderRadius: r.r, overflow: "hidden", opacity: o,
            boxShadow: frame < LAND(i) ? "0 18px 40px rgb(20 35 28 / 25%)" : "none", background: brand.stage }}>
            {i === 0 ? (
              <Freeze frame={0}>
                <OffthreadVideo src={staticFile(visit.src)} muted trimBefore={Math.round((visit.to - 0.1) * fps)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              </Freeze>
            ) : (
              <Img src={staticFile(file.poster)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            )}
            <div style={{ position: "absolute", inset: 0, background: "linear-gradient(transparent 45%, rgb(0 0 0 / 70%))", opacity: label }} />
            <div style={{ position: "absolute", left: 18, bottom: 14, color: "#fff", opacity: label }}>
              <div style={{ fontSize: 22, fontWeight: 640 }}>{file.title}</div>
              <div style={{ fontSize: 15, opacity: 0.85 }}>{file.meta}</div>
            </div>
          </div>
        );
      })}

      {files.map((_, i) => <Sfx key={i} at={FLY(i)} name="whoosh" volume={0.5} />)}
      {steps.map((_, i) => <Sfx key={i} at={STEP0 + i * STEP + STEP - 2} name="tick" volume={0.5} />)}
      <Sfx at={doneAt} name="done" volume={0.6} />
    </AbsoluteFill>
  );
};
