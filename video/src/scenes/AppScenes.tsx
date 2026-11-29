// The planner's side of Plenum, one scene per captured clip. Zoom targets are in the app's
// viewport pixels (1600×900); timing comes from the capture marks, see src/captures.ts.
import React from "react";
import { Html5Audio, Sequence, interpolate, staticFile, useCurrentFrame } from "remotion";
import { brand, copy } from "../config";
import { at, plan } from "../captures";
import { AppScene, Caption, Sfx } from "../components/ui";

const URL_PROJECT = `${brand.host}/projects/lindenstrasse-24`;

export const Room3D: React.FC = () => {
  const c = "room-3d";
  const end = plan(c).frames;
  return (
    <AppScene n={1} chapter={copy.room3d.chapter} capture={c} url={URL_PROJECT} enter
      shots={[
        { at: at(c, "result") + 18, x: 720, y: 520, s: 1.15, dur: 40 },
        { at: at(c, "quote") - 8, x: 1150, y: 520, s: 1.45, dur: 26 },
      ]}>
      <Caption from={6} to={at(c, "toggle")} text={copy.room3d.look} />
      <Caption from={at(c, "toggle")} to={at(c, "quote") - 6} text={copy.room3d.result} />
      <Caption from={at(c, "quote") - 4} to={end + 10} text={copy.room3d.quote} />
      <Sfx at={at(c, "toggle") + 2} name="click" />
    </AppScene>
  );
};

export const RoomsTour: React.FC = () => {
  const c = "rooms-tour";
  const end = plan(c).frames;
  return (
    <AppScene n={2} chapter={copy.rooms.chapter} capture={c} url={URL_PROJECT}
      shots={[
        { at: at(c, "basement") + 6, x: 740, y: 470, s: 1.3 },
        { at: at(c, "garden-click") - 6, s: 1, dur: 18 },
        { at: at(c, "garden") + 6, x: 740, y: 500, s: 1.25 },
      ]}>
      <Caption from={0} to={at(c, "basement-click")} text={copy.rooms.stairs} />
      <Caption from={at(c, "basement-click")} to={at(c, "garden-click")} text={copy.rooms.basement} />
      <Caption from={at(c, "garden-click")} to={end + 10} text={copy.rooms.garden} />
      {["stairs-click", "basement-click", "garden-click"].map((m) => <Sfx key={m} at={at(c, m) - 3} name="click" />)}
    </AppScene>
  );
};

/** Basement glasses clip; we hear the homeowner's claim that the cabinet was redone. */
export const Recording: React.FC = () => {
  const c = "recording";
  const end = plan(c).frames;
  const play = at(c, "play");
  const audioFrom = 6.3, audioTo = 11.9; // seconds in the basement clip
  return (
    <AppScene n={3} chapter={copy.recording.chapter} capture={c} url={`${URL_PROJECT}?view=recording`}
      shots={[{ at: play + 6, x: 1000, y: 470, s: 1.18, dur: 40 }]}>
      <Caption from={6} to={end + 10} text={copy.recording.caption} />
      <Sfx at={play - 3} name="click" />
      <Sequence from={play} durationInFrames={Math.round((audioTo - audioFrom) * 30)} layout="none">
        <FadingAudio src="media/basement.mp4" trimBefore={Math.round(audioFrom * 30)} frames={Math.round((audioTo - audioFrom) * 30)} />
      </Sequence>
    </AppScene>
  );
};

const FadingAudio: React.FC<{ src: string; trimBefore: number; frames: number; volume?: number }> = ({ src, trimBefore, frames, volume = 1 }) => {
  const frame = useCurrentFrame();
  const v = interpolate(frame, [0, 4, frames - 12, frames], [0, volume, volume, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return <Html5Audio src={staticFile(src)} trimBefore={trimBefore} volume={v} />;
};
export { FadingAudio };

export const Checklist: React.FC = () => {
  const c = "checklist";
  const end = plan(c).frames;
  return (
    <AppScene n={4} chapter={copy.checklist.chapter} capture={c} url={`${URL_PROJECT}?view=checklist`}
      shots={[
        { at: 0, x: 420, y: 230, s: 1.0 },
        { at: at(c, "attention") - 4, x: 1060, y: 290, s: 1.45, dur: 22 },
        { at: at(c, "sheet"), x: 1300, y: 400, s: 1.6, dur: 22 },
      ]}>
      <Caption from={6} to={at(c, "flag")} text={copy.checklist.filled} />
      <Caption from={at(c, "flag")} to={end + 10} text={copy.checklist.conflict} tone="alert" />
      <Sfx at={at(c, "sheet") - 3} name="click" />
    </AppScene>
  );
};

export const Proposal: React.FC = () => {
  const c = "proposal";
  const end = plan(c).frames;
  return (
    <AppScene n={5} chapter={copy.proposal.chapter} capture={c} url={`${URL_PROJECT}?view=proposal`}
      shots={[
        { at: 4, x: 700, y: 580, s: 1.3, dur: 30 },
        { at: at(c, "total") - 6, x: 1300, y: 270, s: 1.8, dur: 26 },
      ]}>
      <Caption from={4} to={end + 10} text={copy.proposal.caption} />
    </AppScene>
  );
};

/** Planner back at the office: the customer's answers already filled the checklist. */
export const LoopClosed: React.FC = () => {
  const c = "loop-closed";
  const end = plan(c).frames;
  return (
    <AppScene n={8} chapter={copy.loop.chapter} capture={c} url={`${URL_PROJECT}?view=checklist`}
      shots={[
        { at: 0, x: 420, y: 230, s: 1.9, dur: 1 },
        { at: 40, x: 1000, y: 120, s: 1.5, dur: 30 },
        { at: at(c, "nameplate") - 10, x: 700, y: 560, s: 1.45, dur: 26 },
      ]}>
      <Caption from={4} to={end + 10} text={copy.loop.caption} />
      <Sfx at={6} name="done" volume={0.5} />
    </AppScene>
  );
};
