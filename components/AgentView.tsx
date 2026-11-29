"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { RiErrorWarningLine as AlertTriangle, RiArrowRightLine as ArrowRight, RiVoiceprintLine as AudioLines, RiBox3Line as Box, RiCheckLine as Check, RiCheckboxCircleLine as CheckCircle2, RiListCheck3 as ClipboardList, RiFileTextLine as FileText, RiFilmLine as Film, RiFlag2Line as Flag, RiImageLine as ImageIcon, RiLoader4Line as Loader2, RiSurveyLine as Sparkles, RiDeleteBinLine as Trash2, RiUploadCloud2Line as UploadCloud, RiToolsLine as Wand2 } from "@remixicon/react";
import { clips, stamp, type Product } from "../lib/demo";
import { automatable, resolved } from "../lib/checklist";
import {
  attachDemoMedia, createVisit, fetchChecklist, fetchMedia, fetchProgress, fetchTranscript, startProcessing,
  uploadVisitFiles, type RemoteChecklist, type RemoteMedia, type RemoteProgress, type RemoteTranscriptSegment,
} from "../lib/backend";
import { useRuns, type Run, type Source, type SourceKind } from "./runs";
import { Ring } from "./ui";

const kindOf = (f: File): SourceKind | undefined =>
  f.type.startsWith("video/") ? "video"
    : f.type.startsWith("audio/") ? "audio"
    : f.type.startsWith("image/") || f.type === "application/pdf" || /\.pdf$/i.test(f.name) ? "photo"
    : /\.(json|txt|md|vtt|srt)$/i.test(f.name) || f.type === "application/json" || f.type.startsWith("text/") ? "transcript"
    : undefined;

const KindIcon = { video: Film, audio: AudioLines, transcript: FileText, photo: ImageIcon };
const size = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

type PendingSource = Source & { file?: File };

async function inspect(f: File): Promise<PendingSource | undefined> {
  const kind = kindOf(f);
  if (!kind) return;
  const src: PendingSource = { name: f.name, kind, size: f.size, file: f };
  if (kind === "video" || kind === "audio") {
    src.duration = await new Promise<number | undefined>((done) => {
      const el = document.createElement(kind);
      const url = URL.createObjectURL(f);
      el.preload = "metadata";
      el.onloadedmetadata = () => { done(isFinite(el.duration) ? el.duration : undefined); URL.revokeObjectURL(url); };
      el.onerror = () => { done(undefined); URL.revokeObjectURL(url); };
      el.src = url;
    });
  }
  if (kind === "transcript") {
    const text = await f.text();
    try {
      const j = JSON.parse(text);
      src.lines = (Array.isArray(j) ? j : j.segments ?? []).length;
    } catch {
      src.lines = text.split("\n").filter((l) => l.trim()).length;
    }
  }
  return src;
}

// The glasses and phone clips, plus the kitchen table conversation as a Reonic-format transcript
// (the backend's attach-demo adds the same files).
const talk = clips.find((c) => c.id === "talk")!;
const demoSources: PendingSource[] = [
  ...clips.filter((c) => c.id !== "talk").map((c) => ({
    name: c.src.split("/").pop()!,
    kind: "video" as const,
    size: { visit: 3_600_000, basement: 1_800_000, garden: 2_100_000 }[c.id] ?? 1_500_000,
    duration: c.duration,
    sample: true,
  })),
  { name: "kitchen-talk.reonic.json", kind: "transcript", size: 28_000, duration: talk.duration, lines: talk.lines.length, sample: true },
];

const STAGE_META: Record<string, { tech: string; Icon: typeof Film }> = {
  prepare: { tech: "ffmpeg", Icon: Film },
  transcribe: { tech: "Gradium + Gemini", Icon: AudioLines },
  spaces: { tech: "Gemini 4 Neon Vision", Icon: ImageIcon },
  checklist: { tech: "Gemini 4 Neon + Rules + ClickHouse", Icon: ClipboardList },
  scenes: { tech: "SpAItial Echo 3", Icon: Box },
};

const PREVIEW_STEPS = [
  { id: "prepare", title: "Preparing recording", tech: "ffmpeg", Icon: Film },
  { id: "transcribe", title: "Transcribing & attributing speakers", tech: "Gradium + Gemini", Icon: AudioLines },
  { id: "spaces", title: "Finding spaces, annotating photos & OCR", tech: "Gemini 4 Neon Vision", Icon: ImageIcon },
  { id: "checklist", title: "Extracting facts, resolving conflicts & flags", tech: "Gemini 4 Neon + Rules + ClickHouse", Icon: ClipboardList },
  { id: "scenes", title: "Preparing 3D spaces", tech: "SpAItial Echo 3", Icon: Box },
];

export default function AgentView() {
  const params = useSearchParams();
  const runId = params.get("run");
  const [runs, setRuns] = useRuns();
  const run = runs.find((r) => r.id === runId || r.visitId === runId);

  if (runId) {
    return (
      <RunView
        visitId={run?.visitId ?? runId}
        run={run}
        onFinish={(id, thumb) =>
          setRuns((rs) => rs.map((r) => (r.id === id || r.visitId === id ? { ...r, finished: r.finished ?? Date.now(), thumb: thumb || r.thumb } : r)))
        }
      />
    );
  }
  return <Compose start={(r) => setRuns((rs) => [r, ...rs.filter((x) => x.id !== r.id)])} />;
}

function Compose({ start }: { start: (r: Run) => void }) {
  const router = useRouter();
  const [sources, setSources] = useState<PendingSource[]>([]);
  const [drag, setDrag] = useState(false);
  const [customer, setCustomer] = useState("");
  const [address, setAddress] = useState("");
  const [products, setProducts] = useState<Product[]>(["Heat pump"]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function add(files: FileList | File[]) {
    const found = (await Promise.all(Array.from(files).map(inspect))).filter(Boolean) as PendingSource[];
    setSources((s) => [...s, ...found]);
    setError(null);
  }

  async function go() {
    if (!sources.length || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const label = [address.trim(), customer.trim()].filter(Boolean).join(" · ") || "Uploaded site visit";
      const realFiles = sources.map((s) => s.file).filter((f): f is File => Boolean(f));
      const hasDemo = sources.some((s) => s.sample);
      const visit = await createVisit(label, hasDemo && !realFiles.length ? "scripted" : "recorded");

      if (realFiles.length > 0) {
        await uploadVisitFiles(visit.visit_id, realFiles);
      }
      if (hasDemo) {
        await attachDemoMedia(visit.visit_id);
      }
      await startProcessing(visit.visit_id, {
        products: products.length ? products : undefined,
        customer: customer.trim(),
      });

      start({
        id: visit.visit_id,
        visitId: visit.visit_id,
        customer: customer.trim(),
        address: address.trim() || label,
        products,
        sources: sources.map(({ file: _f, ...meta }) => meta),
        started: Date.now(),
        thumb: "/rooms/utility/overview.webp",
      });
      router.push(`/agent?run=${encodeURIComponent(visit.visit_id)}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reach the Site Visit backend API.");
      setSubmitting(false);
    }
  }

  return (
    <main className="page agent">
      <h1 className="sr-only">New site visit</h1>

      <div className="agent-grid">
        <section className="card">
          <div className={"dropzone" + (drag ? " over" : "")}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}>
            <span className="drop-icon"><UploadCloud /></span>
            <h2>Drop all visit files here</h2>
            <p>Videos (MP4, MOV), audio (MP3, M4A, WAV), transcripts (JSON, TXT, VTT, SRT), photos (JPG, PNG, WEBP) and PDFs — mix and match freely.</p>
            <div className="drop-actions">
              <button className="btn primary" type="button" onClick={() => input.current?.click()}>Choose files</button>
              <button className="btn" type="button" onClick={() => { setSources((s) => [...s.filter((x) => !x.sample), ...demoSources]); setProducts(["Heat pump"]); }}><Sparkles />Use demo recording</button>
            </div>
            <input ref={input} type="file" multiple hidden accept="video/*,audio/*,image/*,.json,.txt,.md,.vtt,.srt,.pdf"
              onChange={(e) => { if (e.target.files) add(e.target.files); e.target.value = ""; }} />
          </div>

          {error && (
            <div className="flag-line static critical" style={{ marginTop: 12 }}>
              <AlertTriangle size={15} /> {error}
            </div>
          )}

          {sources.length > 0 && (
            <ul className="sources">
              {sources.map((s, i) => {
                const Icon = KindIcon[s.kind];
                return (
                  <li key={`${s.name}-${i}`}>
                    <span className={"src-icon " + s.kind}><Icon /></span>
                    <span className="src-name"><b>{s.name}</b>
                      <small>{s.kind}{s.duration ? ` · ${stamp(s.duration)}` : ""}{s.lines ? ` · ${s.lines} lines` : ""} · {size(s.size)}{s.sample ? " · demo" : ""}</small>
                    </span>
                    <button className="icon-btn" type="button" aria-label={`Remove ${s.name}`} onClick={() => setSources((v) => v.filter((_, j) => j !== i))}><Trash2 /></button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <aside className="card details">
          <h3>Project</h3>
          <label className="field">Customer<input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Taken from the recording if empty" /></label>
          <label className="field">Address<input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street, city" /></label>
          <div className="field">Products
            <div className="toggle-chips">
              {(["PV", "Battery", "Heat pump"] as Product[]).map((p) => (
                <button key={p} type="button" aria-pressed={products.includes(p)} onClick={() => setProducts((v) => v.includes(p) ? v.filter((x) => x !== p) : [...v, p])}>{p}</button>
              ))}
            </div>
          </div>
          <label className="field">Checklist<select defaultValue="reonic"><option value="reonic">Reonic · PV + heat pump site visit</option></select></label>
          <button className="btn primary block" disabled={!sources.length || submitting} onClick={go}>
            {submitting ? <><Loader2 className="spin" />Uploading & starting agent…</> : <><Sparkles />Generate project<ArrowRight /></>}
          </button>
          <ol className="pipeline-preview">
            {PREVIEW_STEPS.map((s) => <li key={s.id}><s.Icon />{s.title}<span>{s.tech}</span></li>)}
          </ol>
        </aside>
      </div>
    </main>
  );
}

function RunView({ visitId, run, onFinish }: { visitId: string; run?: Run; onFinish: (id: string, thumb?: string) => void }) {
  const [progress, setProgress] = useState<RemoteProgress | null>(null);
  const [transcript, setTranscript] = useState<RemoteTranscriptSegment[]>([]);
  const [media, setMedia] = useState<RemoteMedia[]>([]);
  const [checklist, setChecklist] = useState<RemoteChecklist | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function poll() {
      try {
        const [prog, tx, med, cl] = await Promise.all([
          fetchProgress(visitId),
          fetchTranscript(visitId).catch(() => []),
          fetchMedia(visitId).catch(() => []),
          fetchChecklist(visitId).catch(() => null),
        ]);
        if (!active) return;
        setProgress(prog);
        setTranscript(tx);
        setMedia(med);
        setChecklist(cl);
        setErr(null);

        if (prog.status === "ready" || prog.status === "failed") {
          const firstStill = med.find((m) => m.kind === "still" || m.kind === "photo");
          onFinish(visitId, firstStill?.uri);
          return;
        }
      } catch (e) {
        if (!active) return;
        const msg = e instanceof Error ? e.message : "Failed to load pipeline progress";
        setErr(msg);
        if (msg.includes(": 404")) return;
      }
      timer = setTimeout(poll, 1400);
    }

    poll();
    return () => { active = false; if (timer) clearTimeout(timer); };
  }, [visitId]); // eslint-disable-line react-hooks/exhaustive-deps

  const stages = progress?.stages ?? [];
  const completedStages = stages.filter((s) => s.status === "done" || s.status === "skipped").length;
  const activeStage = stages.find((s) => s.status === "running");
  const done = progress?.status === "ready";
  const failed = progress?.status === "failed";
  const share = stages.length ? completedStages / stages.length : 0;

  const stills = useMemo(() => {
    const picked = media.filter((m) => m.kind === "still");
    return picked.length ? picked : media.filter((m) => m.kind === "photo");
  }, [media]);

  const groupedSpaces = useMemo(() => {
    const map = new Map<string, RemoteMedia[]>();
    for (const s of stills) {
      const sp = s.space || "general";
      const list = map.get(sp) ?? [];
      list.push(s);
      map.set(sp, list);
    }
    return Array.from(map.entries());
  }, [stills]);

  const requiredKeys = useMemo(() => new Set(automatable.map((f) => f.key)), []);
  const filledRequired = useMemo(() => {
    if (!checklist) return 0;
    return checklist.fields.filter((f) => requiredKeys.has(`${f.item_id}:${f.part_id}`) && resolved(f.current.status)).length;
  }, [checklist, requiredKeys]);
  const openFlags = useMemo(() => (checklist?.flags ?? []).filter((f) => !f.resolved), [checklist]);
  const capture = media.find((m) => m.kind === "splat" && m.meta?.source === "spaitial_capture");

  return (
    <main className="page agent">
      <div className="crumbs"><Link href="/agent">Site visit agent</Link><span>/</span><span>{run?.customer || run?.address || visitId}</span></div>
      <header className="run-head">
        <div>
          <h1>{run?.customer || run?.address || visitId}</h1>
          <p className="lede">
            {run ? `${run.sources.length} sources · ${run.products.join(", ")}` : `Visit ${visitId}`}
            {" · "}Live backend pipeline (ClickHouse)
          </p>
        </div>
        <div className="run-progress">
          <span>
            {done ? <><CheckCircle2 /> Project ready</>
              : failed ? <><AlertTriangle /> Pipeline failed</>
              : activeStage ? <><Loader2 className="spin" /> {activeStage.label}</>
              : <><Loader2 className="spin" /> Starting pipeline…</>}
          </span>
          <span className="bar big"><i style={{ width: `${Math.round((done ? 1 : share) * 100)}%` }} /></span>
        </div>
      </header>

      {err && <div className="flag-line static critical" style={{ marginBottom: 16 }}><AlertTriangle size={15} /> {err}</div>}

      <div className="run-grid">
        <section className="card steps">
          <ol>
            {(stages.length ? stages : PREVIEW_STEPS.map((s) => ({ stage: s.id, label: s.title, status: "pending" as const, message: "", at: null }))).map((s) => {
              const meta = STAGE_META[s.stage] ?? { tech: "Agent", Icon: Sparkles };
              const Icon = meta.Icon;
              const cls = s.status === "skipped" ? "done" : s.status;
              return (
                <li key={s.stage} className={cls}>
                  <span className="step-icon">
                    {s.status === "done" || s.status === "skipped" ? <Check />
                      : s.status === "running" ? <Loader2 className="spin" />
                      : s.status === "failed" ? <AlertTriangle />
                      : <Icon />}
                  </span>
                  <div>
                    <div className="step-title"><b>{s.label}</b><span className="tech">{meta.tech}</span></div>
                    {s.status !== "pending" && (
                      <small>{s.message || (s.status === "running" ? "Working…" : s.status === "skipped" ? "Skipped" : "Done")}</small>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="hint">Real multi-stage run persisted append-only to ClickHouse (`visit_id: {visitId}`).</p>
        </section>

        <section className="run-results">
          <div className="card">
            <h3>Transcript <span>{transcript.length}</span></h3>
            <div className="mini-transcript">
              {transcript.slice(0, 12).map((l) => (
                <p key={`${l.media_id}:${l.segment_id}`} className="appear">
                  <span className={"avatar xs " + (l.speaker || "homeowner").toLowerCase().split(" ")[0]}>{(l.speaker || "?")[0]}</span>
                  <time>{stamp(l.start_s)}</time>
                  {l.text}
                </p>
              ))}
              {transcript.length > 12 && <p className="muted">… and {transcript.length - 12} more segments</p>}
              {!transcript.length && <p className="muted">{done ? "No speech in uploaded files." : "Waiting for transcription…"}</p>}
            </div>
          </div>

          <div className="card">
            <h3>Spaces & photos <span>{stills.length}</span></h3>
            {groupedSpaces.length > 0 ? (
              <div className="found-rooms">
                {groupedSpaces.slice(0, 6).map(([sp, items]) => (
                  <div key={sp} className="found-room appear">
                    <img src={items[0].uri} alt={sp} />
                    <b>{sp.replace(/_/g, " ")}</b>
                    <small>{items.length} {items.length === 1 ? "image" : "images"}</small>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">{done ? "No photos or video frames in this visit." : "Analyzing photos and video frames…"}</p>
            )}
          </div>

          <div className="card checklist-live">
            <Ring value={filledRequired} total={automatable.length} size={72} />
            <div>
              <h3>Checklist</h3>
              <p><b>{filledRequired} of {automatable.length}</b> required tasks resolved</p>
              <small>{checklist ? `${checklist.fields.length} total fields evaluated` : "Extracting facts & resolving conflicts…"}</small>
            </div>
          </div>

          <div className="card">
            <h3>Flags <span>{openFlags.length}</span></h3>
            {openFlags.length > 0 ? openFlags.slice(0, 8).map((f) => (
              <div key={f.flag_id} className={"flag-line static " + (f.severity === "review" ? "warning" : f.severity)}>
                <i />{f.message}
              </div>
            )) : (
              <p className="muted">{done ? "No open flags." : "Checked after fields are resolved."}</p>
            )}
          </div>

          {capture && <CaptureCard uri={capture.uri} />}

          {(done || failed) && (
            <Link className="btn primary block big" href={`/projects/${encodeURIComponent(visitId)}?view=checklist`}>
              {failed ? "Inspect partial project" : "Open project"} <ArrowRight />
            </Link>
          )}
        </section>
      </div>
    </main>
  );
}

type CaptureJob = {
  status: "uploading" | "processing" | "ready" | "submitted" | "completed" | "failed";
  stage?: string;
  frames?: number;
  progress?: number;
  error?: string;
  autoSubmit?: boolean;
};

// Live status of the SpAItial Echo 3 world built from an uploaded walkthrough. Echo 3 takes about
// half an hour, so the card points to the finished demo room while it runs.
function CaptureCard({ uri }: { uri: string }) {
  const [job, setJob] = useState<CaptureJob | null>(null);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function poll() {
      try {
        const res = await fetch(uri, { cache: "no-store" });
        if (res.ok && active) setJob(await res.json());
      } catch {}
      if (active) timer = setTimeout(poll, 10_000);
    }
    poll();
    return () => { active = false; if (timer) clearTimeout(timer); };
  }, [uri]);

  const pct = Math.round(Math.max(0, Math.min(1, job?.progress ?? 0)) * 100);
  const line = !job ? "Checking the 3D job…"
    : job.status === "uploading" || job.status === "processing" ? `Building the capture bundle${job.stage ? `: ${job.stage}` : ""}…`
    : job.status === "ready" ? (job.error ? `Not sent to Echo 3: ${job.error}`
      : job.autoSubmit ? `Capture bundle ready (${job.frames ?? "?"} frames). The hosted demo's Echo 3 budget is used up, so this one is not sent.`
      : `Capture bundle ready (${job.frames ?? "?"} frames), waiting to be sent to Echo 3.`)
    : job.status === "submitted" ? `SpAItial Echo 3 is reconstructing the room${pct ? ` (${pct} %)` : ""}. This takes about 30 minutes.`
    : job.status === "completed" ? "The walkable 3D room is ready at SpAItial."
    : `3D reconstruction failed: ${job.error ?? "unknown error"}`;
  const running = job && ["uploading", "processing", "submitted"].includes(job.status);

  return (
    <div className="card capture-card">
      <h3>Walkable 3D room</h3>
      <p>{running ? <Loader2 className="spin" size={14} /> : null} {line}</p>
      {job?.status === "submitted" && <span className="bar"><i style={{ width: `${Math.max(pct, 3)}%` }} /></span>}
      {job?.status !== "completed" && (
        <p className="muted">No time to wait? The Lindenstraße 24 project has a finished room with the heat pump placed.</p>
      )}
      <Link className="btn" href="/projects/lindenstrasse-24">Open the finished 3D room <ArrowRight /></Link>
    </div>
  );
}
