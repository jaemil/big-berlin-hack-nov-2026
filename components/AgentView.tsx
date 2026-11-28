"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, AudioLines, Box, Check, CheckCircle2, ClipboardList, FileText, Film, Flag, ImageIcon,
  Loader2, Sparkles, Trash2, UploadCloud, Users, Wand2,
} from "lucide-react";
import { DEMO_PROJECT, clips, flags, rooms as fixtureRooms, scanRoom, stamp, type Product } from "../lib/demo";

const rooms = [scanRoom({ title: "", still: "/rooms/tech/room.webp" }), ...fixtureRooms];
import { useRuns, type Run, type Source, type SourceKind } from "./runs";
import { useReview } from "./useReview";
import { Ring } from "./ui";

const kindOf = (f: File): SourceKind | undefined =>
  f.type.startsWith("video/") ? "video" : f.type.startsWith("audio/") ? "audio" : f.type.startsWith("image/") ? "photo"
    : /\.(json|txt|vtt|srt)$/i.test(f.name) ? "transcript" : undefined;
const KindIcon = { video: Film, audio: AudioLines, transcript: FileText, photo: ImageIcon };
const size = (b: number) => (b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);

async function inspect(f: File): Promise<Source | undefined> {
  const kind = kindOf(f);
  if (!kind) return;
  const src: Source = { name: f.name, kind, size: f.size };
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

const demoSources: Source[] = clips.map((c) => ({
  name: c.src.split("/").pop()!, kind: "video", size: { visit: 3_600_000, basement: 1_800_000, garden: 2_100_000 }[c.id], duration: c.duration, sample: true,
}));

// --- the simulated pipeline (mirrors docs/concept.md §6)
type Step = { id: string; title: string; tech: string; ms: number; Icon: typeof Film; log: (r: Run) => string };
const lineCount = clips.reduce((n, c) => n + c.lines.length, 0);
const steps: Step[] = [
  { id: "ingest", title: "Ingest recording", tech: "ffmpeg", ms: 1400, Icon: Film,
    log: (r) => `${r.sources.length} sources · audio extracted · frames sampled at 2 fps` },
  { id: "stt", title: "Transcribe conversation", tech: "Gradium", ms: 2200, Icon: AudioLines, log: () => `${lineCount} segments · English` },
  { id: "speakers", title: "Attribute speakers", tech: "Gemini", ms: 1200, Icon: Users, log: () => "Consultant and homeowner separated" },
  { id: "rooms", title: "Find rooms in the video", tech: "Gemini", ms: 1600, Icon: Box, log: () => `${rooms.length} rooms: ${rooms.map((r) => r.name).join(", ")}` },
  { id: "place", title: "Place heat pump in the 3D scan", tech: "Gemini + PlayCanvas", ms: 1500, Icon: Box,
    log: () => "“the heat pump in this corner” at 0:16 → back-right corner" },
  { id: "facts", title: "Extract facts with provenance", tech: "Gemini", ms: 2000, Icon: Sparkles, log: () => "Quotes, measurements and observations linked to timestamps" },
  { id: "photos", title: "Fill photo slots", tech: "Gemini", ms: 1600, Icon: ImageIcon, log: () => "Best stills per slot · blur, reflection and finger check" },
  { id: "resolve", title: "Resolve checklist fields", tech: "Rules", ms: 1300, Icon: ClipboardList, log: () => "Reonic checklist · heat pump scope" },
  { id: "flags", title: "Flag gaps, conflicts and risks", tech: "Gemini + rules", ms: 1200, Icon: Flag,
    log: () => `${flags.length} flags · ${flags.filter((f) => f.severity === "critical").length} critical` },
  { id: "save", title: "Save project", tech: "ClickHouse", ms: 800, Icon: Check, log: () => "Append-only field versions written" },
];
const totalMs = steps.reduce((s, x) => s + x.ms, 0);

export default function AgentView() {
  const params = useSearchParams();
  const runId = params.get("run");
  const [runs, setRuns] = useRuns();
  const run = runs.find((r) => r.id === runId);
  return run ? <RunView run={run} finish={(id) => setRuns((rs) => rs.map((r) => (r.id === id ? { ...r, finished: Date.now() } : r)))} />
    : <Compose start={(r) => setRuns((rs) => [r, ...rs])} />;
}

function Compose({ start }: { start: (r: Run) => void }) {
  const router = useRouter();
  const [sources, setSources] = useState<Source[]>([]);
  const [drag, setDrag] = useState(false);
  const [customer, setCustomer] = useState("");
  const [address, setAddress] = useState("");
  const [products, setProducts] = useState<Product[]>(["Heat pump"]);
  const input = useRef<HTMLInputElement>(null);

  async function add(files: FileList | File[]) {
    const found = (await Promise.all(Array.from(files).map(inspect))).filter(Boolean) as Source[];
    setSources((s) => [...s, ...found]);
  }
  function go() {
    const id = `visit-${Date.now().toString(36)}`;
    start({ id, customer: customer.trim(), address: address.trim(), products, sources, started: Date.now(), thumb: "/rooms/utility/overview.webp" });
    router.push(`/agent?run=${id}`);
  }

  return (
    <main className="page agent">
      <header className="page-head">
        <div>
          <div className="eyebrow"><Wand2 /> Site visit agent</div>
          <h1>Turn a visit into a project</h1>
          <p className="lede">Upload the glasses or phone recording, meeting audio or a transcript. The agent finds the rooms, fills the Reonic checklist with evidence and flags what is missing.</p>
        </div>
      </header>

      <div className="agent-grid">
        <section className="card">
          <div className={"dropzone" + (drag ? " over" : "")}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}>
            <span className="drop-icon"><UploadCloud /></span>
            <h2>Drop the visit recording here</h2>
            <p>Videos (MP4, MOV), audio (M4A, MP3, WAV), transcripts (JSON, TXT, VTT) and extra photos. Several clips per visit are fine.</p>
            <div className="drop-actions">
              <button className="btn primary" onClick={() => input.current?.click()}>Choose files</button>
              <button className="btn" onClick={() => setSources((s) => [...s.filter((x) => !x.sample), ...demoSources])}><Sparkles />Use demo recording</button>
            </div>
            <input ref={input} type="file" multiple hidden accept="video/*,audio/*,image/*,.json,.txt,.vtt,.srt"
              onChange={(e) => { if (e.target.files) add(e.target.files); e.target.value = ""; }} />
          </div>

          {sources.length > 0 && (
            <ul className="sources">
              {sources.map((s, i) => {
                const Icon = KindIcon[s.kind];
                return (
                  <li key={i}>
                    <span className={"src-icon " + s.kind}><Icon /></span>
                    <span className="src-name"><b>{s.name}</b>
                      <small>{s.kind}{s.duration ? ` · ${stamp(s.duration)}` : ""}{s.lines ? ` · ${s.lines} lines` : ""} · {size(s.size)}{s.sample ? " · demo" : ""}</small>
                    </span>
                    <button className="icon-btn" aria-label={`Remove ${s.name}`} onClick={() => setSources((v) => v.filter((_, j) => j !== i))}><Trash2 /></button>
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
          <button className="btn primary block" disabled={!sources.length} onClick={go}><Sparkles />Generate project<ArrowRight /></button>
          <ol className="pipeline-preview">
            {steps.map((s) => <li key={s.id}><s.Icon />{s.title}<span>{s.tech}</span></li>)}
          </ol>
        </aside>
      </div>
    </main>
  );
}

function RunView({ run, finish }: { run: Run; finish: (id: string) => void }) {
  const review = useReview();
  const [now, setNow] = useState(Date.now());
  const elapsed = run.finished ? totalMs : Math.min(totalMs, now - run.started);
  useEffect(() => {
    if (run.finished) return;
    const id = setInterval(() => setNow(Date.now()), 120);
    return () => clearInterval(id);
  }, [run.finished]);
  useEffect(() => { if (!run.finished && elapsed >= totalMs) finish(run.id); }, [elapsed, run.finished, run.id, finish]);

  const bounds = useMemo(() => {
    let t = 0;
    return steps.map((s) => { const b = { start: t, end: t + s.ms }; t += s.ms; return b; });
  }, []);
  const current = bounds.findIndex((b) => elapsed < b.end);
  const at = current === -1 ? steps.length : current;
  const reached = (id: string) => at > steps.findIndex((s) => s.id === id);
  const share = elapsed / totalMs;
  const lines = clips[0].lines;
  const shown = reached("stt") ? lines.length : at === 1 ? Math.floor(((elapsed - bounds[1].start) / steps[1].ms) * lines.length) : 0;
  const ri = steps.findIndex((s) => s.id === "resolve");
  const filled = reached("resolve") ? review.done : at === ri ? Math.floor(((elapsed - bounds[ri].start) / steps[ri].ms) * review.done) : 0;
  const done = at === steps.length;

  return (
    <main className="page agent">
      <div className="crumbs"><Link href="/agent">Site visit agent</Link><span>/</span><span>{run.customer || "New site visit"}</span></div>
      <header className="run-head">
        <div>
          <h1>{run.customer || run.address || "New site visit"}</h1>
          <p className="lede">{run.sources.length} sources · {run.products.join(", ")} · started {new Date(run.started).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}</p>
        </div>
        <div className="run-progress">
          <span>{done ? <><CheckCircle2 /> Project ready</> : <><Loader2 className="spin" /> Step {at + 1} of {steps.length} · {steps[at].title}</>}</span>
          <span className="bar big"><i style={{ width: `${share * 100}%` }} /></span>
        </div>
      </header>

      <div className="run-grid">
        <section className="card steps">
          <ol>
            {steps.map((s, i) => {
              const state = i < at ? "done" : i === at ? "running" : "pending";
              return (
                <li key={s.id} className={state}>
                  <span className="step-icon">{state === "done" ? <Check /> : state === "running" ? <Loader2 className="spin" /> : <s.Icon />}</span>
                  <div>
                    <div className="step-title"><b>{s.title}</b><span className="tech">{s.tech}</span></div>
                    {state !== "pending" && <small>{state === "done" ? s.log(run) : "Working…"}</small>}
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="hint">Simulated run for the demo. Results come from the prepared visit at Lindenstraße 24.</p>
        </section>

        <section className="run-results">
          <div className="card">
            <h3>Transcript <span>{shown}/{lines.length}</span></h3>
            <div className="mini-transcript">
              {lines.slice(0, shown).map((l, i) => (
                <p key={i} className="appear"><span className={"avatar xs " + l.speaker.toLowerCase()}>{l.speaker[0]}</span><time>{stamp(l.t)}</time>{reached("speakers") ? null : <em>Speaker ?</em>}{l.text}</p>
              ))}
              {!shown && <p className="muted">Waiting for audio…</p>}
            </div>
          </div>
          <div className="card">
            <h3>Rooms found <span>{reached("rooms") ? rooms.length : 0}</span></h3>
            <div className="found-rooms">
              {rooms.map((r, i) => (
                <div key={r.id} className={"found-room" + (reached("rooms") ? " appear" : " ghost")} style={{ animationDelay: `${i * 120}ms` }}>
                  {reached("rooms") ? <img src={r.cover} alt="" /> : <span />}
                  <b>{reached("rooms") ? r.name : "…"}</b>
                  <small>{reached("rooms") ? r.purpose : ""}</small>
                </div>
              ))}
            </div>
          </div>
          <div className={"card result-live" + (reached("place") ? " appear" : "")}>
            <h3>3D result</h3>
            {reached("place") ? (
              <>
                <img src="/rooms/tech/result.webp" alt="Heat pump placed in the 3D scan" />
                <p><b>Heat pump placed</b> in the back-right corner, from “{clips[0].lines[5].text.split(". ")[0]}”</p>
              </>
            ) : <p className="muted">Generated when the conversation mentions an installation spot.</p>}
          </div>
          <div className="card checklist-live">
            <Ring value={filled} total={review.total} size={72} />
            <div>
              <h3>Checklist</h3>
              <p><b>{filled} of {review.total}</b> required tasks filled</p>
              <small>{review.signatures} signatures stay with people on site</small>
            </div>
          </div>
          <div className="card">
            <h3>Flags <span>{reached("flags") ? flags.length : 0}</span></h3>
            {reached("flags") ? flags.map((f) => <div key={f.id} className={"flag-line static " + f.severity}><i />{f.title}</div>)
              : <p className="muted">Checked after the fields are resolved.</p>}
          </div>
          {done && (
            <Link className="btn primary block big" href={`/projects/${DEMO_PROJECT}?view=checklist`}>Open project <ArrowRight /></Link>
          )}
        </section>
      </div>
    </main>
  );
}
