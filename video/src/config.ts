// Everything you might want to tweak lives here: copy, brand, the site visit timing and
// which part of each captured app clip is used. Scene components only read from this file.
import { clips } from "../../lib/demo";

export const FPS = 30;
export const WIDTH = 1920;
export const HEIGHT = 1080;
/** Hard limit for the submission: the video must stay under this. */
export const MAX_SECONDS = 120;

export const brand = {
  name: "Plenum",
  slogan: "Walk it once. Plan it right.",
  tagline: "The site visit copilot for solar, battery and heat pump installers",
  footer: "Built at Big Berlin Hack 2026",
  /** Domain shown in the browser bar and the share link (the capture uses the same, see capture/lib.mjs). */
  host: "plenum.energy",
  bg: "#f3f2ec",
  surface: "#ffffff",
  ink: "#15211b",
  ink2: "#3d4943",
  muted: "#78827c",
  line: "#e5e3da",
  brand: "#1c4a37",
  brandDeep: "#173d30",
  brandLight: "#628872",
  brandSoft: "#e3eee7",
  accent: "#e5672b",
  bad: "#d13f2f",
  ok: "#2d8a58",
  stage: "#101512",
};

// ---------------------------------------------------------------- site visit (real footage)

export const visit = {
  src: "media/site-visit-hd.mp4", // 1080p from the 4K original; the app keeps its smaller copy
  /** Seconds of the recording that are used. */
  from: 3.0,
  to: 30.0,
  /** The consultant double-taps his glasses here (seconds in the recording). */
  tapAt: 12.75,
  /** Where the glasses are in the frame at the tap (0–1 of width/height). */
  tapPos: [0.475, 0.17] as const,
  /** Handshake at the end: the recording stops, the upload starts. */
  handshakeAt: 29.7,
  glassesLabel: { from: 6.4, to: 11.6, text: "Consultant wears Ray-Ban Meta smart glasses" },
  lowerThird: { from: 3.2, to: 7.6, title: "Lindenstraße 24, Berlin", sub: "Heat pump site visit · Mara & Jonas Weber" },
  /** Subtitles come straight from the app's demo transcript (lib/demo.ts). */
  lines: clips.find((c) => c.id === "visit")!.lines,
  /** Words to highlight in the subtitles (the red thread of the story). */
  highlights: ["heat pump in this corner", "send you a link"],
};

/** "I will send you a link…" — replayed before the share scene. */
export const flashback = { from: 23.4, to: 28.4, label: "Remember? · 0:23 of the visit" };

// ---------------------------------------------------------------- walkthrough (Loom recording)

/**
 * The founder shows Plenum himself: a Loom screen recording with his webcam, played with its own
 * voice. public/media/walkthrough.mp4 is the Loom export with the black bars cropped off, Loom's
 * recorder controls painted over and the voice normalised to -16 LUFS (see README).
 */
export const walkthrough = {
  src: "media/walkthrough.mp4",
  width: 1722,
  height: 1080,
  /**
   * Seconds of the recording that are used: from the first word to a beat after "…and share it to
   * your customer." (58.3 s), with the share dialog open. After that he clicks "Copy" and talks off
   * script, so the cut stays before 60.4 s.
   */
  from: 0.4,
  to: 59.3,
};

// ---------------------------------------------------------------- captured app clips

/**
 * A part of a captured clip (public/captures/<name>.mp4). `from`/`to` are seconds or the name of
 * a mark the capture script wrote (public/captures/<name>.json); `rate` speeds a part up.
 */
export type Segment = { from: number | string; to: number | string; rate?: number };

export const segments = {
  "room-3d": [{ from: 0.3, to: "toggle", rate: 1.45 }, { from: "toggle", to: 15.6 }],
  "rooms-tour": [{ from: 0.6, to: "end", rate: 1.25 }],
  recording: [{ from: 0.6, to: 10.0 }],
  checklist: [{ from: 0.3, to: "flag", rate: 1.35 }, { from: "flag", to: 12.4 }],
  proposal: [{ from: 0.3, to: 5.6 }],
  share: [{ from: 0.3, to: 5.6 }],
  customer: [{ from: 0, to: "asks", rate: 1.4 }, { from: "asks", to: "end", rate: 1.2 }],
  "loop-closed": [{ from: 0.3, to: 5.6 }],
} satisfies Record<string, Segment[]>;

export type CaptureName = keyof typeof segments;

// ---------------------------------------------------------------- copy per scene

export const copy = {
  upload: {
    heading: "Visit recorded · 3 clips + audio",
    files: [
      { title: "Site visit", meta: "Technical room · 0:31", poster: "media/site-visit.webp", kind: "video" as const },
      { title: "Basement", meta: "Glasses · 0:24", poster: "media/basement.webp", kind: "video" as const },
      { title: "Garden", meta: "Glasses · 0:15", poster: "media/garden.webp", kind: "video" as const },
      { title: "Kitchen table", meta: "Phone audio · 17:03", kind: "audio" as const },
    ],
    steps: ["Transcribing the conversation", "Reading every frame", "Building the rooms in 3D", "Filling the checklist", "Flagging risks"],
    result: "11 of 14 tasks done · 3 flags",
  },
  room3d: {
    chapter: "Walk the rooms in 3D",
    look: "Every room of the visit becomes a 3D space you can walk through.",
    result: "Show result: the heat pump stands where the homeowner pointed.",
    quote: "Placed straight from the conversation at 0:16.",
  },
  rooms: {
    chapter: "Every room, annotated",
    stairs: "Stairwell · the way down to the basement",
    basement: "Basement · meter cabinet and oil boiler, pinned on the photo",
    garden: "Garden · outdoor unit spot, 7 m to the neighbour’s garage",
  },
  recording: {
    chapter: "Every word, timestamped",
    caption: "The glasses heard the homeowner say the cabinet was redone.",
  },
  checklist: {
    chapter: "The checklist fills itself",
    filled: "11 of 14 required tasks filled from video and conversation.",
    conflict: "But the photos show screw fuses on a wooden board: ≈ €3,500 nobody caught on site.",
  },
  proposal: {
    chapter: "Proposal, drafted",
    caption: "Priced from the checklist, meter cabinet included.",
  },
  share: {
    chapter: "Send the promised link",
    caption: "One link with the 3D result. No login.",
    message: "Here’s your heat pump plan, as promised:",
    link: "plenum.energy/share/lindenstrasse-24",
  },
  customer: {
    chapter: "The customer joins in",
    caption: "Their heat pump, in their room. They send what was missing.",
  },
  loop: {
    chapter: "Loop closed",
    caption: "Answers land in the checklist. No second visit.",
  },
};

/**
 * Background music, or null for none. Off: the walkthrough is spoken, and music under it distracts.
 * To bring it back: `{ src: "audio/music.m4a", volume: 0.5, ducked: 0.12 }` (`npm run music`).
 */
export const music: { src: string; volume: number; ducked: number } | null = null;
