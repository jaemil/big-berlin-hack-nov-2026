// Builds the text the chat agent answers from: every project in the workspace, the full
// Lindenstraße 24 visit (recordings, rooms, checklist, flags, proposal) and, when the backend
// is running, the checklist, facts and transcript of every other visit stored there.
import { fieldByKey, fieldLabel, segments } from "./checklist";
import { DEMO_PROJECT, clips, flags, inScope, initialLines, projects, roomName, rooms, stageLabel, stamp, suggestions } from "./demo";

const BACKEND = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";
const DEMO_VISIT = "demo-lindenstrasse-24";
const MAX_VISITS = 6;
const MAX_VISIT_CHARS = 40_000;

const label = (key: string) => {
  const f = fieldByKey.get(key);
  return f ? fieldLabel(f) : key;
};
const optionText = (key: string, id?: string) => fieldByKey.get(key)?.options.find((o) => o.id === id)?.text ?? id;

function demoVisit(): string {
  const out: string[] = [];
  const p = projects.find((x) => x.id === DEMO_PROJECT)!;
  out.push(`## Project ${p.id}: ${p.address}, ${p.city} (${p.customer})`, `Products: ${p.products.join(", ")}. Visit on ${p.visit} by ${p.consultant}.`);

  out.push("", "### Recordings");
  for (const c of clips) {
    out.push("", `Recording "${c.title}" (id ${c.id}, ${c.audio ? "audio" : "video"}, ${stamp(c.duration)}, ${c.device}${c.room ? `, in ${roomName(c.room)}` : ""})`);
    for (const s of c.scenes) out.push(`[${stamp(s.t)}] (seen) ${s.text}`);
    for (const l of c.lines) out.push(`[${stamp(l.t)}] ${l.speaker}: ${l.text}`);
  }

  out.push("", "### Rooms", "Technical room: 3D scan from the phone recording; the heat pump indoor unit is placed in its back-right corner.");
  for (const r of rooms) {
    out.push(`${r.name} (${r.floor}): ${r.purpose}${r.hasScan ? " Has a 3D scan." : ""}`);
    for (const m of r.measurements) out.push(`- ${m.label}: ${m.value} (${m.source})`);
    for (const ph of r.photos) if (ph.caption) out.push(`- Photo: ${ph.caption}`);
  }

  out.push("", "### Checklist (Reonic), as suggested by the site-visit agent");
  for (const seg of segments.filter(inScope)) {
    out.push("", `${seg.blockLabel} / ${seg.name}`);
    for (const f of seg.fields) {
      const s = suggestions[f.key];
      const head = `- ${fieldLabel(f)}${f.required ? " (required)" : ""}${f.signature ? " (signature on site)" : ""}`;
      if (!s) { out.push(`${head}: no suggestion`); continue; }
      const value = s.answer ?? (s.options ? s.options.map((o) => optionText(f.key, o)).join(", ") : optionText(f.key, s.option)) ?? (s.photo ? "photo attached" : "");
      out.push(`${head}: ${s.status}${value ? `, ${value}` : ""}${s.confidence ? ` (confidence ${Math.round(s.confidence * 100)}%)` : ""}${s.note ? `. Note: ${s.note}` : ""}`);
      for (const e of s.evidence ?? []) {
        if (e.kind === "quote") out.push(`  evidence: ${e.speaker} in "${e.clip}" at ${stamp(e.t)}: "${e.text}"`);
        else if (e.kind === "seen") out.push(`  evidence: seen in "${e.clip}" at ${stamp(e.t)}: ${e.text}`);
        else out.push(`  evidence: photo in ${roomName(e.room)}: ${e.caption}`);
      }
    }
  }

  out.push("", "### Flags");
  for (const f of flags) {
    out.push(`- [${f.severity}, ${f.kind}] ${f.title}. ${f.detail}${f.cost ? ` Cost: ${f.cost}.` : ""}${f.ask ? ` Ask the customer: ${f.ask}` : ""} Fields: ${f.fields.map(label).join("; ")}.`);
  }

  out.push("", "### Proposal draft");
  for (const l of initialLines) out.push(`- ${l.qty} × ${l.name}: €${l.price}${l.detail ? ` (${l.detail})` : ""}`);
  out.push(`Total: €${initialLines.reduce((n, l) => n + l.price * l.qty, 0)}`);
  return out.join("\n");
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(BACKEND + path, { signal: AbortSignal.timeout(2500), cache: "no-store" });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

/** Visits processed by the real pipeline. Empty when the backend is not running. */
async function backendVisits(): Promise<string> {
  let visits: { visit_id: string; address: string; status: string; created_at: string }[];
  try {
    visits = await get("/api/visits");
    if (!Array.isArray(visits)) return "";
  } catch {
    return "";
  }
  const blocks = await Promise.all(visits.filter((v) => v.visit_id !== DEMO_VISIT).slice(0, MAX_VISITS).map(async (v) => {
    const id = encodeURIComponent(v.visit_id);
    const [checklist, facts, transcript] = await Promise.all([
      get<any>(`/api/visits/${id}/checklist`).catch(() => null),
      get<any[]>(`/api/visits/${id}/facts`).catch(() => []),
      get<any[]>(`/api/visits/${id}/transcript`).catch(() => []),
    ]);
    const out = [`## Project ${v.visit_id}: ${v.address || "address not set"} (uploaded visit, status ${v.status}, created ${v.created_at})`];
    if (checklist?.fields?.length) {
      out.push("Checklist:");
      for (const f of checklist.fields) {
        const key = `${f.item_id}:${f.part_id ?? ""}`;
        const c = f.current ?? {};
        const value = typeof c.value === "string" ? c.value : c.value == null ? "" : JSON.stringify(c.value);
        out.push(`- ${label(key)}: ${c.status}${value ? `, ${value}` : ""} (${c.source}${c.author ? `, ${c.author}` : ""})${c.note ? `. Note: ${c.note}` : ""}`);
      }
    }
    if (checklist?.flags?.length) {
      out.push("Flags:");
      for (const f of checklist.flags) out.push(`- [${f.severity}, ${f.kind}${f.resolved ? ", resolved" : ""}] ${f.message}`);
    }
    if (facts.length) {
      out.push("Extracted facts:");
      for (const f of facts) out.push(`- ${label(`${f.item_id}:${f.part_id ?? ""}`)}: ${JSON.stringify(f.value)}${f.quote ? ` ("${f.quote}")` : ""}`);
    }
    if (transcript.length) {
      out.push("Transcript:");
      for (const s of transcript) out.push(`[${stamp(s.start_s ?? 0)}] ${s.speaker || "Speaker"}: ${s.text}`);
    }
    return out.join("\n").slice(0, MAX_VISIT_CHARS);
  }));
  return blocks.join("\n\n");
}

export async function buildContext(): Promise<string> {
  const list = projects.map((p) =>
    `- ${p.id}: ${p.address}, ${p.city}. Customer ${p.customer}. ${p.products.join(", ")}. ${stageLabel[p.stage]}. Visit ${p.visit}, consultant ${p.consultant}, ${p.rooms} rooms` +
    `${p.total ? `, checklist ${p.done}/${p.total}` : ""}${p.flags != null ? `, ${p.flags} open flags` : ""}${p.demo ? "" : " (overview entry only, no recordings loaded)"}`);
  const remote = await backendVisits();
  return ["# Workspace: Berlin team", "## All projects", ...list, "", demoVisit(), remote && "\n" + remote].filter(Boolean).join("\n");
}
