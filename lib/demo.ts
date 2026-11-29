// Scripted demo data: one fictional heat pump project (Lindenstraße 24). Not a real property.
// Four recordings make up the visit:
// - "visit": our real phone recording in the technical room (homeowner picks the heat pump corner).
// - "basement", "garden": the consultant's glasses recordings. The footage is AI-generated
//   (Gemini), the dialogue is scripted and voiced with Gradium TTS
//   (data/demo/<clip>-dialogue.json → tools/dub_video.py). Line times come from
//   data/demo/<clip>.transcript.json.
// - "talk": the 17-minute conversation at the kitchen table afterwards, recorded as audio only
//   (data/demo/kitchen-dialogue.json → tools/tts_dialogue.py, which also writes lib/kitchen-talk.ts
//   and the Reonic-format transcript data/demo/kitchen-talk.reonic.json).
// `npm run demo:export` writes this fixture to data/demo/lindenstrasse-24.json, which the
// backend seed (`uv run python -m app.cli seed`) reads, so frontend and ClickHouse agree.
import type { Status, Segment } from "./checklist";
import type { Placement } from "../components/ScanViewer";
import { duration as kitchenDuration, lines as kitchenLines } from "./kitchen-talk.ts";

export type RoomId = "scan" | "stairs" | "utility" | "garden";
export type ClipId = "visit" | "basement" | "garden" | "talk";
export type Speaker = "Consultant" | "Homeowner";

export type Evidence =
  | { kind: "quote"; clip: ClipId; t: number; speaker: Speaker; text: string }
  | { kind: "photo"; src: string; room: RoomId; caption: string; marker?: string }
  | { kind: "seen"; clip: ClipId; t: number; text: string };

export type Suggestion = {
  status: Status;
  answer?: string;
  option?: string;
  options?: string[];
  photo?: string;
  confidence?: number;
  note?: string;
  evidence?: Evidence[];
  room?: RoomId;
};

// Field keys (`itemId:partId`) used by the story.
export const K = {
  size: "6c27d96c-a094-4a04-a792-66b929c22029:",
  smart: "b5e75f13-f2fc-4213-8877-e749616d3f8e:",
  when: "9e6950c6-70b7-4121-acb7-f4a348826585:",
  competing: "b9ff8b42-c19f-4c29-977e-0a5eaaf41984:",
  wishes: "3a610b58-00e9-4a9f-8250-dfde30075803:",
  listed: "e38f2040-5ad2-462f-8bc6-6a44b1dc9762:",
  ownership: "f2e029d6-2700-460b-b79b-1c1789c52e39:",
  scaffold: "bd6aa2b7-d067-4bd8-8f8b-f002d9411e13:",
  scaffoldPhoto: "b3d365c5-3e1b-44f1-a790-d3f8cb089a81:806a352f-7026-44bc-9101-d8dc8f9bd449",
  building: "c492d8da-7a50-4054-b0ee-6a3420847abf:",
  roofCover: "1aa2942f-cf3c-4dbc-bd41-354d75390a11:842e9534-7f80-452a-b4af-4f8159b44e9a",
  roofKeep: "1aa2942f-cf3c-4dbc-bd41-354d75390a11:c917b002-098d-4a22-bc66-b1846b33a641",
  pitch: "faf31360-166e-49e0-b2e1-0448c2138fc5:",
  tile: "d9a11fbf-48f0-41ce-a06a-4ff3ad12a64b:",
  tilePhoto: "8386b490-4831-4fd2-b8b1-2b2029872d15:a21f5534-2048-4635-9a47-4786677b58da",
  cabinetPhoto: "9b1143a1-f60c-4c6a-8344-c20a9f6817ee:fc1b7bf0-dd6a-4ac6-9c5e-d78966699ce5",
  cabinet: "9e18fc3f-02f8-4064-bc94-9179ee9393de:",
  cabinetNo: "adf45a2f-3f33-4c4f-a737-c1ea25e40034:",
  hotWater: "b4da743f-5a00-4b3f-b8d5-2a2760ad8a3a:",
  solarThermal: "1de0a7b5-efbc-484b-8b99-b7894753754a:",
  solarThermalPhoto: "4a8e978c-35ba-49ef-b311-dc0b423a03d7:755742a1-44b7-4967-87e8-8d4a28a44bd9",
  hotWaterInfo: "aeea755f-d220-41f8-9175-f22d35fbc349:",
  heating: "1c1070c9-1532-4fcd-bc3c-a12f0ea383b0:a154952f-5a94-4b6b-b528-904b8e5683f7",
  nameplate: "1c1070c9-1532-4fcd-bc3c-a12f0ea383b0:02baa8c8-cfca-40e3-a872-f7e2c1b1221e",
  passage: "4de79312-09c1-4786-af04-56ff91d32a12:",
  indoor: "7715652d-e2de-475b-9653-781ce74620f3:30ec4aa4-f3d4-4958-adc6-c342358069c9",
  wallInside: "409f7ad8-414c-4014-9461-a28450eae8d7:7f133743-6191-4ac3-8edb-3cdb1310937b",
  noticeable: "f2efc498-c270-4a19-8943-9f390c5c98c6:",
  outdoor: "aaa8f15f-fa0b-41ec-bb58-486e92a2e8d9:1d850399-40ad-4972-ac1e-cdada9ff973c",
  wallOutside: "5dd345d5-89fc-4db5-a60c-31599a7fdf5c:401c890e-5d90-461d-98ee-d9b7073abbb9",
  distance: "a2aa5384-bca5-49f5-8528-3055955fa440:",
  dob: "04111cdb-40ae-4417-a193-33ded8e28e7d:",
  existingPv: "0c08e347-ba0f-481b-875a-622e45450818:",
  existingPvDetails: "f730f804-c238-4e42-aa2e-a58745297225:",
  meterNo: "02312763-1094-45f4-89a8-7df62a843f2e:",
  meterLocation: "28e68255-1c6f-4cec-93a1-f13444060f26:",
  merged: "4e92c68d-178d-421d-bfe0-e730784e6feb:",
  propertyType: "95a7efc3-2acd-4307-a42a-d973f618f6bc:",
  merging: "bbb6898c-dffd-44d9-8e06-a42e5643d9de:",
  meterChange: "c72e7218-9c14-4299-84a9-f85a80aee8dc:",
  meter18: "2541a74d-d6fb-4c29-b866-1a159bdac688:99f5a523-c637-4204-a0f9-2b7cf5a1cb3f",
  meter28: "05b94107-b12a-45c5-9682-a538d7f8a6e4:c7fb337b-54fe-4fa1-80a9-39bf2db2740b",
  box: "2dd18f63-5bfd-474b-81d0-f7a8f4ebc287:d9ccf6b2-9ec7-43bb-b41a-c7a26471bcd0",
  attorney: "c53e0089-f574-4d16-87e6-12e4046ac946:e5d8e8bc-9bca-4106-be3b-8424e5bce0f4",
  quality: "148134d0-069e-402e-8098-3799af32c279:",
  dobHp: "6e3005da-1499-4a57-91de-79d6f15719b5:",
  meterNoHp: "8d990f28-3dc4-43fc-9476-e34b06c5bb4f:",
  meterLocationHp: "56a5c6e3-8b48-4181-9015-1ba7b54b6282:",
  meter18Hp: "8725cdfd-dd2a-4a6f-8de6-a927291132ab:c2cc9f8f-e808-45d9-aae5-762d7e284408",
  attorneyHp: "ddae4772-80e2-452f-b0a7-d32d8fc084e9:90b82921-6619-43ba-a147-0b9f91d87485",
  qualityHp: "025b3032-678d-4113-828c-ac733e37f1cf:",
  outdoorInfo: "ba7ef50f-a44a-41ce-8ed4-09bac0bfbce0:",
  module14a: "493519fa-c6eb-463f-bc3b-1585317f8716:",
  controlBox: "562091a5-de37-4c4a-93a9-500f85b53a52:",
  applyMeter: "3f99f655-a4fe-4fc8-87d0-411c9d5083c7:",
} as const;

/** Checklist segments that belong to this heat pump project; the PV parts stay out of scope. */
export const inScope = (s: Segment) =>
  s.block === "Heat pump" || (s.block.startsWith("Step 1") && s.name === "Heat pump") || (s.block === "PV" && s.name === "Meter cabinet");

// --- media

export type Line = { t: number; end: number; speaker: Speaker; text: string; detects?: string };
export type Clip = {
  id: ClipId;
  title: string;
  /** Where it was recorded; none for the conversation at the kitchen table. */
  room?: RoomId;
  src: string;
  /** Still for video clips; audio-only recordings have none. */
  poster?: string;
  audio?: boolean;
  duration: number;
  device: string;
  lines: Line[];
  scenes: { t: number; text: string }[];
};

export const clips: Clip[] = [
  {
    id: "visit",
    title: "Site visit",
    room: "scan",
    src: "/media/site-visit.mp4",
    poster: "/media/site-visit.webp",
    duration: 30.9,
    device: "Phone · 1024p",
    lines: [
      { t: 4.0, end: 5.5, speaker: "Homeowner", text: "Ah, Mr. Hopf, nice to meet you." },
      { t: 5.5, end: 6.0, speaker: "Consultant", text: "Hello." },
      { t: 6.1, end: 7.5, speaker: "Homeowner", text: "Please, this way." },
      { t: 9.0, end: 12.0, speaker: "Homeowner", text: "So, this is the object I wanted to show you." },
      { t: 12.5, end: 15.0, speaker: "Homeowner", text: "As you can see, it's a very spacious room." },
      { t: 16.0, end: 22.0, speaker: "Homeowner", text: "In my mind, I thought the heat pump in this corner. Is that possible?", detects: "Heat pump indoor unit · back-right corner" },
      { t: 22.0, end: 28.5, speaker: "Consultant", text: "Yeah, it is possible. I will send you a link with the simulation where the heat pump is then seen there." },
      { t: 28.5, end: 30.5, speaker: "Homeowner", text: "Okay, thank you very much." },
    ],
    scenes: [
      { t: 4.5, text: "Consultant arrives by lift; handshake" },
      { t: 7.4, text: "Wide hallway along a glass wall, level access" },
      { t: 14.5, text: "Empty, spacious room; ladder, cable trays and lights on the ceiling" },
      { t: 19.4, text: "Homeowner points at the back-right corner" },
    ],
  },
  {
    id: "basement",
    title: "Basement",
    room: "utility",
    src: "/media/basement.mp4",
    poster: "/media/basement.webp",
    duration: 24.3,
    device: "Glasses · 960p",
    lines: [
      { t: 0.4, end: 3.9, speaker: "Homeowner", text: "And this is the basement. The meter cabinet is right here." },
      { t: 4.2, end: 5.4, speaker: "Consultant", text: "Great, let me have a look." },
      { t: 6.3, end: 10.1, speaker: "Homeowner", text: "Oh, that one's fine. An electrician redid it two years ago." },
      { t: 10.4, end: 11.7, speaker: "Consultant", text: "Okay, good to know." },
      { t: 13.3, end: 16.3, speaker: "Consultant", text: "And that's the oil boiler. Does it heat your water too?" },
      { t: 16.5, end: 20.4, speaker: "Homeowner", text: "Yes, there's a tank built in. And there's no solar on the roof." },
      { t: 20.6, end: 21.6, speaker: "Consultant", text: "Where's the nameplate?" },
      { t: 21.9, end: 23.9, speaker: "Homeowner", text: "Round the back. I'll send you a photo." },
    ],
    scenes: [
      { t: 0.6, text: "Basement: open meter cabinet, service connection box below" },
      { t: 7.5, text: "Close-up: Ferraris meter and three screw fuses on a wooden board" },
      { t: 14.0, text: "Oil boiler with flue pipe next to the washing machine; no separate hot-water tank" },
      { t: 19.0, text: "Boiler front: control panel, no nameplate in view" },
    ],
  },
  {
    id: "garden",
    title: "Garden",
    room: "garden",
    src: "/media/garden.mp4",
    poster: "/media/garden.webp",
    duration: 15.0,
    device: "Glasses · 960p",
    lines: [
      { t: 1.2, end: 4.2, speaker: "Homeowner", text: "For the outdoor unit, I thought here, along this wall." },
      { t: 4.5, end: 9.6, speaker: "Consultant", text: "That's right behind the corner we picked inside. How far is the neighbour's garage?" },
      { t: 9.8, end: 11.0, speaker: "Homeowner", text: "About seven metres." },
      { t: 11.2, end: 13.3, speaker: "Consultant", text: "Perfect. You'll get the link tonight." },
    ],
    scenes: [
      { t: 2.0, text: "Back garden: free gravel strip along the outer wall, next to the terrace" },
      { t: 8.0, text: "Neighbour's brick garage across the lawn" },
    ],
  },
  {
    id: "talk",
    title: "Kitchen table",
    src: "/media/kitchen-talk.m4a",
    audio: true,
    duration: kitchenDuration,
    device: "Phone · audio only",
    lines: kitchenLines,
    scenes: [],
  },
];
export const clipById = Object.fromEntries(clips.map((c) => [c.id, c])) as Record<ClipId, Clip>;

// --- rooms

export type Marker = { id: string; x: number; y: number; label: string; field: string };
export type Photo = { src: string; caption: string };
export type Room = {
  id: RoomId;
  name: string;
  floor: string;
  purpose: string;
  cover: string;
  photos: Photo[];
  clip?: ClipId;
  hasScan: boolean;
  scanTitle?: string;
  /** A second 3D scan: name of public/worlds/<world>.json. Without it the room uses the active world. */
  world?: string;
  measurements: { label: string; value: string; source: string }[];
  markers: Marker[];
};

const U = "/rooms/utility/";
const T = "/rooms/tech/";
const S = "/rooms/stairs/";
const G = "/rooms/garden/";
const TECH_STILL = "/worlds/1e154f070bbceea714ce3c05/still.webp";
const STAIRS = S + "flight.webp";

/** The technical room is the imported 3D world (public/worlds/active.json). */
export function scanRoom(world: { title: string; still: string }): Room {
  const still = world.still || TECH_STILL;
  return {
    id: "scan", name: "Technical room", floor: "Ground floor", purpose: "Heat pump planned in the back-right corner",
    cover: still, clip: "visit", hasScan: true, scanTitle: world.title,
    photos: [
      { src: still, caption: "Empty room: ceiling cable trays & power rail" },
      { src: T + "result.webp", caption: "Planned indoor unit & hot-water cylinder" },
      { src: T + "corner.webp", caption: "“The heat pump in this corner”" },
    ],
    measurements: [
      { label: "Room", value: "≈ 5 × 11 m", source: "From the 3D floor plan" },
      { label: "Ceiling", value: "≈ 3 m", source: "Estimated from video" },
    ],
    markers: [{ id: "c1", x: 84, y: 74, label: "Heat pump corner", field: K.indoor }],
  };
}

export const rooms: Room[] = [
  {
    id: "stairs",
    name: "Stairwell",
    floor: "Basement → ground floor",
    purpose: "Way down to the basement: old boiler out, new cable and heating pipes up",
    cover: STAIRS,
    hasScan: true,
    world: "stairwell",
    scanTitle: "Stairwell with multiple landings and doors",
    photos: [
      { src: S + "flight.webp", caption: "Wide stair flight to the basement (≈ 1.8 m)" },
      { src: S + "landing.webp", caption: "Intermediate landing & corner pipe riser" },
      { src: S + "overhead-pipes.webp", caption: "Overhead insulated pipe run" },
      { src: S + "basement-doors.webp", caption: "Wide double doors at the basement landing" },
    ],
    measurements: [{ label: "Stair flight", value: "≈ 1.8 m wide", source: "From the 3D floor plan" }],
    markers: [{ id: "s1", x: 50, y: 66, label: "Stair flight ≈ 1.8 m", field: K.noticeable }],
  },
  {
    id: "utility",
    name: "Basement",
    floor: "Basement",
    purpose: "Oil boiler with built-in tank · old meter cabinet",
    cover: U + "overview.webp",
    clip: "basement",
    hasScan: false,
    photos: [
      { src: U + "overview.webp", caption: "From the doorway" },
      { src: U + "meter-cabinet.webp", caption: "Meter cabinet, open" },
      { src: U + "meter.webp", caption: "Meter and screw fuses" },
      { src: U + "connection-box.webp", caption: "Service connection box" },
      { src: U + "left-wall.webp", caption: "Oil boiler, left wall" },
      { src: U + "right-wall.webp", caption: "Right wall" },
      { src: U + "doorway.webp", caption: "Towards the door" },
    ],
    measurements: [],
    markers: [
      { id: "m1", x: 58, y: 41, label: "Meter cabinet", field: K.cabinet },
      { id: "m2", x: 55, y: 55, label: "Service connection box", field: K.box },
      { id: "m3", x: 18, y: 72, label: "Oil boiler", field: K.heating },
    ],
  },
  {
    id: "garden",
    name: "Garden",
    floor: "Outside",
    purpose: "Outdoor unit next to the terrace",
    cover: G + "location.webp",
    clip: "garden",
    hasScan: false,
    photos: [
      { src: G + "location.webp", caption: "Gravel strip along the outer wall" },
      { src: G + "wall-outside.webp", caption: "Outer wall, pipe exit marked" },
    ],
    measurements: [{ label: "Neighbour's garage", value: "≈ 7 m", source: "Said by the homeowner in the garden clip at 0:09" }],
    markers: [
      { id: "g1", x: 15, y: 64, label: "Outdoor unit", field: K.outdoor },
      { id: "g2", x: 76, y: 41, label: "Neighbour's garage ≈ 7 m", field: K.distance },
    ],
  },
];
export const roomName = (id: RoomId) => (id === "scan" ? "Technical room" : rooms.find((r) => r.id === id)?.name ?? id);

/** Where the planned heat pump stands in the technical room scan (world 1e154f07…). */
export function resultPlacement(world: { splat: string }): Placement | undefined {
  if (!world.splat.includes("1e154f070bbceea714ce3c05")) return;
  return {
    position: [0.86, -1.5, -10.33],
    rotation: -6.3,
    view: { position: [0.1, 0.1, -5.4], yaw: -7, pitch: -12 },
    label: "Heat pump indoor unit + hot-water cylinder",
    detail: "Placed from the conversation at 0:16",
    models: [
      { url: "/models/hot-water-cylinder.glb", scale: 0.001, position: [0.45, 0, 0.05], rotation: [0, 90, 0] },
      { url: "/models/heat-pump-indoor-unit.glb", scale: 1, position: [-0.4, 1.3, -0.27], rotation: [0, 0, 0] },
    ],
  };
}

// --- AI suggestions for the checklist

const q = (clip: ClipId, t: number, speaker: Speaker, text: string): Evidence => ({ kind: "quote", clip, t, speaker, text });
const p = (src: string, room: RoomId, caption: string, marker?: string): Evidence => ({ kind: "photo", src, room, caption, marker });
const seen = (clip: ClipId, t: number, text: string): Evidence => ({ kind: "seen", clip, t, text });
const v = clipById.visit.lines;
const bl = clipById.basement.lines;
const bs = clipById.basement.scenes;
const gl = clipById.garden.lines;
const gs = clipById.garden.scenes;
/** Quote from the kitchen table conversation, found by a unique piece of its text. */
function talk(snippet: string): Evidence {
  const hits = kitchenLines.filter((l) => l.text.includes(snippet));
  if (hits.length !== 1) throw new Error(`kitchen talk: ${hits.length} lines match "${snippet}"`);
  return q("talk", hits[0].t, hits[0].speaker, hits[0].text);
}

export const suggestions: Record<string, Suggestion> = {
  // Technical room (phone recording + 3D scan)
  [K.indoor]: {
    status: "filled", photo: T + "result.webp", confidence: 0.91, room: "scan",
    note: "Back-right corner of the technical room. Shown as a 3D result in the scan.",
    evidence: [q("visit", 16.0, "Homeowner", v[5].text), q("visit", 22.0, "Consultant", v[6].text), seen("visit", 19.4, "Homeowner points at the back-right corner"), p(T + "corner.webp", "scan", "Homeowner points at the corner (0:21)", "c1")],
  },
  [K.passage]: {
    status: "filled", answer: "Narrowest point is the door to the technical room: 85 cm wide, 2.0 m high (measured). Hallway wider, no steps.", confidence: 0.92, room: "scan",
    note: "The consultant's measurement at the table replaces the estimate from the video (≈ 1.0 m). The indoor unit is 60 cm wide; the cylinder comes separately.",
    evidence: [talk("I measured the door"), talk("The hallway is wider than the door"), seen("visit", 7.4, "Wide hallway along a glass wall, level access")],
  },
  [K.wallInside]: {
    status: "filled", photo: TECH_STILL, confidence: 0.78, room: "scan",
    note: "The corner backs onto the garden wall where the outdoor unit goes, so the refrigerant lines leave straight through it.",
    evidence: [q("garden", gl[1].t, "Consultant", gl[1].text), p(TECH_STILL, "scan", "Empty room: corner wall & power rail", "c1"), p(G + "wall-outside.webp", "garden", "Same wall from the garden")],
  },
  [K.noticeable]: {
    status: "filled", answer: "Very spacious, empty room (former workshop); cable trays and lights on the ceiling, ceiling ≈ 3 m. The stairwell to the basement is wide enough to carry the old boiler out and to run the new cable and heating pipes up. Three 1,000 l plastic oil tanks in the room next to the boiler are removed with it. A wood stove in the living room stays.", confidence: 0.74, room: "scan",
    note: "The homeowner first said two oil tanks, then corrected himself to three.",
    evidence: [q("visit", 12.5, "Homeowner", v[4].text), talk("It's three tanks"), talk("Up the stairwell"), talk("wood stove"), seen("visit", 14.5, "Empty, spacious room; ladder, cable trays and lights on the ceiling"), p(TECH_STILL, "scan", "Empty room: ceiling cable trays & power rail"), p(STAIRS, "stairs", "Stairwell to the basement, flight ≈ 1.8 m wide", "s1")],
  },
  // Basement (glasses recording + stills)
  [K.heating]: {
    status: "filled", photo: U + "left-wall.webp", confidence: 0.9, room: "utility",
    evidence: [q("basement", bl[4].t, "Consultant", bl[4].text), seen("basement", bs[2].t, bs[2].text), p(U + "left-wall.webp", "utility", "Oil boiler", "m3")],
  },
  [K.nameplate]: {
    status: "missing", room: "utility",
    note: "On the back of the boiler, never in frame. The homeowner offered to send a photo. Needed to check the estimated 9 kW.",
    evidence: [q("basement", bl[6].t, "Consultant", bl[6].text), q("basement", bl[7].t, "Homeowner", bl[7].text), talk("I need a torch"), seen("basement", bs[3].t, bs[3].text)],
  },
  [K.hotWater]: {
    status: "filled", answer: "Hot water storage tank", options: ["9bf40ee2-5231-49c2-af35-8b44eccbd5eb"], confidence: 0.84, room: "utility",
    note: "The tank is built into the oil boiler; no separate tank or instantaneous heater in the basement.",
    evidence: [q("basement", bl[4].t, "Consultant", bl[4].text), q("basement", bl[5].t, "Homeowner", bl[5].text), talk("Everything comes from the boiler"), seen("basement", bs[2].t, bs[2].text)],
  },
  [K.hotWaterInfo]: {
    status: "filled", answer: "All hot water comes from the oil boiler's built-in tank; no instantaneous heaters. Four people, two of them teenagers, high hot-water use. Planned: 200 l cylinder next to the indoor unit, ≈ 55 °C with a weekly legionella cycle.", confidence: 0.88, room: "utility",
    evidence: [q("basement", bl[5].t, "Homeowner", bl[5].text), talk("Everything comes from the boiler"), talk("Four. Mara, me"), talk("Then we plan a two hundred litre cylinder"), p(U + "left-wall.webp", "utility", "Oil boiler", "m3")],
  },
  [K.solarThermal]: {
    status: "filled", answer: "No", option: "7c454444-86a4-4995-8aac-2abdaa94133a", confidence: 0.93,
    evidence: [q("basement", bl[5].t, "Homeowner", bl[5].text), talk("We thought about it once")],
  },
  [K.solarThermalPhoto]: { status: "not_applicable", note: "There is no solar thermal system." },
  [K.cabinetPhoto]: {
    status: "filled", photo: U + "meter-cabinet.webp", confidence: 0.93, room: "utility",
    evidence: [p(U + "meter-cabinet.webp", "utility", "Meter cabinet, open", "m1"), seen("basement", bs[1].t, bs[1].text)],
  },
  [K.cabinet]: {
    status: "conflict", answer: "Yes", option: "b174a574-ffc1-40ec-9b8d-82e9fa590dd1", confidence: 0.86, room: "utility",
    note: "The homeowner says an electrician redid the cabinet two years ago, but the photos show screw fuses and a Ferraris meter on a wooden board, typical before 1980. At the table he is less sure: the electrician did the kitchen sockets, \"and the cabinet too, I think\". The heat pump needs its own circuit and a §14a control box, which this cabinet can't take. Replacement ≈ €3,500. The consultant didn't notice it.",
    evidence: [q("basement", bl[2].t, "Homeowner", bl[2].text), talk("All new sockets in here"), p(U + "meter.webp", "utility", "Screw fuses on a wooden board"), seen("basement", bs[1].t, bs[1].text), p(U + "meter-cabinet.webp", "utility", "Meter cabinet, open", "m1")],
  },
  [K.cabinetNo]: {
    status: "needs_human", answer: "…4871 (only the last digits are legible)", confidence: 0.35, room: "utility",
    note: "The full number is on the electricity bill, which Mara keeps.",
    evidence: [p(U + "meter.webp", "utility", "Meter label"), talk("The bills are in Mara's folders")],
  },
  // Garden (glasses recording + stills)
  [K.outdoor]: {
    status: "filled", photo: G + "location.webp", confidence: 0.86, room: "garden",
    note: "Gravel strip along the outer wall, next to the terrace, directly behind the indoor corner.",
    evidence: [q("garden", gl[0].t, "Homeowner", gl[0].text), seen("garden", gs[0].t, gs[0].text), p(G + "location.webp", "garden", "Gravel strip along the outer wall", "g1")],
  },
  [K.wallOutside]: {
    status: "filled", photo: G + "wall-outside.webp", confidence: 0.74, room: "garden",
    evidence: [q("garden", gl[1].t, "Consultant", gl[1].text), p(G + "wall-outside.webp", "garden", "Outer wall, pipe exit marked")],
  },
  [K.distance]: {
    status: "filled", answer: "5-10 m", option: "47566c1b-17c6-4817-9bdc-70113588cc01", confidence: 0.9, room: "garden",
    note: "Neighbour's garage ≈ 7 m away: the homeowner's guess in the garden, paced out by the consultant afterwards. The brother-in-law's heat pump under a bedroom window is a different house and doesn't count.",
    evidence: [q("garden", gl[2].t, "Homeowner", gl[2].text), talk("I paced it out"), seen("garden", gs[1].t, gs[1].text), p(G + "location.webp", "garden", "Neighbour's garage", "g2")],
  },
  [K.outdoorInfo]: {
    status: "filled", answer: "Garage wall faces the unit without windows; quiet mode at night. Condensate drains into the gravel, no separate drain. Unit on a small base against snow, with a small fence (the dog digs in the gravel). Partly visible from the terrace; a wooden screen is possible later.", confidence: 0.82, room: "garden",
    evidence: [talk("the garage has no windows on that side"), talk("The condensate can drain"), talk("put a small fence around the base"), talk("wooden screen")],
  },
  // Grid operator registration, heat pump
  [K.dobHp]: {
    status: "missing",
    note: "The electricity contract is in Mara Weber's name and she wasn't at the visit. Jonas started to say it, then didn't want to guess.",
    evidence: [talk("Whose name is the electricity contract in"), talk("Mara's. She does all of that."), talk("I don't want to get that wrong")],
  },
  [K.module14a]: {
    status: "filled", answer: "Module 1", option: "9e12a18f-4a87-439c-832d-68523f0de05f", confidence: 0.9,
    note: "Flat grid fee discount, no second meter. The homeowner chose it after the consultant explained both modules.",
    evidence: [talk("There are two options. Module one"), talk("Then the first one. Keep it simple.")],
  },
  [K.controlBox]: {
    status: "filled", answer: "EEBUS (digital)", option: "73415cdb-b550-4a6c-b08d-eb00c9551c05", confidence: 0.8,
    evidence: [talk("over EEBUS")],
  },
  [K.applyMeter]: {
    status: "filled", answer: "No", option: "5770760e-0531-43c7-93b8-356842e7e52e", confidence: 0.85,
    note: "Module 1 needs no separate heat pump meter.",
    evidence: [talk("we don't need to apply for an extra meter")],
  },
  [K.meterNoHp]: { status: "needs_human", answer: "…4871 (only the last digits are legible)", confidence: 0.35, room: "utility", note: "The full number is on the electricity bill, which Mara keeps.", evidence: [p(U + "meter.webp", "utility", "Meter label"), talk("The bills are in Mara's folders")] },
  [K.meterLocationHp]: { status: "filled", answer: "Basement, meter cabinet next to the oil boiler", confidence: 0.92, room: "utility", evidence: [q("basement", bl[0].t, "Homeowner", bl[0].text), p(U + "overview.webp", "utility", "From the doorway", "m1")] },
  [K.meter18Hp]: { status: "filled", photo: U + "meter.webp", confidence: 0.72, room: "utility", note: "Reading 04871 kWh.", evidence: [p(U + "meter.webp", "utility", "Meter reading")] },
  [K.attorneyHp]: { status: "missing", note: "Signed together with the contract, as agreed at the table.", evidence: [talk("power of attorney")] },
  [K.qualityHp]: {
    status: "filled", answer: "4 of 4 checks passed", options: [
      "8e265141-9379-4d7f-9483-1a8643034c63", "8ed0718b-6f99-4a57-8aec-2f66ed9cc929",
      "8e5ad284-dca6-4635-8efe-b923d2448222", "8f369a04-5f66-48b9-8057-c1a2df69dd73",
    ], confidence: 0.77, note: "Automatic quality check on the selected stills.",
  },
};

// --- flags: what the planner must look at first. Kept to the three that matter:
// one risk nobody noticed (and that contradicts the homeowner), two small gaps the
// customer can close through the share link, so no second visit is needed.

export type Severity = "critical" | "warning" | "info";
export type Flag = { id: string; severity: Severity; kind: "conflict" | "missing" | "overlooked"; title: string; detail: string; fields: string[]; room?: RoomId; cost?: string; ask?: string };

export const flags: Flag[] = [
  {
    id: "cabinet", severity: "critical", kind: "conflict", room: "utility", cost: "≈ €3,500",
    title: "Meter cabinet needs replacement, homeowner thinks it's new",
    detail: "“An electrician redid it two years ago”, but the photos show screw fuses on a wooden board. At the table: “the kitchen … and the cabinet too, I think”. The heat pump needs its own circuit and a §14a control box.",
    fields: [K.cabinet],
  },
  {
    id: "nameplate", severity: "info", kind: "missing", room: "utility",
    title: "Oil boiler nameplate missing",
    detail: "Needed to size the heat pump. The homeowner offered to send a photo.",
    fields: [K.nameplate],
    ask: "A photo of the nameplate on the back of your oil boiler",
  },
  {
    id: "dob", severity: "info", kind: "missing",
    title: "Date of birth needed for grid registration",
    detail: "Required by the grid operator. The electricity contract is in Mara's name and she wasn't at the visit.",
    fields: [K.dobHp],
    ask: "Date of birth of the electricity contract holder (Mara) for the grid operator registration",
  },
];

// --- projects

export type Stage = "scheduled" | "processing" | "review" | "ready";
export type Product = "PV" | "Battery" | "Heat pump";
export type Project = {
  id: string;
  customer: string;
  address: string;
  city: string;
  products: Product[];
  stage: Stage;
  visit: string;
  consultant: string;
  thumb: string;
  rooms: number;
  done?: number;
  total?: number;
  flags?: number;
  progress?: number;
  demo?: boolean;
};

export const DEMO_PROJECT = "lindenstrasse-24";

export const projects: Project[] = [
  {
    id: DEMO_PROJECT, customer: "Mara & Jonas Weber", address: "Lindenstraße 24", city: "10115 Berlin",
    products: ["Heat pump"], stage: "review", visit: "28 Nov 2026", consultant: "M. Hopf",
    thumb: T + "result.webp", rooms: 4, demo: true,
  },
  {
    id: "kastanienallee-112", customer: "Petra Lindqvist", address: "Kastanienallee 112", city: "10435 Berlin",
    products: ["Heat pump"], stage: "processing", visit: "28 Nov 2026", consultant: "Lea Brandt",
    thumb: "/projects/haus-a.webp", rooms: 3, progress: 64,
  },
  {
    id: "birkenweg-3", customer: "Okafor household", address: "Birkenweg 3", city: "15732 Eichwalde",
    products: ["PV", "Battery"], stage: "review", visit: "27 Nov 2026", consultant: "Tim Vogel",
    thumb: "/projects/haus-c.webp", rooms: 3, done: 22, total: 26, flags: 2,
  },
  {
    id: "am-muehlenweg-7", customer: "Familie Schröder", address: "Am Mühlenweg 7", city: "14469 Potsdam",
    products: ["PV", "Heat pump"], stage: "ready", visit: "25 Nov 2026", consultant: "Lea Brandt",
    thumb: "/projects/haus-b.webp", rooms: 4, done: 26, total: 26, flags: 0,
  },
  {
    id: "dorfstrasse-5", customer: "Familie Yilmaz", address: "Dorfstraße 5", city: "14552 Michendorf",
    products: ["PV"], stage: "ready", visit: "24 Nov 2026", consultant: "Tim Vogel",
    thumb: "/projects/haus-e.webp", rooms: 2, done: 26, total: 26, flags: 0,
  },
  {
    id: "gartenstrasse-19", customer: "Henrik Hofmann", address: "Gartenstraße 19", city: "16548 Glienicke",
    products: ["PV", "Battery", "Heat pump"], stage: "scheduled", visit: "2 Dec 2026", consultant: "M. Hopf",
    thumb: "/projects/haus-d.webp", rooms: 0,
  },
];

export const stageLabel: Record<Stage, string> = {
  scheduled: "Visit scheduled",
  processing: "Agent processing",
  review: "Needs review",
  ready: "Ready for planning",
};

// --- proposal

export type ProposalLine = { name: string; detail: string; price: number; qty: number; on: boolean; flag?: string };
export const initialLines: ProposalLine[] = [
  { name: "Air-to-water heat pump 9 kW", detail: "Outdoor unit on the gravel strip in the garden, ≈ 7 m to the neighbour's garage", price: 9800, qty: 1, on: true },
  { name: "Indoor unit with 200 l hot-water tank", detail: "Back-right corner of the technical room", price: 4200, qty: 1, on: true },
  { name: "Hydraulics, refrigerant lines and wall penetration", detail: "Refrigerant lines straight through the corner wall; heating flow and return via the stairwell to the existing circuit in the basement", price: 2600, qty: 1, on: true },
  { name: "Meter cabinet replacement", detail: "Allowance from the checklist flag; incl. own heat pump circuit and §14a control box", price: 3500, qty: 1, on: true, flag: "cabinet" },
  { name: "Removal of the oil boiler and tanks", detail: "Boiler with built-in hot-water tank, plus three 1,000 l oil tanks next to it", price: 1400, qty: 1, on: true },
  { name: "Installation & commissioning", detail: "", price: 3800, qty: 1, on: true },
];

export const currency = (v: number) =>
  new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v);

export const clock = (s: number) =>
  [Math.floor(s / 60), Math.floor(s % 60)].map((n) => String(n).padStart(2, "0")).join(":");
export const stamp = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
