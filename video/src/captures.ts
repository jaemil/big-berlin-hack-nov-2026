// Timing of the captured app clips. The JSON next to every MP4 is written by `npm run capture`,
// so re-capturing a clip after a UI change updates its duration and marks here automatically.
import room3d from "../public/captures/room-3d.json";
import roomsTour from "../public/captures/rooms-tour.json";
import recording from "../public/captures/recording.json";
import checklist from "../public/captures/checklist.json";
import proposal from "../public/captures/proposal.json";
import share from "../public/captures/share.json";
import customer from "../public/captures/customer.json";
import loopClosed from "../public/captures/loop-closed.json";
import { FPS, segments, type CaptureName, type Segment } from "./config";

type Meta = { duration: number; width: number; height: number; viewport: { width: number; height: number }; marks: Record<string, number> };

export const captures: Record<CaptureName, Meta> = {
  "room-3d": room3d, "rooms-tour": roomsTour, recording, checklist, proposal, share, customer, "loop-closed": loopClosed,
};

/** Seconds into the raw clip for a number or a mark name. */
export function clipTime(name: CaptureName, t: number | string): number {
  if (typeof t === "number") return t;
  const m = captures[name].marks[t];
  if (m === undefined) throw new Error(`Capture "${name}" has no mark "${t}". Marks: ${Object.keys(captures[name].marks).join(", ")}`);
  return m;
}

export type Part = { from: number; to: number; rate: number; start: number; frames: number };

/** The parts of a clip that are played back to back, with their start frame in the scene. */
export function plan(name: CaptureName): { parts: Part[]; frames: number } {
  let start = 0;
  const parts = (segments[name] as Segment[]).map((s) => {
    const from = clipTime(name, s.from), to = Math.min(clipTime(name, s.to), captures[name].duration);
    const rate = s.rate ?? 1;
    const frames = Math.round(((to - from) / rate) * FPS);
    const part = { from, to, rate, start, frames };
    start += frames;
    return part;
  });
  return { parts, frames: start };
}

/** Frame within the scene at which the clip reaches a mark (or a time in seconds). */
export function at(name: CaptureName, t: number | string): number {
  const time = clipTime(name, t);
  const { parts, frames } = plan(name);
  for (const p of parts) if (time >= p.from && time <= p.to) return p.start + Math.round(((time - p.from) / p.rate) * FPS);
  return time < parts[0].from ? 0 : frames;
}
