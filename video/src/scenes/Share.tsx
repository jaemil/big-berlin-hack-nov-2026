import React from "react";
import { AbsoluteFill, Easing, Freeze, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { History, Link2 } from "lucide-react";
import { brand, copy, flashback, visit } from "../config";
import { at, captures, plan } from "../captures";
import { AppScene, Backdrop, BrowserFrame, Camera, CaptureClip, Caption, Logo, Sfx, font, mono, WIN, winH } from "../components/ui";
import { Subtitles } from "../components/Subtitles";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const FLASHBACK_FRAMES = Math.round((flashback.to - flashback.from) * 30);
const SHARE_SHOTS = [{ at: at("share", "dialog") + 4, x: 1300, y: 250, s: 1.55, dur: 22 }];

/** "I will send you a link…": the promise from the visit, then the planner keeps it. */
export const Share: React.FC = () => (
  <>
    <Sequence durationInFrames={FLASHBACK_FRAMES}><Flashback /></Sequence>
    <Sequence from={FLASHBACK_FRAMES}>
      <AppScene n={6} chapter={copy.share.chapter} capture="share" url={`${brand.host}/projects/lindenstrasse-24`} enter shots={SHARE_SHOTS}>
        <Caption from={6} to={plan("share").frames + 10} text={copy.share.caption} />
        <Sfx at={at("share", "dialog") - 3} name="click" />
        <Sfx at={at("share", "copied") - 3} name="click" />
      </AppScene>
    </Sequence>
  </>
);

const Flashback: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const k = interpolate(frame, [0, 16], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const out = interpolate(frame, [durationInFrames - 10, durationInFrames], [1, 0], clamp);
  const t = flashback.from + frame / fps;
  const W = 1280, H = 720;
  return (
    <AbsoluteFill style={{ opacity: out }}>
      <Backdrop />
      <div style={{ position: "absolute", left: (1920 - W) / 2, top: 92, display: "flex", alignItems: "center", gap: 12, fontFamily: font, fontSize: 24, fontWeight: 600, color: brand.ink2, opacity: k }}>
        <History size={26} color={brand.accent} /> {flashback.label}
      </div>
      <div style={{ position: "absolute", left: (1920 - W) / 2, top: 150, width: W, height: H, borderRadius: 24, overflow: "hidden",
        boxShadow: "0 30px 80px rgb(20 35 28 / 25%)", opacity: k, transform: `scale(${0.94 + 0.06 * k})` }}>
        <OffthreadVideo src={staticFile(visit.src)} trimBefore={Math.round(flashback.from * fps)} style={{ width: "100%", height: "100%", objectFit: "cover", filter: "saturate(0.75) contrast(1.05)" }} />
        <Subtitles lines={visit.lines} time={t} highlights={visit.highlights} bottom={36} size={32}
          only={(l) => (l.text.includes("send you a link") ? l.text.slice(l.text.indexOf("I will")) : l.text)} />
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- the customer's phone

export const PHONE_INTRO = 62;
// Screen = status bar + the captured 390×844 page scaled to the screen width.
const STATUS = 46;
const SCREEN_W = 396, SCREEN_H = STATUS + Math.round(SCREEN_W * 844 / 390);
const PHONE = { bezel: 14, w: SCREEN_W + 28, h: SCREEN_H + 28, x: 1150, y: Math.round((1080 - (SCREEN_H + 28)) / 2) };

export const Customer: React.FC = () => {
  const frame = useCurrentFrame();
  const out = interpolate(frame, [0, 22], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const phoneIn = interpolate(frame, [4, 30], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const textIn = interpolate(frame, [18, 36], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const shareEnd = plan("share").parts.at(-1)!;

  // Link pill: leaves the share dialog, lands in the chat bubble.
  const fly = interpolate(frame, [2, 30], [0, 1], { ...clamp, easing: Easing.bezier(0.65, 0, 0.35, 1) });
  const pill = { x: 980 + (PHONE.x + 40 - 980) * fly, y: 300 + (PHONE.y + 300 - 300) * fly - Math.sin(fly * Math.PI) * 120 };
  const pillO = interpolate(frame, [0, 4, 28, 34], [0, 1, 1, 0], clamp);

  return (
    <AbsoluteFill style={{ fontFamily: font }}>
      <Backdrop />
      {/* the planner's window leaves to the left, frozen on the copied link */}
      <AbsoluteFill style={{ opacity: 1 - out, transform: `translateX(${-out * 500}px) scale(${1 - out * 0.25})`, transformOrigin: "30% 50%" }}>
        <BrowserFrame url={`${brand.host}/projects/lindenstrasse-24`}>
          <Camera shots={SHARE_SHOTS.map((s) => ({ ...s, at: 0, dur: 1 }))} viewport={captures.share.viewport}>
            <Freeze frame={0}>
              <OffthreadVideo src={staticFile("captures/share.mp4")} muted trimBefore={Math.round((shareEnd.to - 0.05) * 30)} style={{ width: "100%", height: "100%" }} />
            </Freeze>
          </Camera>
        </BrowserFrame>
      </AbsoluteFill>

      {/* left: the story */}
      <div style={{ position: "absolute", left: 180, top: 330, width: 820, opacity: textIn, transform: `translateY(${(1 - textIn) * 16}px)` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <span style={{ fontFamily: mono, fontSize: 17, fontWeight: 600, color: brand.accent }}>07</span>
          <span style={{ width: 22, height: 2, background: brand.accent, opacity: 0.5 }} />
          <span style={{ fontSize: 19, fontWeight: 600, letterSpacing: "0.06em", textTransform: "uppercase", color: brand.muted }}>Customer view</span>
        </div>
        <div style={{ fontSize: 78, fontWeight: 660, letterSpacing: "-0.04em", lineHeight: 1.05, color: brand.ink, marginTop: 18 }}>{copy.customer.chapter}</div>
        <div style={{ fontSize: 34, lineHeight: 1.35, color: brand.ink2, marginTop: 24, maxWidth: 760 }}>{copy.customer.caption}</div>
      </div>

      {/* the phone */}
      <div style={{ position: "absolute", left: PHONE.x, top: PHONE.y, width: PHONE.w, height: PHONE.h, borderRadius: 68, background: "#0d110f", padding: PHONE.bezel,
        boxShadow: "0 40px 90px rgb(20 35 28 / 30%), 0 0 0 2px #2a302d inset", opacity: phoneIn, transform: `translateX(${(1 - phoneIn) * 200}px) rotate(${(1 - phoneIn) * 4}deg)` }}>
        <div style={{ position: "relative", width: SCREEN_W, height: SCREEN_H, borderRadius: 54, overflow: "hidden", background: "#fff" }}>
          <div style={{ position: "absolute", left: 0, right: 0, top: STATUS, bottom: 0 }}>
            <Chat />
            <Sequence from={PHONE_INTRO - 6}>
              <CrossIn><CaptureClip name="customer" /></CrossIn>
            </Sequence>
          </div>
          <StatusBar />
        </div>
      </div>

      {/* the link in flight */}
      <div style={{ position: "absolute", left: pill.x, top: pill.y, opacity: pillO, display: "flex", alignItems: "center", gap: 10, padding: "12px 18px", borderRadius: 999,
        background: brand.brand, color: "#fff", fontSize: 19, fontWeight: 600, boxShadow: "0 14px 30px rgb(28 74 55 / 35%)", transform: `scale(${1 - fly * 0.2})` }}>
        <Link2 size={20} /> {copy.share.link}
      </div>

      <Sfx at={2} name="whoosh" volume={0.5} />
      <Sfx at={32} name="ping" volume={0.6} />
      <Sfx at={PHONE_INTRO - 12} name="click" />
    </AbsoluteFill>
  );
};

const StatusBar: React.FC = () => (
  <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: STATUS, background: "#fff", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "4px 34px 0", fontFamily: font, fontSize: 16, fontWeight: 650, color: "#000" }}>
    <span>18:42</span>
    <div style={{ position: "absolute", top: 10, left: "50%", width: 110, height: 32, marginLeft: -55, borderRadius: 99, background: "#000" }} />
    <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
      <svg width="18" height="12" viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1" fill="#000" /><rect x="5" y="5" width="3" height="7" rx="1" fill="#000" /><rect x="10" y="2.5" width="3" height="9.5" rx="1" fill="#000" /><rect x="15" y="0" width="3" height="12" rx="1" fill="#000" /></svg>
      <svg width="26" height="13" viewBox="0 0 26 13"><rect x="0.5" y="0.5" width="22" height="12" rx="3.5" fill="none" stroke="#000" opacity="0.4" /><rect x="2.5" y="2.5" width="16" height="8" rx="2" fill="#000" /><rect x="24" y="4.5" width="1.5" height="4" rx="0.75" fill="#000" opacity="0.4" /></svg>
    </span>
  </div>
);

const CrossIn: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const frame = useCurrentFrame();
  return <AbsoluteFill style={{ opacity: interpolate(frame, [0, 8], [0, 1], clamp) }}>{children}</AbsoluteFill>;
};

/** A messenger thread on the customer's phone with the link from the consultant. */
const Chat: React.FC = () => {
  const frame = useCurrentFrame();
  const bubble = interpolate(frame, [30, 42], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.5)) });
  const tap = interpolate(frame, [PHONE_INTRO - 12, PHONE_INTRO - 2], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ background: "#f2f2f0", fontFamily: font }}>
      <div style={{ paddingTop: 14, paddingBottom: 14, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, background: "#fafaf8", borderBottom: "1px solid #e6e6e2" }}>
        <span style={{ width: 52, height: 52, borderRadius: 99, background: brand.brand, color: "#fff", display: "grid", placeItems: "center", fontSize: 22, fontWeight: 650 }}>H</span>
        <span style={{ fontSize: 17, fontWeight: 600, color: brand.ink }}>M. Hopf · Heat pump consultant</span>
      </div>
      <div style={{ padding: "18px 16px", display: "grid", gap: 10 }}>
        <div style={{ justifySelf: "end", maxWidth: 300, padding: "10px 14px", borderRadius: "18px 18px 4px 18px", background: brand.accent, color: "#fff", fontSize: 17 }}>
          Thanks for coming by today!
        </div>
        <div style={{ justifySelf: "start", width: 330, borderRadius: "18px 18px 18px 4px", background: "#fff", boxShadow: "0 1px 2px rgb(0 0 0 / 8%)", overflow: "hidden",
          opacity: bubble, transform: `scale(${0.85 + 0.15 * bubble})`, transformOrigin: "left bottom" }}>
          <div style={{ padding: "10px 14px", fontSize: 17, color: brand.ink }}>{copy.share.message}</div>
          <div style={{ position: "relative", margin: "0 8px 8px", borderRadius: 12, overflow: "hidden", border: "1px solid #eceae4" }}>
            <Img src={staticFile("media/site-visit.webp")} style={{ width: "100%", height: 140, objectFit: "cover", display: "block" }} />
            <div style={{ padding: "10px 12px", display: "flex", gap: 10, alignItems: "center", background: "#fafaf8" }}>
              <Logo size={22} />
              <div>
                <div style={{ fontSize: 15, fontWeight: 650, color: brand.ink }}>Your heat pump plan</div>
                <div style={{ fontSize: 12.5, color: brand.muted }}>{copy.share.link}</div>
              </div>
            </div>
            {tap > 0 && tap < 1 && (
              <div style={{ position: "absolute", left: "50%", top: "45%", width: 80, height: 80, margin: -40, borderRadius: 99, border: `3px solid ${brand.accent}`,
                background: "rgb(229 103 43 / 18%)", transform: `scale(${0.3 + tap})`, opacity: 1 - tap }} />
            )}
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
