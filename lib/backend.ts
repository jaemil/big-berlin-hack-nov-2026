import template from "../data/reonic/checklist.example.en.json";
import type { Status } from "./checklist";

// The scripted visit seeded by `uv run python -m app.cli seed`.
export const VISIT_ID = "demo-lindenstrasse-24";

export type FieldVersion = {
  value: unknown;
  status: Status;
  source: "ai" | "human";
  note: string;
  author: string;
  version_at: string;
};
export type RemoteField = {
  item_id: string;
  part_id: string;
  current: FieldVersion;
  ai_suggestion: FieldVersion | null;
  versions: number;
};
export const fieldKey = (itemId: string, partId = "") => `${itemId}:${partId}`;

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/visits/${VISIT_ID}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json" },
  });
  if (!res.ok) throw new Error(`${init?.method ?? "GET"} ${path}: ${res.status}`);
  return res.json();
}

export async function fetchFields(): Promise<Record<string, RemoteField>> {
  const { fields } = await call<{ fields: RemoteField[] }>("/checklist");
  return Object.fromEntries(fields.map((f) => [fieldKey(f.item_id, f.part_id), f]));
}

export function saveCorrection(
  itemId: string,
  partId: string | undefined,
  value: unknown,
  status: Status,
  author: string,
): Promise<RemoteField> {
  return call(`/fields/${itemId}/corrections`, {
    method: "POST",
    body: JSON.stringify({ part_id: partId ?? "", value, status, author }),
  });
}

// A reviewed answer as the workspace edits it.
export type Answer = { answer: string; option?: string; options?: string[]; attachment?: string; photo?: string; status: Status };

const items = new Map(
  template.blocks.flatMap((b) => b.segments.flatMap((s) => s.items)).map((i) => [i.id, i.type]),
);

// Options travel as ids in the value, matching the backend's field keys.
export function toValue(itemId: string, a: Answer): unknown {
  if (a.options) return { options: a.options };
  if (a.option) return items.get(itemId) === "Checkbox" ? { options: [a.option] } : { option: a.option };
  if (a.attachment) return { attachment: a.attachment };
  if (a.photo) return { still: a.photo };
  return { text: a.answer };
}

export function toAnswer(f: RemoteField, label: (option: string) => string | undefined): Answer {
  const v = (f.current.value ?? {}) as { option?: string; options?: string[]; attachment?: string; still?: string; text?: string };
  const option = v.option ?? (v.options?.length === 1 ? v.options[0] : undefined);
  return {
    answer: (option && label(option)) ?? v.attachment ?? v.text ?? "",
    option,
    options: v.options,
    photo: v.still,
    attachment: v.attachment,
    status: f.current.status,
  };
}
