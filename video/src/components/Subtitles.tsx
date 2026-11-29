import React from "react";
import { brand } from "../config";
import { font } from "./ui";

type Line = { t: number; end: number; speaker: string; text: string };

/** Burned-in subtitles for the footage; `highlights` get a marker behind them. */
export const Subtitles: React.FC<{ lines: Line[]; time: number; highlights?: string[]; bottom?: number; size?: number; only?: (l: Line) => string }> = ({
  lines, time, highlights = [], bottom = 70, size = 34, only,
}) => {
  const line = lines.find((l) => time >= l.t - 0.05 && time <= l.end + 0.25);
  if (!line) return null;
  const text = only ? only(line) : line.text;
  const fade = Math.min(1, (time - (line.t - 0.05)) / 0.15, (line.end + 0.25 - time) / 0.15);
  const color = line.speaker === "Homeowner" ? brand.accent : "#7fc39d";
  return (
    <div style={{ position: "absolute", left: 0, right: 0, bottom, display: "flex", justifyContent: "center", opacity: fade }}>
      <div style={{ maxWidth: 1300, textAlign: "center", fontFamily: font, fontSize: size, fontWeight: 560, lineHeight: 1.3, letterSpacing: "-0.01em", color: "#fff",
        padding: "12px 26px 14px", borderRadius: 16, background: "rgb(10 14 12 / 62%)", backdropFilter: "blur(8px)" }}>
        <div style={{ fontSize: size * 0.52, fontWeight: 650, letterSpacing: "0.08em", textTransform: "uppercase", color, marginBottom: 2 }}>{line.speaker}</div>
        <Highlighted text={text} highlights={highlights} />
      </div>
    </div>
  );
};

const Highlighted: React.FC<{ text: string; highlights: string[] }> = ({ text, highlights }) => {
  const h = highlights.find((x) => text.toLowerCase().includes(x.toLowerCase()));
  if (!h) return <>{text}</>;
  const i = text.toLowerCase().indexOf(h.toLowerCase());
  return (
    <>
      {text.slice(0, i)}
      <span style={{ background: brand.accent, color: "#fff", borderRadius: 8, padding: "0 8px", boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone" }}>{text.slice(i, i + h.length)}</span>
      {text.slice(i + h.length)}
    </>
  );
};
