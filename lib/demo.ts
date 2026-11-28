// Scripted demo data: one fictional heat pump project built from our demo recording
// (site visit in the technical room + an AI-generated basement). Not a real property.
import type { Status, Segment } from "./checklist";
import type { Placement } from "../components/ScanViewer";

export type RoomId = "scan" | "utility";
export type ClipId = "visit" | "utility";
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
} as const;

/** Checklist segments that belong to this heat pump project; the PV parts stay out of scope. */
export const inScope = (s: Segment) =>
  s.block === "Heat pump" || (s.block.startsWith("Step 1") && s.name === "Heat pump") || (s.block === "PV" && s.name === "Meter cabinet");

// --- media

export type Line = { t: number; end: number; speaker: Speaker; text: string; detects?: string };
export type Clip = {
  id: ClipId;
  title: string;
  room: RoomId;
  src: string;
  poster: string;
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
      { t: 10.0, text: "Wide hallway along a glass wall, level access" },
      { t: 14.5, text: "Empty, spacious room; ladder, cable trays and lights on the ceiling" },
      { t: 19.5, text: "Homeowner points at the back-right corner" },
    ],
  },
  {
    id: "utility",
    title: "Basement walk-in",
    room: "utility",
    src: "/media/utility-walkin.mp4",
    poster: "/media/utility-walkin.webp",
    duration: 6,
    device: "Glasses · 720p",
    lines: [],
    scenes: [
      { t: 0.3, text: "Basement utility room: oil boiler, shelving, washing machine" },
      { t: 2.8, text: "Meter cabinet with open door, service connection box below" },
      { t: 5.2, text: "Close-up: screw fuses on a wooden board" },
    ],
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
  measurements: { label: string; value: string; source: string }[];
  markers: Marker[];
};

const U = "/rooms/utility/";
const T = "/rooms/tech/";

/** The technical room is the imported 3D world (public/worlds/active.json). */
export function scanRoom(world: { title: string; still: string }): Room {
  return {
    id: "scan", name: "Technical room", floor: "Ground floor", purpose: "Heat pump planned in the back-right corner",
    cover: world.still, clip: "visit", hasScan: true, scanTitle: world.title,
    photos: [
      { src: T + "corner.webp", caption: "“The heat pump in this corner”" },
      { src: T + "room.webp", caption: "Empty, spacious room" },
      { src: T + "hallway.webp", caption: "Access along the glass wall" },
      { src: world.still, caption: "3D capture frame" },
    ],
    measurements: [
      { label: "Room", value: "≈ 5 × 11 m", source: "From the 3D floor plan" },
      { label: "Ceiling", value: "≈ 3 m", source: "Estimated from video" },
    ],
    markers: [{ id: "c1", x: 91, y: 58, label: "Heat pump corner", field: K.indoor }],
  };
}

export const rooms: Room[] = [
  {
    id: "utility",
    name: "Basement",
    floor: "Basement",
    purpose: "Current oil heating · meter cabinet",
    cover: U + "overview.webp",
    clip: "utility",
    hasScan: false,
    photos: [
      { src: U + "overview.webp", caption: "From the doorway" },
      { src: U + "meter-cabinet.webp", caption: "Meter cabinet, open" },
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

export const suggestions: Record<string, Suggestion> = {
  // Technical room (video)
  [K.indoor]: {
    status: "filled", photo: T + "corner.webp", confidence: 0.91, room: "scan",
    note: "Back-right corner of the technical room. Shown as a 3D result in the scan.",
    evidence: [q("visit", 16.0, "Homeowner", v[5].text), q("visit", 22.0, "Consultant", v[6].text), seen("visit", 19.5, "Homeowner points at the back-right corner"), p(T + "corner.webp", "scan", "Frame at 0:20", "c1")],
  },
  [K.passage]: {
    status: "filled", answer: "Level access by lift and a wide hallway; narrowest point ≈ 1.0 m (estimated from video)", confidence: 0.62, room: "scan",
    evidence: [seen("visit", 10.0, "Wide hallway along a glass wall, level access"), p(T + "hallway.webp", "scan", "Access along the glass wall")],
  },
  [K.wallInside]: {
    status: "needs_human", photo: T + "corner.webp", confidence: 0.5, room: "scan",
    note: "Pipes would leave through the corner walls. Not confirmed that one of them is an outer wall.",
    evidence: [p(T + "corner.webp", "scan", "Corner walls", "c1")],
  },
  [K.noticeable]: {
    status: "filled", answer: "Very spacious, empty room; cable trays and lights on the ceiling, ceiling ≈ 3 m.", confidence: 0.7, room: "scan",
    evidence: [q("visit", 12.5, "Homeowner", v[4].text), seen("visit", 14.5, "Empty, spacious room; ladder, cable trays and lights on the ceiling"), p(T + "room.webp", "scan", "Empty, spacious room")],
  },
  // Basement (photos + walk-in)
  [K.heating]: {
    status: "filled", photo: U + "left-wall.webp", confidence: 0.9, room: "utility",
    evidence: [p(U + "left-wall.webp", "utility", "Oil boiler", "m3"), seen("utility", 0.3, "Basement utility room: oil boiler, shelving, washing machine")],
  },
  [K.nameplate]: { status: "missing", note: "The boiler's nameplate is never in frame.", room: "utility" },
  [K.hotWater]: {
    status: "needs_human", room: "utility", confidence: 0.4,
    note: "No storage tank or instantaneous heater seen; the oil boiler probably heats water too. Ask the homeowner.",
    evidence: [p(U + "left-wall.webp", "utility", "Oil boiler", "m3")],
  },
  [K.hotWaterInfo]: {
    status: "filled", answer: "Oil boiler in the basement; no separate hot-water tank visible. New 200 l tank planned next to the indoor unit.", confidence: 0.58, room: "utility",
    evidence: [p(U + "left-wall.webp", "utility", "Oil boiler", "m3")],
  },
  [K.solarThermal]: { status: "missing", note: "Not discussed and the roof was not recorded." },
  [K.solarThermalPhoto]: { status: "missing", note: "Depends on the solar thermal answer." },
  [K.outdoor]: { status: "missing", note: "The garden was not recorded." },
  [K.wallOutside]: { status: "missing", note: "The garden was not recorded." },
  [K.distance]: { status: "missing", note: "The outdoor unit location was not recorded." },
  [K.cabinetPhoto]: {
    status: "filled", photo: U + "meter-cabinet.webp", confidence: 0.93, room: "utility",
    evidence: [p(U + "meter-cabinet.webp", "utility", "Frame at 0:05", "m1"), seen("utility", 5.2, "Close-up: screw fuses on a wooden board")],
  },
  [K.cabinet]: {
    status: "needs_human", answer: "Yes", option: "b174a574-ffc1-40ec-9b8d-82e9fa590dd1", confidence: 0.72, room: "utility",
    note: "Screw fuses on a wooden board, typical before 1980. The heat pump needs its own circuit and a §14a control box, which this cabinet can't take. Replacement ≈ €3,500. Nobody mentioned it during the visit.",
    evidence: [p(U + "meter-cabinet.webp", "utility", "Screw fuses, wooden board", "m1"), seen("utility", 5.2, "Close-up: screw fuses on a wooden board")],
  },
  [K.cabinetNo]: { status: "missing", note: "No number plate legible on the cabinet.", room: "utility", evidence: [p(U + "meter-cabinet.webp", "utility", "Cabinet front")] },
  // Grid operator registration, heat pump
  [K.dobHp]: { status: "missing", note: "Never said during the visit." },
  [K.meterNoHp]: { status: "needs_human", answer: "Partly legible on the meter", confidence: 0.3, room: "utility", evidence: [p(U + "meter-cabinet.webp", "utility", "Meter")] },
  [K.meterLocationHp]: { status: "filled", answer: "Basement, next to the oil boiler", confidence: 0.92, room: "utility", evidence: [p(U + "overview.webp", "utility", "From the doorway", "m1")] },
  [K.meter18Hp]: { status: "filled", photo: U + "meter-cabinet.webp", confidence: 0.7, room: "utility", evidence: [p(U + "meter-cabinet.webp", "utility", "Meter reading")] },
  [K.attorneyHp]: { status: "missing", note: "Document, not part of the recording." },
  [K.qualityHp]: {
    status: "filled", answer: "4 of 4 checks passed", options: [
      "8e265141-9379-4d7f-9483-1a8643034c63", "8ed0718b-6f99-4a57-8aec-2f66ed9cc929",
      "8e5ad284-dca6-4635-8efe-b923d2448222", "8f369a04-5f66-48b9-8057-c1a2df69dd73",
    ], confidence: 0.77, note: "Automatic quality check on the selected stills.",
  },
};

// --- flags: what the planner must look at first

export type Severity = "critical" | "warning" | "info";
export type Flag = { id: string; severity: Severity; title: string; detail: string; fields: string[]; room?: RoomId; cost?: string; ask?: string };

export const flags: Flag[] = [
  {
    id: "cabinet", severity: "critical", room: "utility", cost: "≈ €3,500",
    title: "Meter cabinet likely needs replacement",
    detail: "Screw fuses on a wooden board. Nobody mentioned it, but the heat pump needs its own circuit.",
    fields: [K.cabinet],
  },
  {
    id: "garden", severity: "warning",
    title: "Outdoor unit location not recorded",
    detail: "Location, outside wall penetration and distance to neighbours are missing.",
    fields: [K.outdoor, K.wallOutside, K.distance],
    ask: "A photo of the spot outside where the outdoor unit could stand, and the distance to the next building",
  },
  {
    id: "wall", severity: "warning", room: "scan",
    title: "Pipe route from the corner unclear",
    detail: "Confirm which corner wall is an outer wall for the refrigerant lines.",
    fields: [K.wallInside],
  },
  {
    id: "hotwater", severity: "warning", room: "utility",
    title: "Hot water and solar thermal unclear",
    detail: "No tank or instantaneous heater seen; solar thermal never discussed.",
    fields: [K.hotWater, K.solarThermal, K.solarThermalPhoto],
    ask: "Do you have a solar thermal system on the roof, and how is your hot water heated today?",
  },
  {
    id: "nameplate", severity: "info", room: "utility",
    title: "Oil boiler nameplate missing",
    detail: "Needed to size the heat pump.",
    fields: [K.nameplate],
    ask: "A photo of the nameplate on your oil boiler",
  },
  {
    id: "dob", severity: "info",
    title: "Date of birth needed for grid registration",
    detail: "Required by the grid operator for the heat pump.",
    fields: [K.dobHp],
    ask: "Your date of birth for the grid operator registration",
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
    thumb: T + "result.webp", rooms: 2, demo: true,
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
  { name: "Air-to-water heat pump 9 kW", detail: "Outdoor unit; location still to be confirmed", price: 9800, qty: 1, on: true, flag: "garden" },
  { name: "Indoor unit with 200 l hot-water tank", detail: "Back-right corner of the technical room", price: 4200, qty: 1, on: true },
  { name: "Hydraulics, refrigerant lines and wall penetration", detail: "", price: 2600, qty: 1, on: true, flag: "wall" },
  { name: "Meter cabinet replacement", detail: "Allowance from the checklist flag", price: 3500, qty: 1, on: true, flag: "cabinet" },
  { name: "Removal of the oil boiler and tank", detail: "", price: 1400, qty: 1, on: true },
  { name: "Installation & commissioning", detail: "", price: 3800, qty: 1, on: true },
];

export const currency = (v: number) =>
  new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(v);

export const clock = (s: number) =>
  [Math.floor(s / 60), Math.floor(s % 60)].map((n) => String(n).padStart(2, "0")).join(":");
export const stamp = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
