import template from "../data/reonic/checklist.example.en.json";
import type { Status } from "./checklist";

// The scripted visit seeded by `uv run python -m app.cli seed`.
export const VISIT_ID = "demo-lindenstrasse-24";

export type RemoteEvidenceRef = {
  source: "transcript" | "media";
  media_id: string;
  segment_id?: string | null;
  ts_s?: number | null;
  space?: string | null;
  viewpoint?: string | null;
  quote?: string | null;
  speaker?: string | null;
};

export type FieldVersion = {
  value: unknown;
  status: Status;
  source: "ai" | "human";
  confidence?: number | null;
  evidence?: RemoteEvidenceRef[];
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

export type RemoteFlag = {
  flag_id: string;
  item_id: string;
  part_id: string;
  severity: "critical" | "review" | "info";
  kind: "missing" | "conflict" | "overlooked";
  message: string;
  resolved: boolean;
  version_at: string;
};

export type RemoteChecklist = {
  visit_id: string;
  fields: RemoteField[];
  flags: RemoteFlag[];
};

export type RemoteVisit = {
  visit_id: string;
  address: string;
  source: string;
  status: string;
  created_at: string;
  updated_at: string;
};

export type RemoteMedia = {
  media_id: string;
  visit_id: string;
  kind: "clip" | "photo" | "frame" | "still" | "splat" | "transcript";
  uri: string;
  mime: string;
  duration_s?: number | null;
  space: string;
  meta: Record<string, unknown>;
  created_at: string;
};

export type RemoteTranscriptSegment = {
  media_id: string;
  segment_id: string;
  start_s: number;
  end_s: number;
  speaker: string;
  text: string;
};

export type RemoteStageProgress = {
  stage: string;
  label: string;
  status: "pending" | "running" | "done" | "skipped" | "failed";
  message: string;
  at: string | null;
};

export type RemoteProgress = {
  visit_id: string;
  run_id: string | null;
  status: string;
  stages: RemoteStageProgress[];
};

export const fieldKey = (itemId: string, partId = "") => `${itemId}:${partId}`;

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = init?.body instanceof FormData ? undefined : { "Content-Type": "application/json" };
  const res = await fetch(path, { ...init, headers: { ...headers, ...init?.headers } });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`${init?.method ?? "GET"} ${path}: ${res.status}${detail ? ` ${detail.slice(0, 140)}` : ""}`);
  }
  return res.json();
}

async function call<T>(path: string, init?: RequestInit, visitId = VISIT_ID): Promise<T> {
  return api<T>(`/api/visits/${encodeURIComponent(visitId)}${path}`, init);
}

export async function listVisits(): Promise<RemoteVisit[]> {
  return api<RemoteVisit[]>("/api/visits");
}

export async function getVisit(visitId: string): Promise<RemoteVisit> {
  return call<RemoteVisit>("", undefined, visitId);
}

export async function createVisit(address: string, source: "scripted" | "recorded" | "imported" = "recorded"): Promise<RemoteVisit> {
  return api<RemoteVisit>("/api/visits", {
    method: "POST",
    body: JSON.stringify({ address, source }),
  });
}

export async function uploadVisitFiles(visitId: string, files: File[]): Promise<RemoteMedia[]> {
  const form = new FormData();
  for (const f of files) form.append("files", f, f.name);
  return call<RemoteMedia[]>("/upload", { method: "POST", body: form }, visitId);
}

export async function attachDemoMedia(visitId: string): Promise<RemoteMedia[]> {
  return call<RemoteMedia[]>("/attach-demo", { method: "POST" }, visitId);
}

export async function startProcessing(
  visitId: string,
  opts?: { products?: string[]; customer?: string },
): Promise<RemoteProgress> {
  return call<RemoteProgress>(
    "/process",
    { method: "POST", body: JSON.stringify(opts ?? {}) },
    visitId,
  );
}

export async function fetchProgress(visitId: string): Promise<RemoteProgress> {
  return call<RemoteProgress>("/progress", undefined, visitId);
}

export async function fetchChecklist(visitId = VISIT_ID): Promise<RemoteChecklist> {
  return call<RemoteChecklist>("/checklist", undefined, visitId);
}

export async function fetchMedia(visitId: string): Promise<RemoteMedia[]> {
  return call<RemoteMedia[]>("/media", undefined, visitId);
}

export async function fetchTranscript(visitId: string): Promise<RemoteTranscriptSegment[]> {
  return call<RemoteTranscriptSegment[]>("/transcript", undefined, visitId);
}

export async function fetchFields(visitId = VISIT_ID): Promise<Record<string, RemoteField>> {
  const { fields } = await fetchChecklist(visitId);
  return Object.fromEntries(fields.map((f) => [fieldKey(f.item_id, f.part_id), f]));
}

export function saveCorrection(
  itemId: string,
  partId: string | undefined,
  value: unknown,
  status: Status,
  author: string,
  visitId = VISIT_ID,
): Promise<RemoteField> {
  return call(
    `/fields/${itemId}/corrections`,
    {
      method: "POST",
      body: JSON.stringify({ part_id: partId ?? "", value, status, author }),
    },
    visitId,
  );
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
