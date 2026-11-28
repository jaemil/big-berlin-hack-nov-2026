import template from "../data/reonic/checklist.example.en.json";
import type { ChecklistItem } from "../data/reonic/checklist.types";

export type Status = "filled" | "missing" | "conflict" | "needs_human" | "not_applicable";

export const statusLabel: Record<Status, string> = {
  filled: "Done",
  missing: "Missing",
  conflict: "Conflict",
  needs_human: "Review",
  not_applicable: "N/A",
};

// Statuses that complete a Reonic task.
export const resolved = (s: Status) => s === "filled" || s === "not_applicable";

type AnyItem = ChecklistItem & { title?: string; description?: string; required?: boolean; parts?: any[] };

/** One answerable field: a Radio/Checkbox/Freetext item, one Image slot, or a Signature. */
export type Field = {
  key: string; // `${itemId}:${partId}`, matching the backend's field key
  itemId: string;
  partId: string;
  type: "Radio" | "Checkbox" | "Freetext" | "Image" | "Signature";
  title: string; // item title
  slot?: string; // image slot title
  description?: string;
  options: { id: string; text: string }[];
  required: boolean; // counts as a required task
  signature: boolean;
  heading?: string; // nearest Title item above
};

export type Segment = { id: string; block: string; blockLabel: string; name: string; fields: Field[] };

const clean = (s: string) => s.replace(/^(PV|HP):\s*/, "").trim();

function blockLabel(name: string, index: number, segments: { name: string }[]) {
  if (name.startsWith("Step 1")) return "Grid operator registration";
  return name;
}

export const segments: Segment[] = template.blocks.flatMap((block, bi) =>
  block.segments.map((segment, si) => {
    let heading: string | undefined;
    const fields: Field[] = [];
    for (const raw of segment.items as AnyItem[]) {
      if (raw.type === "Title") {
        heading = raw.title?.trim();
        continue;
      }
      if (raw.type === "Description") continue;
      const base = {
        itemId: raw.id,
        title: (raw.title ?? "").trim(),
        description: raw.description || undefined,
        heading,
      };
      if (raw.type === "Image") {
        for (const p of raw.parts ?? [])
          fields.push({
            ...base,
            key: `${raw.id}:${p.id}`,
            partId: p.id,
            type: "Image",
            slot: p.title,
            options: [],
            required: !!p.required,
            signature: false,
          });
      } else if (raw.type === "Radio" || raw.type === "Checkbox" || raw.type === "Freetext" || raw.type === "Signature") {
        const parts = (raw.parts ?? []) as { id: string; text: string; required?: boolean }[];
        fields.push({
          ...base,
          key: `${raw.id}:`,
          partId: "",
          type: raw.type,
          options: parts.map((p) => ({ id: p.id, text: p.text })),
          required: raw.type === "Checkbox" ? parts.some((p) => p.required) : !!raw.required,
          signature: raw.type === "Signature",
        });
      }
    }
    return {
      id: `s${bi}-${si}`,
      block: block.name,
      blockLabel: blockLabel(block.name, bi, block.segments),
      name: clean(segment.name),
      fields,
    };
  }),
);

export const fields = segments.flatMap((s) => s.fields);
export const fieldByKey = new Map(fields.map((f) => [f.key, f]));
export const segmentOf = new Map(segments.flatMap((s) => s.fields.map((f) => [f.key, s] as const)));

export const fieldLabel = (f: Field) => (f.type === "Image" && f.slot ? f.slot : f.title);

/** Required tasks an AI can complete (the example has 26; 7 more are signatures). */
export const automatable = fields.filter((f) => f.required && !f.signature);
export const signatures = fields.filter((f) => f.signature && f.required);
