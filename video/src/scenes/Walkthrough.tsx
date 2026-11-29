import React from "react";
import { AbsoluteFill, Freeze, OffthreadVideo, staticFile, useVideoConfig } from "remotion";
import { walkthrough } from "../config";
import { Backdrop, useIn } from "../components/ui";

/** Where the screen recording sits on the stage: as large as possible, still framed like a window. */
export const CARD = (() => {
  const h = 1010;
  const w = Math.round((walkthrough.width * h) / walkthrough.height);
  return { w, h, x: Math.round((1920 - w) / 2), y: Math.round((1080 - h) / 2) };
})();

/** The recording inside its card. `freezeAt` (seconds in the recording) shows a single still. */
export const WalkthroughCard: React.FC<{ freezeAt?: number; style?: React.CSSProperties }> = ({ freezeAt, style }) => {
  const { fps } = useVideoConfig();
  const video = (from: number, muted: boolean) => (
    <OffthreadVideo src={staticFile(walkthrough.src)} muted={muted} trimBefore={Math.round(from * fps)} style={{ width: "100%", height: "100%", display: "block" }} />
  );
  return (
    <div style={{ position: "absolute", left: CARD.x, top: CARD.y, width: CARD.w, height: CARD.h, borderRadius: 18, overflow: "hidden", background: "#f9f7f3",
      boxShadow: "0 30px 80px rgb(20 35 28 / 22%), 0 6px 18px rgb(20 35 28 / 10%)", border: "1px solid rgb(20 35 28 / 10%)", ...style }}>
      {freezeAt === undefined ? video(walkthrough.from, false) : <Freeze frame={0}>{video(freezeAt, true)}</Freeze>}
    </div>
  );
};

/** The founder walks through Plenum himself (Loom recording), up to "Copy link". */
export const Walkthrough: React.FC = () => {
  const k = useIn(0, 200, 20);
  return (
    <AbsoluteFill>
      <Backdrop />
      <WalkthroughCard style={{ opacity: k, transform: `scale(${0.96 + 0.04 * k})`, transformOrigin: "50% 60%" }} />
    </AbsoluteFill>
  );
};
