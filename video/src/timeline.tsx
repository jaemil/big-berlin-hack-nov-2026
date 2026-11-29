// The order of the video. Each scene is its own component, so a scene can be re-captured,
// re-timed or swapped without touching the others. Durations of the app scenes follow the
// captured clips; the outro takes whatever is left so the video is always exactly 2:00.
import React from "react";
import { FPS, TOTAL_SECONDS, visit } from "./config";
import { at, plan } from "./captures";
import { Intro } from "./scenes/Intro";
import { SiteVisit } from "./scenes/SiteVisit";
import { Upload } from "./scenes/Upload";
import { Checklist, LoopClosed, Proposal, Recording, Room3D, RoomsTour } from "./scenes/AppScenes";
import { Customer, FLASHBACK_FRAMES, PHONE_INTRO, Share } from "./scenes/Share";
import { Outro } from "./scenes/Outro";

export type Scene = { id: string; frames: number; Component: React.FC };

const scenes: Scene[] = [
  { id: "intro", frames: Math.round(3.5 * FPS), Component: Intro },
  { id: "site-visit", frames: Math.round((visit.to - visit.from) * FPS), Component: SiteVisit },
  { id: "upload", frames: 7 * FPS, Component: Upload },
  { id: "room-3d", frames: plan("room-3d").frames, Component: Room3D },
  { id: "rooms-tour", frames: plan("rooms-tour").frames, Component: RoomsTour },
  { id: "recording", frames: plan("recording").frames, Component: Recording },
  { id: "checklist", frames: plan("checklist").frames, Component: Checklist },
  { id: "proposal", frames: plan("proposal").frames, Component: Proposal },
  { id: "share", frames: FLASHBACK_FRAMES + plan("share").frames, Component: Share },
  { id: "customer", frames: PHONE_INTRO + plan("customer").frames, Component: Customer },
  { id: "loop-closed", frames: plan("loop-closed").frames, Component: LoopClosed },
];

const used = scenes.reduce((n, s) => n + s.frames, 0);
const outro = TOTAL_SECONDS * FPS - used;
if (outro < 2.5 * FPS || outro > 8 * FPS) {
  console.warn(`Outro is ${(outro / FPS).toFixed(1)} s. Adjust the segments in src/config.ts so the scenes fit ${TOTAL_SECONDS} s.`);
}

export const timeline: Scene[] = [...scenes, { id: "outro", frames: Math.max(outro, FPS), Component: Outro }];
export const totalFrames = timeline.reduce((n, s) => n + s.frames, 0);

/** First frame of a scene in the full video. */
export const startOf = (id: string) => {
  let f = 0;
  for (const s of timeline) { if (s.id === id) return f; f += s.frames; }
  throw new Error(`No scene "${id}"`);
};

/** Frame ranges with speech, where the music ducks. */
export const speech: [number, number][] = [
  [startOf("site-visit"), startOf("upload")],
  [startOf("recording") + at("recording", "play"), startOf("recording") + at("recording", "play") + Math.round(5.6 * FPS)],
  [startOf("share"), startOf("share") + FLASHBACK_FRAMES],
];
