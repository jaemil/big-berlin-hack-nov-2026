import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { brand } from "../config";
import { Backdrop, Logo, Wordmark, font, useIn } from "../components/ui";

export const Outro: React.FC = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const fadeIn = interpolate(frame, [0, 12], [0, 1], { extrapolateRight: "clamp" });
  const mark = useIn(4, 18);
  const slogan = interpolate(frame, [14, 30], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  const foot = interpolate(frame, [28, 42], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const out = interpolate(frame, [durationInFrames - 8, durationInFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ opacity: fadeIn * out }}>
      <Backdrop />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", fontFamily: font }}>
        <div style={{ display: "flex", alignItems: "center", gap: 22, transform: `scale(${0.9 + 0.1 * mark})` }}>
          <Logo size={84} t={mark} />
          <Wordmark size={92} />
        </div>
        <div style={{ marginTop: 30, fontSize: 44, fontWeight: 560, letterSpacing: "-0.03em", color: brand.ink, opacity: slogan, transform: `translateY(${(1 - slogan) * 14}px)` }}>
          {brand.slogan}
        </div>
        <div style={{ marginTop: 14, fontSize: 22, color: brand.muted, opacity: foot }}>{brand.tagline}</div>
        <div style={{ position: "absolute", bottom: 64, fontSize: 18, color: brand.muted, opacity: foot, letterSpacing: "0.02em" }}>{brand.footer}</div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
