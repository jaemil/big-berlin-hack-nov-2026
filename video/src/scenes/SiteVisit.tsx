import React from "react";
import { AbsoluteFill, Easing, OffthreadVideo, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Glasses } from "lucide-react";
import { brand, visit } from "../config";
import { Sfx, font, mono } from "../components/ui";
import { Subtitles } from "../components/Subtitles";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** The real recording: arrival, double-tap on the glasses, the homeowner picks the corner, handshake. */
export const SiteVisit: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = visit.from + frame / fps; // seconds in the recording
  const f = (sec: number) => (sec - visit.from) * fps; // recording seconds → scene frame
  const tap = f(visit.tapAt);
  const stop = f(visit.handshakeAt);
  const fadeIn = interpolate(frame, [0, 12], [0, 1], clamp);

  return (
    <AbsoluteFill style={{ background: "#000" }}>
      <AbsoluteFill style={{ opacity: fadeIn }}>
        <OffthreadVideo src={staticFile(visit.src)} trimBefore={Math.round(visit.from * fps)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
        <AbsoluteFill style={{ background: "radial-gradient(ellipse at center, transparent 55%, rgb(0 0 0 / 38%) 100%)" }} />
      </AbsoluteFill>

      <LowerThird from={f(visit.lowerThird.from)} to={f(visit.lowerThird.to)} />
      <GlassesLabel from={f(visit.glassesLabel.from)} to={f(visit.glassesLabel.to)} />
      <DoubleTap at={tap} />
      <RecordingHud start={tap + 10} stop={stop} />
      <Subtitles lines={visit.lines} time={t} highlights={visit.highlights} />

      <Sfx at={tap - 2} name="tap" volume={0.8} />
      <Sfx at={tap + 9} name="rec" volume={0.7} />
      <Sfx at={stop} name="stop" volume={0.6} />
    </AbsoluteFill>
  );
};

const LowerThird: React.FC<{ from: number; to: number }> = ({ from, to }) => {
  const frame = useCurrentFrame();
  const k = interpolate(frame, [from, from + 14], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const o = interpolate(frame, [to - 10, to], [1, 0], clamp);
  if (frame < from || frame > to) return null;
  return (
    <div style={{ position: "absolute", left: 80, bottom: 96, fontFamily: font, opacity: o }}>
      <div style={{ display: "flex", alignItems: "stretch", gap: 18 }}>
        <div style={{ width: 5, borderRadius: 3, background: brand.accent, transform: `scaleY(${k})`, transformOrigin: "top" }} />
        <div style={{ overflow: "hidden" }}>
          <div style={{ transform: `translateX(${(1 - k) * -30}px)`, opacity: k }}>
            <div style={{ fontSize: 44, fontWeight: 650, letterSpacing: "-0.03em", color: "#fff", textShadow: "0 2px 18px rgb(0 0 0 / 45%)" }}>{visit.lowerThird.title}</div>
            <div style={{ fontSize: 22, color: "rgb(255 255 255 / 85%)", marginTop: 2, textShadow: "0 2px 12px rgb(0 0 0 / 45%)" }}>{visit.lowerThird.sub}</div>
          </div>
        </div>
      </div>
    </div>
  );
};

const GlassesLabel: React.FC<{ from: number; to: number }> = ({ from, to }) => {
  const frame = useCurrentFrame();
  const k = interpolate(frame, [from, from + 12], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.6)) });
  const o = interpolate(frame, [to - 8, to], [1, 0], clamp);
  if (frame < from || frame > to) return null;
  return (
    <div style={{
      position: "absolute", left: 80, top: 80, display: "flex", alignItems: "center", gap: 12, padding: "12px 20px 12px 14px", borderRadius: 999,
      background: "rgb(16 21 18 / 72%)", backdropFilter: "blur(10px)", color: "#fff", fontFamily: font, fontSize: 22, fontWeight: 540,
      border: "1px solid rgb(255 255 255 / 18%)", opacity: o * k, transform: `scale(${0.8 + 0.2 * k})`, transformOrigin: "left center",
    }}>
      <span style={{ display: "grid", placeItems: "center", width: 36, height: 36, borderRadius: 99, background: brand.accent }}><Glasses size={20} strokeWidth={2.2} /></span>
      {visit.glassesLabel.text}
    </div>
  );
};

/** Two ripples on the glasses (the double-tap), then a short flash. */
const DoubleTap: React.FC<{ at: number }> = ({ at }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const [px, py] = [visit.tapPos[0] * width, visit.tapPos[1] * height];
  if (frame < at - 4 || frame > at + 44) return null;
  const ring = (start: number) => {
    const k = interpolate(frame, [start, start + 18], [0, 1], { ...clamp, easing: Easing.out(Easing.quad) });
    return k > 0 && k < 1 ? (
      <>
        <div style={{ position: "absolute", left: px, top: py, width: 220, height: 220, marginLeft: -110, marginTop: -110, borderRadius: 999,
          border: `6px solid ${brand.accent}`, boxShadow: `0 0 24px ${brand.accent}`, transform: `scale(${0.2 + k * 1.1})`, opacity: 1 - k }} />
        <div style={{ position: "absolute", left: px, top: py, width: 34, height: 34, marginLeft: -17, marginTop: -17, borderRadius: 999,
          background: "#fff", boxShadow: `0 0 0 6px ${brand.accent}`, opacity: interpolate(k, [0, 0.15, 0.5], [0, 1, 0], clamp) }} />
      </>
    ) : null;
  };
  const label = interpolate(frame, [at, at + 6, at + 34, at + 44], [0, 1, 1, 0], clamp);
  const flash = interpolate(frame, [at + 9, at + 11, at + 22], [0, 0.32, 0], clamp);
  return (
    <AbsoluteFill>
      {ring(at - 4)}
      {ring(at + 1)}
      <div style={{ position: "absolute", left: px + 120, top: py - 28, display: "flex", alignItems: "center", gap: 10, padding: "10px 18px", borderRadius: 12, background: "#fff", color: brand.ink,
        fontFamily: font, fontSize: 26, fontWeight: 620, opacity: label, transform: `translateX(${(1 - label) * -16}px)`, boxShadow: "0 10px 30px rgb(0 0 0 / 30%)" }}>
        <i style={{ width: 12, height: 12, borderRadius: 99, background: "#ff3b30", display: "block" }} />
        Double-tap: recording starts
      </div>
      <AbsoluteFill style={{ background: "#fff", opacity: flash }} />
    </AbsoluteFill>
  );
};

/** Viewfinder corners and a REC chip while the glasses record. */
const RecordingHud: React.FC<{ start: number; stop: number }> = ({ start, stop }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (frame < start) return null;
  const k = interpolate(frame, [start, start + 12], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const stopped = frame >= stop;
  const elapsed = Math.max(0, (Math.min(frame, stop) - start) / fps);
  const time = `00:${String(Math.floor(elapsed)).padStart(2, "0")}`;
  const blink = stopped ? 1 : 0.55 + 0.45 * Math.cos((frame - start) / 6);
  const inset = 48 + (1 - k) * 30;
  const corner = (pos: React.CSSProperties, rot: number) => (
    <div style={{ position: "absolute", width: 70, height: 70, ...pos, borderTop: "4px solid rgb(255 255 255 / 90%)", borderLeft: "4px solid rgb(255 255 255 / 90%)", borderTopLeftRadius: 18, transform: `rotate(${rot}deg)`, opacity: k * (stopped ? 0.4 : 1) }} />
  );
  return (
    <AbsoluteFill>
      {corner({ left: inset, top: inset }, 0)}
      {corner({ right: inset, top: inset }, 90)}
      {corner({ right: inset, bottom: inset }, 180)}
      {corner({ left: inset, bottom: inset }, 270)}
      <div style={{
        position: "absolute", right: 96, top: 84, display: "flex", alignItems: "center", gap: 14, padding: "10px 18px", borderRadius: 999,
        background: "rgb(16 21 18 / 72%)", backdropFilter: "blur(10px)", border: "1px solid rgb(255 255 255 / 16%)", color: "#fff",
        fontFamily: font, fontSize: 20, fontWeight: 600, opacity: k, transform: `translateY(${(1 - k) * -10}px)`,
      }}>
        {stopped
          ? <i style={{ width: 14, height: 14, borderRadius: 3, background: "#fff", display: "block" }} />
          : <i style={{ width: 14, height: 14, borderRadius: 99, background: "#ff3b30", opacity: blink, display: "block", boxShadow: "0 0 12px #ff3b30" }} />}
        <span>{stopped ? "Saved" : "REC"}</span>
        <span style={{ fontFamily: mono, fontWeight: 500 }}>{time}</span>
        <span style={{ width: 1, height: 18, background: "rgb(255 255 255 / 30%)" }} />
        <Glasses size={20} />
        <span style={{ fontWeight: 500, opacity: 0.85 }}>Ray-Ban Meta</span>
      </div>
    </AbsoluteFill>
  );
};
