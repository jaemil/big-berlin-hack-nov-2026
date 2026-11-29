import React from "react";
import { AbsoluteFill, Easing, Html5Audio, OffthreadVideo, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { brand } from "../config";
import { captures, plan } from "../captures";
import type { CaptureName } from "../config";

export const font = "'Geist', -apple-system, 'Segoe UI', sans-serif";
export const mono = "'Geist Mono', ui-monospace, monospace";

export const Fonts: React.FC = () => (
  <style>{`
    @font-face { font-family: 'Geist'; src: url(${staticFile("fonts/Geist.woff2")}) format('woff2'); font-weight: 100 900; }
    @font-face { font-family: 'Geist Mono'; src: url(${staticFile("fonts/GeistMono.woff2")}) format('woff2'); font-weight: 100 900; }
  `}</style>
);

/** 0 → 1 spring that starts at `delay` frames. */
export function useIn(delay = 0, damping = 200, durationInFrames?: number) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config: { damping }, durationInFrames });
}

/** Fades something in at `from` and out at `to` (frames), with a small rise. */
export function useShow(from: number, to: number, fade = 10) {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [from, from + fade, to - fade, to], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const y = interpolate(frame, [from, from + fade + 4], [14, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  return { opacity, y };
}

export const Sfx: React.FC<{ at: number; name: string; volume?: number }> = ({ at, name, volume = 1 }) => (
  <Sequence from={Math.max(0, Math.round(at))} durationInFrames={60} layout="none">
    <Html5Audio src={staticFile(`sfx/${name}.wav`)} volume={volume} />
  </Sequence>
);

/** The Plenum mark: three facets that assemble. `t` 0 → 1. */
export const Logo: React.FC<{ size: number; t?: number; color?: string; light?: string }> = ({ size, t = 1, color = brand.brandDeep, light = brand.brandLight }) => {
  const p = (i: number) => Math.min(1, Math.max(0, t * 1.6 - i * 0.25));
  const tr = (i: number, dx: number, dy: number) => ({
    transform: `translate(${(1 - p(i)) * dx}px, ${(1 - p(i)) * dy}px)`,
    opacity: p(i),
  });
  return (
    <svg width={size} height={size * 34 / 32} viewBox="0 0 32 34" fill="none" style={{ overflow: "visible" }}>
      <path d="M2 9 16 1l14 8-14 8L2 9Z" fill={color} style={tr(0, 0, -8)} />
      <path d="m2 12 12.5 7v14L2 26V12Z" fill={color} style={tr(1, -8, 4)} />
      <path d="M18 19 30 12v7l-12 7v-7Z" fill={light} style={tr(2, 8, 4)} />
    </svg>
  );
};

export const Wordmark: React.FC<{ size: number; color?: string }> = ({ size, color = brand.brandDeep }) => (
  <span style={{ fontFamily: font, fontSize: size, fontWeight: 650, letterSpacing: "-0.04em", color }}>{brand.name}</span>
);

/** Plays the chosen parts of a captured app clip back to back. */
export const CaptureClip: React.FC<{ name: CaptureName; holdLast?: boolean }> = ({ name }) => {
  const { parts } = plan(name);
  const { fps } = useVideoConfig();
  return (
    <>
      {parts.map((p, i) => (
        <Sequence key={i} from={p.start} durationInFrames={i === parts.length - 1 ? 100000 : p.frames} layout="none">
          <OffthreadVideo src={staticFile(`captures/${name}.mp4`)} muted playbackRate={p.rate}
            trimBefore={Math.round(p.from * fps)}
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
        </Sequence>
      ))}
    </>
  );
};

export type Shot = { at: number; x?: number; y?: number; s: number; dur?: number };

/**
 * Zooms into the app like a screen recording edit. Shots are in the captured viewport's CSS pixels
 * (1600×900 for the desktop clips); each shot eases in over `dur` frames from `at`.
 */
export const Camera: React.FC<{ shots: Shot[]; viewport: { width: number; height: number }; children: React.ReactNode }> = ({ shots, viewport, children }) => {
  const frame = useCurrentFrame();
  let cur = { x: viewport.width / 2, y: viewport.height / 2, s: 1 };
  for (const shot of shots) {
    if (frame < shot.at) break;
    const k = interpolate(frame, [shot.at, shot.at + (shot.dur ?? 24)], [0, 1], { extrapolateRight: "clamp", easing: Easing.bezier(0.65, 0, 0.35, 1) });
    const to = { x: shot.x ?? viewport.width / 2, y: shot.y ?? viewport.height / 2, s: shot.s };
    cur = { x: cur.x + (to.x - cur.x) * k, y: cur.y + (to.y - cur.y) * k, s: cur.s + (to.s - cur.s) * k };
  }
  // Keep the zoomed view inside the clip so no edge shows.
  const hw = viewport.width / (2 * cur.s), hh = viewport.height / (2 * cur.s);
  const cx = Math.min(viewport.width - hw, Math.max(hw, cur.x));
  const cy = Math.min(viewport.height - hh, Math.max(hh, cur.y));
  const tx = (viewport.width / 2 - cx * cur.s) / viewport.width * 100;
  const ty = (viewport.height / 2 - cy * cur.s) / viewport.height * 100;
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <AbsoluteFill style={{ transformOrigin: "0 0", transform: `translate(${tx}%, ${ty}%) scale(${cur.s})` }}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- app stage layout

/** Geometry of the browser window that every app scene shares, so cuts look like clicks. */
export const WIN = { x: 240, y: 92, w: 1440, chrome: 38 };
export const winH = WIN.w * 9 / 16;

export const Backdrop: React.FC = () => (
  <AbsoluteFill style={{ background: `radial-gradient(120% 90% at 50% 0%, #fbfaf6 0%, ${brand.bg} 55%, #e9e7df 100%)` }} />
);

export const BrowserFrame: React.FC<{ url: string; children: React.ReactNode; style?: React.CSSProperties }> = ({ url, children, style }) => (
  <div style={{
    position: "absolute", left: WIN.x, top: WIN.y, width: WIN.w, height: winH + WIN.chrome, borderRadius: 16, overflow: "hidden",
    background: "#fff", boxShadow: "0 1px 0 rgb(255 255 255 / 60%) inset, 0 30px 80px rgb(20 35 28 / 22%), 0 6px 18px rgb(20 35 28 / 10%)",
    border: "1px solid rgb(20 35 28 / 10%)", ...style,
  }}>
    <div style={{ height: WIN.chrome, display: "flex", alignItems: "center", gap: 8, padding: "0 16px", background: "#f6f5f0", borderBottom: `1px solid ${brand.line}` }}>
      {["#ec6a5e", "#f4bf4f", "#61c554"].map((c) => <i key={c} style={{ width: 12, height: 12, borderRadius: 99, background: c, display: "block" }} />)}
      <div style={{ marginLeft: 18, flex: 1, maxWidth: 560, height: 24, borderRadius: 7, background: "#fff", border: `1px solid ${brand.line}`, display: "flex", alignItems: "center", gap: 8, padding: "0 10px", fontFamily: font, fontSize: 13, color: brand.ink2 }}>
        <svg width="12" height="13" viewBox="0 0 32 34"><path d="M2 9 16 1l14 8-14 8L2 9Z" fill={brand.brandDeep} /><path d="m2 12 12.5 7v14L2 26V12Z" fill={brand.brandDeep} /><path d="M18 19 30 12v7l-12 7v-7Z" fill={brand.brandLight} /></svg>
        {url}
      </div>
    </div>
    <div style={{ position: "relative", width: WIN.w, height: winH, overflow: "hidden" }}>{children}</div>
  </div>
);

/** Chapter title above the window. */
export const Chapter: React.FC<{ n?: number; title: string; delay?: number }> = ({ n, title, delay = 0 }) => {
  const k = useIn(delay);
  return (
    <div style={{ position: "absolute", left: WIN.x + 4, top: 30, display: "flex", alignItems: "center", gap: 14, fontFamily: font, opacity: k, transform: `translateY(${(1 - k) * 10}px)` }}>
      {n !== undefined && <span style={{ fontFamily: mono, fontSize: 15, fontWeight: 600, color: brand.accent, letterSpacing: "0.04em" }}>{String(n).padStart(2, "0")}</span>}
      <span style={{ width: 22, height: 2, background: brand.accent, opacity: 0.5 }} />
      <span style={{ fontSize: 26, fontWeight: 640, letterSpacing: "-0.025em", color: brand.ink }}>{title}</span>
    </div>
  );
};

/** Story line under the window. */
export const Caption: React.FC<{ from: number; to: number; text: React.ReactNode; tone?: "default" | "alert" }> = ({ from, to, text, tone = "default" }) => {
  const { opacity, y } = useShow(from, to, 9);
  if (opacity <= 0) return null;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: WIN.y + winH + WIN.chrome + 22, display: "flex", justifyContent: "center", opacity, transform: `translateY(${y}px)` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, fontFamily: font, fontSize: 25, fontWeight: 520, letterSpacing: "-0.015em", color: brand.ink }}>
        <i style={{ width: 9, height: 9, borderRadius: 99, background: tone === "alert" ? brand.bad : brand.accent, display: "block", boxShadow: `0 0 0 5px ${tone === "alert" ? "rgb(209 63 47 / 15%)" : "rgb(229 103 43 / 15%)"}` }} />
        {text}
      </div>
    </div>
  );
};

/** One app scene: backdrop, chapter, browser window with a zoomable capture, captions. */
export const AppScene: React.FC<{
  n?: number; chapter: string; capture: CaptureName; url: string; shots?: Shot[]; children?: React.ReactNode; enter?: boolean;
}> = ({ n, chapter, capture, url, shots = [], children, enter = false }) => {
  const k = useIn(0, 200, 20);
  const s = enter ? 0.96 + 0.04 * k : 1;
  return (
    <AbsoluteFill>
      <Backdrop />
      <Chapter n={n} title={chapter} delay={enter ? 6 : 0} />
      <BrowserFrame url={url} style={enter ? { opacity: k, transform: `scale(${s})`, transformOrigin: "50% 60%" } : undefined}>
        <Camera shots={shots} viewport={captures[capture].viewport}>
          <CaptureClip name={capture} />
        </Camera>
      </BrowserFrame>
      {children}
    </AbsoluteFill>
  );
};
