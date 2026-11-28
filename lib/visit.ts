import template from "../data/reonic/checklist.example.en.json";
import type { ChecklistItem } from "../data/reonic/checklist.types";

export const address = "Lindenstraße 24, Berlin";
export type Status =
  "filled" | "missing" | "conflict" | "needs_human" | "not_applicable";
export type Finding = {
  key: string;
  title: string;
  value: string;
  status: Status;
  media?: string;
  time?: string;
  quote?: string;
  speaker?: string;
  itemId?: ChecklistItem["id"];
  partId?: string;
  confidence?: string;
};
export const findings: Finding[] = [
  {
    key: "cabinet",
    title: "Meter cabinet",
    value: "Replacement to confirm",
    status: "needs_human",
    media: "cabinet",
    time: "00:18",
    speaker: "Consultant",
    quote:
      "This is the original meter cabinet. We should allow for a replacement.",
    itemId: "9e18fc3f-02f8-4064-bc94-9179ee9393de",
    confidence: "Medium",
  },
  {
    key: "tank",
    title: "Hot-water system",
    value: "Conflicting sources",
    status: "conflict",
    media: "tank",
    time: "00:32",
    speaker: "Homeowner",
    quote: "I thought the hot water came from an instantaneous heater.",
    itemId: "b4da743f-5a00-4b3f-b8d5-2a2760ad8a3a",
    confidence: "Low",
  },
  {
    key: "box",
    title: "Connection box",
    value: "Photo still needed",
    status: "missing",
    itemId: "2dd18f63-5bfd-474b-81d0-f7a8f4ebc287",
    partId: "d9ccf6b2-9ec7-43bb-b41a-c7a26471bcd0",
  },
  {
    key: "height",
    title: "Ceiling height",
    value: "2.02 m measured",
    status: "filled",
    media: "height",
    time: "00:46",
    speaker: "Consultant",
    quote: "The ceiling measures two metres and two centimetres here.",
    confidence: "High",
  },
  {
    key: "location",
    title: "Indoor unit location",
    value: "Boiler room",
    status: "filled",
    media: "location",
    time: "01:04",
    speaker: "Consultant",
    quote: "We have space for the indoor unit here beside the pipework.",
    itemId: "7715652d-e2de-475b-9653-781ce74620f3",
    partId: "30ec4aa4-f3d4-4958-adc6-c342358069c9",
    confidence: "High",
  },
];
export const labels: Record<Status, string> = {
  filled: "Verified",
  missing: "Missing",
  conflict: "Conflict",
  needs_human: "Review",
  not_applicable: "Not applicable",
};
export const media = findings.filter((f) => f.media);
export function optionsFor(id?: string) {
  const item = template.blocks
    .flatMap((b) => b.segments.flatMap((s) => s.items))
    .find((i) => i.id === id);
  return (item?.parts ?? []).filter(
    (p): p is { id: string; text: string } => "text" in p,
  );
}
export const initialLines = [
  { name: "Indoor heat pump unit", price: 4800, qty: 1, on: true },
  { name: "Low-profile tank allowance", price: 715, qty: 1, on: true },
  { name: "Cabinet replacement allowance", price: 3500, qty: 1, on: true },
  { name: "Installation services", price: 1200, qty: 1, on: true },
];
export const currency = (v: number) =>
  new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" }).format(
    v,
  );
export const clock = (s: number) =>
  [Math.floor(s / 60), s % 60].map((n) => String(n).padStart(2, "0")).join(":");
