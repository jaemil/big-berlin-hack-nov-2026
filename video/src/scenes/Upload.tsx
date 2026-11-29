import React from "react";
import { AbsoluteFill, Easing, Freeze, Img, OffthreadVideo, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { AudioLines, Check, Glasses, Loader2, Mic } from "lucide-react";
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

const PANEL = { x: 880, y: 168, w: 820, h: 744 };
const ROW = { top: PANEL.y + 106, h: 72 };
const TILE = (i: number): Rect => ({ x: 220, y: 132 + i * 210, w: 380, h: 186, r: 18 });
const THUMB = (i: number): Rect => ({ x: PANEL.x + 28, y: ROW.top + i * ROW.h + 10, w: 92, h: 52, r: 8 });
const FLY = (i: number) => 44 + i * 7; // frame the tile leaves for the panel
const LAND = (i: number) => FLY(i) + 24;
const STEP0 = 106, STEP = 14;

// Deterministic speech-like waveform amplitudes (0.18–1.0) for the raw audio recording tile.
const WAVEFORM = Array.from({ length: 48 }, (_, i) => {
  const env = Math.sin((i + 1) * 0.42) * 0.3 + Math.sin(i * 1.15) * 0.25 + Math.cos(i * 0.73) * 0.2;
  const burst = i % 9 === 0 || i % 13 === 0 ? -0.25 : 0.1;
  return Math.max(0.18, Math.min(1, 0.55 + env + burst));
});
const MINI_WAVE = [0.35, 0.75, 0.5, 0.95, 0.6, 0.3, 0.85, 1, 0.55, 0.7, 0.4];

/** Raw kitchen-table audio recording card (transcribed later by the agent). */
const AudioTile: React.FC<{ detail: number }> = ({ detail }) => {
  const compact = 1 - detail;
  return (
    <div style={{ position: "relative", width: "100%", height: "100%", background: `radial-gradient(115% 115% at 15% 10%, #1c3a2d 0%, ${brand.stage} 72%)` }}>
      {/* Expanded tile view (on the left before flying) */}
      <div style={{ position: "absolute", inset: 0, padding: "14px 16px 0", opacity: detail }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 13, fontWeight: 600, color: "rgb(255 255 255 / 88%)" }}>
            <span style={{ width: 24, height: 24, borderRadius: 7, background: "rgb(255 255 255 / 12%)", display: "grid", placeItems: "center" }}>
              <Mic size={13} color="#fff" />
            </span>
            Audio recording
          </span>
          <span style={{ fontFamily: mono, fontSize: 11.5, padding: "2px 7px", borderRadius: 6, background: "rgb(255 255 255 / 10%)", color: "rgb(255 255 255 / 72%)" }}>MP3</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 3, height: 48, marginTop: 18, padding: "0 2px" }}>
          {WAVEFORM.map((amp, i) => (
            <span key={i} style={{ flex: 1, height: `${Math.round(amp * 100)}%`, borderRadius: 99, background: i % 5 === 0 ? brand.accent : brand.brandLight, opacity: 0.7 + amp * 0.3 }} />
          ))}
        </div>
      </div>

      {/* Compact thumbnail view (inside the upload row) */}
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "0 10px", opacity: compact }}>
        <AudioLines size={17} color="#fff" strokeWidth={2.2} style={{ flexShrink: 0 }} />
        <div style={{ display: "flex", alignItems: "center", gap: 2, height: 22, flex: 1 }}>
          {MINI_WAVE.map((amp, i) => (
            <span key={i} style={{ flex: 1, height: `${Math.round(amp * 100)}%`, borderRadius: 99, background: i % 4 === 1 ? brand.accent : brand.brandLight }} />
          ))}
        </div>
      </div>
    </div>
  );
};

/** Handshake freezes, the visit's recordings fly into Plenum, and the agent works through them. */
export const Upload: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const { heading, files, steps, result } = copy.upload;
  const last = files.length - 1;
  const panelIn = interpolate(frame, [18, 40], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const doneAt = STEP0 + steps.length * STEP;
  const resultIn = interpolate(frame, [doneAt, doneAt + 14], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.4)) });

  return (
    <AbsoluteFill style={{ fontFamily: font }}>
      <Backdrop />
      {/* left: what was captured on site */}
      <div style={{ position: "absolute", left: TILE(0).x, top: 76, display: "flex", alignItems: "center", gap: 12, fontSize: 24, fontWeight: 620, color: brand.ink,
        opacity: interpolate(frame, [20, 32, FLY(last) + 10, LAND(last)], [0, 1, 1, 0], clamp) }}>
        <Glasses size={26} color={brand.accent} /> {heading}
      </div>

      {/* right: Plenum */}
      <div style={{ position: "absolute", left: PANEL.x, top: PANEL.y, width: PANEL.w, height: PANEL.h, borderRadius: 22, background: "#fff",
        boxShadow: "0 30px 80px rgb(20 35 28 / 18%), 0 4px 14px rgb(20 35 28 / 8%)", border: "1px solid rgb(20 35 28 / 8%)",
        opacity: panelIn, transform: `translateY(${(1 - panelIn) * 30}px) scale(${0.97 + 0.03 * panelIn})` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "22px 28px 18px", borderBottom: `1px solid ${brand.line}` }}>
          <Logo size={34} />
          <div>
            <div style={{ fontSize: 24, fontWeight: 650, letterSpacing: "-0.02em", color: brand.ink }}>Lindenstraße 24</div>
            <div style={{ fontSize: 16, color: brand.muted }}>{frame < doneAt ? (frame < LAND(last) + 18 ? "Uploading site visit…" : "Agent at work…") : "Ready for review"}</div>
          </div>
        </div>
        {files.map((file, i) => {
          const landed = interpolate(frame, [LAND(i) - 4, LAND(i) + 6], [0, 1], clamp);
          const progress = interpolate(frame, [LAND(i), LAND(i) + 20 + i * 3], [0, 1], { ...clamp, easing: Easing.inOut(Easing.quad) });
          return (
            <div key={file.title} style={{ position: "absolute", left: 28 + 92 + 18, right: 28, top: ROW.top - PANEL.y + i * ROW.h + 11, opacity: landed }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <span style={{ fontSize: 18, fontWeight: 600, color: brand.ink }}>{file.title}</span>
                <span style={{ fontSize: 14.5, color: brand.muted, fontFamily: mono }}>{progress < 1 ? `${Math.round(progress * 100)}%` : "uploaded"}</span>
              </div>
              <div style={{ fontSize: 13.5, color: brand.muted, marginTop: 1 }}>{file.meta}</div>
              <div style={{ height: 5, borderRadius: 9, background: brand.line, marginTop: 6, overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${progress * 100}%`, background: progress < 1 ? brand.brandLight : brand.ok, borderRadius: 9 }} />
              </div>
            </div>
          );
        })}
        <div style={{ position: "absolute", left: 28, right: 28, top: ROW.top - PANEL.y + files.length * ROW.h + 16, borderTop: `1px solid ${brand.line}`, paddingTop: 16 }}>
          {steps.map((s, i) => {
            const start = STEP0 + i * STEP;
            const shown = interpolate(frame, [start - 8, start], [0, 1], clamp);
            const done = frame >= start + STEP - 2;
            return (
              <div key={s} style={{ display: "flex", alignItems: "center", gap: 14, height: 40, fontSize: 19, fontWeight: 520, color: done ? brand.ink : brand.ink2, opacity: shown, transform: `translateX(${(1 - shown) * 10}px)` }}>
                <span style={{ width: 26, height: 26, borderRadius: 99, display: "grid", placeItems: "center", background: done ? brand.ok : brand.brandSoft, color: done ? "#fff" : brand.brand }}>
                  {done ? <Check size={16} strokeWidth={3} /> : <Loader2 size={16} style={{ transform: `rotate(${frame * 14}deg)` }} />}
                </span>
                {s}
              </div>
            );
          })}
        </div>
        <div style={{ position: "absolute", left: 28, right: 28, bottom: 24, display: "flex", justifyContent: "center", opacity: resultIn, transform: `scale(${0.85 + 0.15 * resultIn})` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "13px 24px", borderRadius: 999, background: brand.brand, color: "#fff", fontSize: 21, fontWeight: 620 }}>
            <Check size={21} strokeWidth={3} /> {result}
          </div>
        </div>
      </div>

      {/* the recordings, flying from the left into the file rows */}
      {files.map((file, i) => {
        const appear = i === 0 ? 0 : 12 + i * 6;
        const keys: [number, Rect][] = i === 0
          ? [[0, { x: 0, y: 0, w: width, h: height, r: 0 }], [24, TILE(0)], [FLY(0), TILE(0)], [LAND(0), THUMB(0)]]
          : [[appear, { ...TILE(i), y: TILE(i).y + 36 }], [appear + 12, TILE(i)], [FLY(i), TILE(i)], [LAND(i), THUMB(i)]];
        const r = rectAt(frame, keys);
        const o = i === 0 ? 1 : interpolate(frame, [appear, appear + 9], [0, 1], clamp);
        const label = interpolate(frame, [i === 0 ? 20 : appear + 5, i === 0 ? 30 : appear + 14, FLY(i), FLY(i) + 8], [0, 1, 1, 0], clamp);
        const audioDetail = interpolate(frame, [FLY(i), FLY(i) + 10], [1, 0], clamp);
        return (
          <div key={file.title} style={{ position: "absolute", left: r.x, top: r.y, width: r.w, height: r.h, borderRadius: r.r, overflow: "hidden", opacity: o,
            boxShadow: frame < LAND(i) ? "0 18px 40px rgb(20 35 28 / 25%)" : "none", background: brand.stage }}>
            {i === 0 ? (
              <Freeze frame={0}>
                <OffthreadVideo src={staticFile(visit.src)} muted trimBefore={Math.round((visit.to - 0.1) * fps)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              </Freeze>
            ) : file.kind === "audio" ? (
              <AudioTile detail={audioDetail} />
            ) : (
              <Img src={staticFile(file.poster!)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            )}
            <div style={{ position: "absolute", inset: 0, background: "linear-gradient(transparent 45%, rgb(0 0 0 / 70%))", opacity: label }} />
            <div style={{ position: "absolute", left: 16, bottom: 12, color: "#fff", opacity: label }}>
              <div style={{ fontSize: 21, fontWeight: 640 }}>{file.title}</div>
              <div style={{ fontSize: 14.5, opacity: 0.85 }}>{file.meta}</div>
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
