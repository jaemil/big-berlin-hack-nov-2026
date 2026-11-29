// The order of the video. Each scene is its own component, so a scene can be re-timed or swapped
// without touching the others. The animated opening (intro, site visit, upload) hands over to the
// founder's own walkthrough of the app; once the share dialog is open, the video jumps back
// into the animation: the link lands on the customer's phone, they send what was missing, and back
// in Plenum the open items are closed.
import React from "react";
import { FPS, MAX_SECONDS, visit, walkthrough } from "./config";
import { plan } from "./captures";
import { Intro } from "./scenes/Intro";
import { SiteVisit } from "./scenes/SiteVisit";
import { Upload } from "./scenes/Upload";
import { Walkthrough } from "./scenes/Walkthrough";
import { Customer, PHONE_INTRO } from "./scenes/Share";
import { LoopClosed } from "./scenes/AppScenes";
import { Outro } from "./scenes/Outro";

export type Scene = { id: string; frames: number; Component: React.FC };

export const timeline: Scene[] = [
  { id: "intro", frames: Math.round(3.5 * FPS), Component: Intro },
  { id: "site-visit", frames: Math.round((visit.to - visit.from) * FPS), Component: SiteVisit },
  { id: "upload", frames: 7 * FPS, Component: Upload },
  { id: "walkthrough", frames: Math.round((walkthrough.to - walkthrough.from) * FPS), Component: Walkthrough },
  { id: "customer", frames: PHONE_INTRO + plan("customer").frames, Component: Customer },
  { id: "loop-closed", frames: plan("loop-closed").frames, Component: LoopClosed },
  { id: "outro", frames: Math.round(3.5 * FPS), Component: Outro },
];

export const totalFrames = timeline.reduce((n, s) => n + s.frames, 0);
if (totalFrames >= MAX_SECONDS * FPS) {
  throw new Error(`The video is ${(totalFrames / FPS).toFixed(1)} s, it must stay under ${MAX_SECONDS} s. Shorten a scene in src/config.ts.`);
}

/** First frame of a scene in the full video. */
export const startOf = (id: string) => {
  let f = 0;
  for (const s of timeline) { if (s.id === id) return f; f += s.frames; }
  throw new Error(`No scene "${id}"`);
};

/** Frame ranges with speech, where music (if any) ducks. */
export const speech: [number, number][] = [
  [startOf("site-visit"), startOf("upload")],
  [startOf("walkthrough"), startOf("customer")],
];
