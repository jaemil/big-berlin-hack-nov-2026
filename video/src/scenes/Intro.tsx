import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { brand } from "../config";
import { Backdrop, Logo, Wordmark, font, useIn } from "../components/ui";

/** Logo assembles, the wordmark slides out, the slogan follows; then it hands over to the footage. */
export const Intro: React.FC = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const mark = useIn(2, 18);
  const word = interpolate(frame, [16, 36], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  const words = brand.slogan.split(" ");
  const out = interpolate(frame, [durationInFrames - 12, durationInFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const zoom = interpolate(frame, [0, durationInFrames], [1, 1.04]);
  return (
    <AbsoluteFill style={{ opacity: out }}>
      <Backdrop />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", transform: `scale(${zoom})` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 26 }}>
          <div style={{ transform: `scale(${0.7 + 0.3 * mark})` }}><Logo size={104} t={mark} /></div>
          <div style={{ overflow: "hidden", width: 380 * word, whiteSpace: "nowrap" }}>
            <div style={{ transform: `translateX(${(1 - word) * -40}px)`, opacity: word }}><Wordmark size={112} /></div>
          </div>
        </div>
        <div style={{ marginTop: 38, display: "flex", gap: 16, fontFamily: font, fontSize: 46, fontWeight: 560, letterSpacing: "-0.03em", color: brand.ink }}>
          {words.map((w, i) => {
            const k = interpolate(frame, [34 + i * 5, 46 + i * 5], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
            const accent = i >= words.length / 2;
            return <span key={i} style={{ opacity: k, transform: `translateY(${(1 - k) * 18}px)`, color: accent ? brand.brand : brand.ink }}>{w}</span>;
          })}
        </div>
        <div style={{ marginTop: 18, fontFamily: font, fontSize: 22, color: brand.muted, opacity: interpolate(frame, [62, 76], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) }}>
          {brand.tagline}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
