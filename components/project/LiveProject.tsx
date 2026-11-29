"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RiAlarmWarningLine as AlertOctagon, RiErrorWarningLine as AlertTriangle, RiArrowRightUpLine as ArrowUpRight, RiBox3Line as Box, RiCameraLine as Camera, RiCheckLine as Check, RiArrowRightSLine as ChevronRight, RiListCheck3 as ClipboardList, RiEyeLine as Eye, RiFilmLine as Film, RiImage2Line as Images, RiInformationLine as Info, RiLoader4Line as Loader2, RiQuillPenLine as PenLine, RiPlayFill as Play, RiSurveyLine as Sparkles, RiUploadLine as Upload, RiUserFollowLine as UserCheck } from "@remixicon/react";
import type { World } from "../../lib/world";
import {
  automatable, fieldByKey, fieldLabel, fields as allFields, resolved, segments, signatures, statusLabel,
  type Field, type Status,
} from "../../lib/checklist";
import {
  fetchChecklist, fetchMedia, fetchTranscript, getVisit, saveCorrection, toValue,
  type RemoteChecklist, type RemoteEvidenceRef, type RemoteField, type RemoteFlag, type RemoteMedia,
  type RemoteTranscriptSegment, type RemoteVisit,
} from "../../lib/backend";
import { stamp } from "../../lib/demo";
import { useProfile } from "../AppShell";
import ScanViewer from "../ScanViewer";
import { Bar, Confidence, Ring, Sheet, StatusIcon, StatusPill } from "../ui";

type Tab = "checklist" | "rooms" | "recording";
type Filter = "attention" | "all" | "done" | "signatures";

const optionText = (f: Field, id?: string) => f.options.find((o) => o.id === id)?.text;

function parseField(f: Field, rf?: RemoteField) {
  const cur = rf?.current;
  const ai = rf?.ai_suggestion;
  const val = (cur?.value ?? {}) as { option?: string; options?: string[]; still?: string; text?: string; attachment?: string };
  const option = val.option;
  const options = val.options;
  const photo = val.still;
  const answer =
    f.type === "Radio" ? (option ? optionText(f, option) ?? option : "")
      : f.type === "Checkbox" ? (options?.length ? options.map((o) => optionText(f, o) ?? o).join(", ") : "")
      : f.type === "Image" ? (val.attachment ?? (photo ? "Selected photo" : ""))
      : (val.text ?? "");
  const status: Status = cur?.status ?? "missing";
  const source: "ai" | "human" | "none" = cur ? cur.source : "none";
  const attention = !f.signature && (status === "conflict" || status === "needs_human" || (f.required && !resolved(status)));
  return {
    field: f,
    status,
    answer,
    option,
    options,
    photo,
    source,
    author: cur?.author,
    at: cur?.version_at,
    confidence: ai?.confidence ?? cur?.confidence ?? undefined,
    note: cur?.note || ai?.note || "",
    evidence: (cur?.evidence?.length ? cur.evidence : ai?.evidence) ?? [],
    ai,
    attention,
  };
}

type LiveCell = ReturnType<typeof parseField>;

export default function LiveProject({ id, world, initialView }: { id: string; world: World; initialView?: string }) {
  const { name: authorName } = useProfile();
  const [visit, setVisit] = useState<RemoteVisit | null>(null);
  const [checklist, setChecklist] = useState<RemoteChecklist | null>(null);
  const [media, setMedia] = useState<RemoteMedia[]>([]);
  const [transcript, setTranscript] = useState<RemoteTranscriptSegment[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [tab, setTab] = useState<Tab>(
    initialView === "rooms" || initialView === "recording" || initialView === "checklist" ? initialView : "checklist",
  );
  const [filter, setFilter] = useState<Filter>("attention");
  const [activeField, setActiveField] = useState<string | null>(null);
  const [seek, setSeek] = useState<{ mediaId?: string; t: number; n: number }>({ t: 0, n: 0 });

  const load = useCallback(async () => {
    try {
      const [v, cl, med, tx] = await Promise.all([
        getVisit(id),
        fetchChecklist(id),
        fetchMedia(id).catch(() => []),
        fetchTranscript(id).catch(() => []),
      ]);
      setVisit(v);
      setChecklist(cl);
      setMedia(med);
      setTranscript(tx);
      setNotFound(false);
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!visit || (visit.status !== "processing" && visit.status !== "created")) return;
    const timer = setInterval(() => { load(); }, 2500);
    return () => clearInterval(timer);
  }, [visit?.status, load]);

  const byKey = useMemo(() => {
    const map = new Map<string, RemoteField>();
    for (const f of checklist?.fields ?? []) map.set(`${f.item_id}:${f.part_id}`, f);
    return map;
  }, [checklist]);

  const cells = useMemo(() => {
    const out = new Map<string, LiveCell>();
    for (const f of allFields) out.set(f.key, parseField(f, byKey.get(f.key)));
    return out;
  }, [byKey]);

  const mediaById = useMemo(() => new Map(media.map((m) => [m.media_id, m])), [media]);
  const openFlags = useMemo(() => (checklist?.flags ?? []).filter((f) => !f.resolved), [checklist]);

  const doneCount = automatable.filter((f) => resolved(cells.get(f.key)!.status)).length;
  const attentionFields = allFields.filter((f) => cells.get(f.key)!.attention);
  const ready = doneCount === automatable.length && openFlags.length === 0;

  const stills = useMemo(() => {
    const s = media.filter((m) => m.kind === "still");
    return s.length ? s : media.filter((m) => m.kind === "photo" || m.kind === "frame");
  }, [media]);
  const clips = useMemo(() => media.filter((m) => m.kind === "clip"), [media]);
  const splats = useMemo(() => media.filter((m) => m.kind === "splat"), [media]);

  async function saveField(key: string, value: unknown, status: Status) {
    const f = fieldByKey.get(key)!;
    await saveCorrection(f.itemId, f.partId || undefined, value, status, authorName, id);
    const updated = await fetchChecklist(id);
    setChecklist(updated);
  }

  function jumpToTime(mediaId: string | undefined, t: number) {
    setActiveField(null);
    setSeek((s) => ({ mediaId, t, n: s.n + 1 }));
    setTab("recording");
  }

  if (loading) {
    return (
      <main className="page">
        <div className="all-clear"><Loader2 className="spin" /><h3>Loading project…</h3><p>Reading checklist, evidence and media from ClickHouse.</p></div>
      </main>
    );
  }
  if (notFound || !visit) {
    return (
      <main className="page">
        <h1>Project not found</h1>
        <p className="lede">Visit <code>{id}</code> was not found in the backend database.</p>
        <Link className="btn" href="/projects">Back to projects</Link>
      </main>
    );
  }

  const thumb = stills[0]?.uri ?? "/rooms/utility/overview.webp";
  const stageCls = ready ? "ready" : visit.status === "processing" ? "processing" : "review";
  const stageText = ready ? "Ready for planning" : visit.status === "processing" ? "Agent processing" : "Needs review";

  return (
    <main className="project">
      <header className="project-head">
        <div className="crumbs"><Link href="/projects">Projects</Link><span>/</span><span>{visit.address}</span></div>
        <div className="project-title">
          <img className="project-thumb" src={thumb} alt="" />
          <div className="project-name">
            <h1>{visit.address}</h1>
            <p>
              <span>Visit ID {visit.visit_id}</span>
              <span>{new Date(visit.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</span>
              <span className={"stage " + stageCls}><i />{stageText}</span>
            </p>
          </div>
          <div className="head-metrics">
            <div className="metric">
              <Ring value={doneCount} total={automatable.length} />
              <span><b>{doneCount} of {automatable.length}</b><small>required tasks · {signatures.length} signatures on site</small></span>
            </div>
            <div className="metric flags">
              <b>{openFlags.length}</b><small>open flags</small>
            </div>
            <Link className="btn" href={`/agent?run=${encodeURIComponent(visit.visit_id)}`}>Pipeline log</Link>
          </div>
        </div>

        <nav className="view-tabs" role="tablist" aria-label="Project views">
          <button role="tab" aria-selected={tab === "checklist"} onClick={() => setTab("checklist")}>
            <ClipboardList />Checklist<span className="count">{attentionFields.length}</span>
          </button>
          <button role="tab" aria-selected={tab === "rooms"} onClick={() => setTab("rooms")}>
            <Box />Rooms &amp; photos<span className="count muted">{stills.length}</span>
          </button>
          <button role="tab" aria-selected={tab === "recording"} onClick={() => setTab("recording")}>
            <Film />Recording &amp; transcript<span className="count muted">{transcript.length}</span>
          </button>
          <span className="tabs-spacer" />
          <span className="sync on"><i />Live from ClickHouse</span>
        </nav>
      </header>

      <div className={"project-body view-" + tab}>
        {tab === "checklist" && (
          <LiveChecklistTab
            cells={cells}
            openFlags={openFlags}
            filter={filter}
            setFilter={setFilter}
            doneCount={doneCount}
            attentionCount={attentionFields.length}
            mediaById={mediaById}
            onOpenField={setActiveField}
            onPlayAt={jumpToTime}
          />
        )}
        {tab === "rooms" && (
          <LiveRoomsTab stills={stills} splats={splats} world={world} cells={cells} onOpenField={setActiveField} />
        )}
        {tab === "recording" && (
          <LiveRecordingTab clips={clips} transcript={transcript} seek={seek} />
        )}
      </div>

      {activeField && (
        <LiveFieldSheet
          fieldKey={activeField}
          cell={cells.get(activeField)!}
          stills={stills}
          mediaById={mediaById}
          onSave={saveField}
          onPlayAt={jumpToTime}
          close={() => setActiveField(null)}
        />
      )}
    </main>
  );
}

function LiveChecklistTab({
  cells, openFlags, filter, setFilter, doneCount, attentionCount, mediaById, onOpenField, onPlayAt,
}: {
  cells: Map<string, LiveCell>;
  openFlags: RemoteFlag[];
  filter: Filter;
  setFilter: (f: Filter) => void;
  doneCount: number;
  attentionCount: number;
  mediaById: Map<string, RemoteMedia>;
  onOpenField: (key: string) => void;
  onPlayAt: (mediaId: string | undefined, t: number) => void;
}) {
  const show = (f: Field) => {
    const c = cells.get(f.key)!;
    if (filter === "attention") return c.attention;
    if (filter === "done") return !f.signature && resolved(c.status);
    if (filter === "signatures") return f.signature;
    return true;
  };

  const counts = {
    attention: attentionCount,
    all: allFields.length,
    done: allFields.filter((f) => !f.signature && resolved(cells.get(f.key)!.status)).length,
    signatures: allFields.filter((f) => f.signature).length,
  };
  const blocks = [...new Set(segments.map((s) => s.blockLabel))];

  return (
    <div className="checklist-layout">
      <aside className="cl-nav">
        <div className="cl-summary">
          <Ring value={doneCount} total={automatable.length} size={64} />
          <div>
            <b>{doneCount} of {automatable.length}</b>
            <span>required tasks done</span>
            <small>{automatable.length - doneCount} open · {signatures.length} signatures on site</small>
          </div>
        </div>
        <div className="cl-filters" role="tablist" aria-label="Filter checklist">
          {([["attention", "Needs attention"], ["all", "All fields"], ["done", "Done"], ["signatures", "Signatures"]] as const).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={filter === id} onClick={() => setFilter(id)}>
              {label}<span>{counts[id]}</span>
            </button>
          ))}
        </div>
        <nav className="cl-toc" aria-label="Checklist sections">
          {blocks.map((b) => (
            <div key={b}>
              <h4>{b}</h4>
              {segments.filter((s) => s.blockLabel === b).map((s) => {
                const req = s.fields.filter((f) => f.required && !f.signature);
                const done = req.filter((f) => resolved(cells.get(f.key)!.status)).length;
                const hot = s.fields.some((f) => cells.get(f.key)!.status === "conflict");
                return (
                  <a key={s.id} href={`#${s.id}`} className={hot ? "hot" : ""}>
                    <span>{s.name}</span>
                    <small className={req.length && done === req.length ? "complete" : ""}>{req.length ? `${done}/${req.length}` : "—"}</small>
                  </a>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>

      <div className="cl-main">
        {(filter === "attention" || filter === "all") && openFlags.length > 0 && (
          <section className="flags-panel" aria-label="Flags">
            <header><h3>Flags</h3><span>Sorted by severity · resolve them first</span></header>
            {openFlags.map((flag) => {
              const sev = flag.severity === "review" ? "warning" : flag.severity;
              const Icon = flag.severity === "critical" ? AlertOctagon : flag.severity === "review" ? AlertTriangle : Info;
              const key = `${flag.item_id}:${flag.part_id}`;
              return (
                <button key={flag.flag_id} className={"flag-row " + sev} onClick={() => fieldByKey.has(key) && onOpenField(key)}>
                  <Icon />
                  <span className="flag-text"><b>{flag.message}</b><small>{flag.kind}</small></span>
                  <ChevronRight />
                </button>
              );
            })}
          </section>
        )}

        {segments.map((s) => {
          const visible = s.fields.filter(show);
          if (!visible.length) return null;
          const req = s.fields.filter((f) => f.required && !f.signature);
          const done = req.filter((f) => resolved(cells.get(f.key)!.status)).length;
          let heading: string | undefined;
          return (
            <section key={s.id} id={s.id} className="segment">
              <header>
                <div>
                  <div className="eyebrow">{s.blockLabel}</div>
                  <h3>{s.name}</h3>
                </div>
                {req.length > 0 && <div className="seg-progress"><Bar value={done} total={req.length} /><span>{done}/{req.length}</span></div>}
              </header>
              <ul className="rows">
                {visible.map((f) => {
                  const sub = f.heading !== heading ? (heading = f.heading) : undefined;
                  const c = cells.get(f.key)!;
                  const quote = c.evidence.find((e) => e.source === "transcript" && e.quote);
                  const photoEv = c.evidence.find((e) => e.source === "media" && mediaById.has(e.media_id));
                  return (
                    <li key={f.key}>
                      {sub && <div className="row-heading">{sub}</div>}
                      <div className={"row" + (c.attention ? " attention" : "")} onClick={() => onOpenField(f.key)}>
                        <StatusIcon status={c.status} signature={f.signature} />
                        <div className="row-body">
                          <button className="row-title" onClick={(e) => { e.stopPropagation(); onOpenField(f.key); }}>
                            {fieldLabel(f)}{f.required && !f.signature && <span className="req" title="Required">*</span>}
                          </button>
                          {f.type === "Image" && f.slot && <div className="row-sub">{f.title}</div>}
                          <div className="row-value">
                            {f.signature ? <span className="muted">Signed on site by a person, never by the AI</span>
                              : c.photo ? <img className="row-thumb" src={c.photo} alt="" />
                              : null}
                            {!f.signature && (c.answer ? <span className="answer">{c.answer}</span>
                              : <span className="muted">{c.note || "Not found in uploaded sources"}</span>)}
                          </div>
                          {!f.signature && (quote || photoEv || c.source === "human") && (
                            <div className="chips">
                              {quote && (
                                <button className="chip ev" onClick={(e) => { e.stopPropagation(); onPlayAt(quote.media_id, quote.ts_s ?? 0); }}>
                                  <Play />{quote.ts_s != null ? `${stamp(quote.ts_s)} · ` : ""}{quote.speaker ? `${quote.speaker}: ` : ""}“{(quote.quote ?? "").slice(0, 44)}{(quote.quote ?? "").length > 44 ? "…" : ""}”
                                </button>
                              )}
                              {photoEv && (
                                <span className="chip ev"><Camera />{photoEv.space ? photoEv.space.replace(/_/g, " ") : "Photo"}</span>
                              )}
                              {c.source === "human" && <span className="chip human"><UserCheck />Corrected by {c.author ?? "planner"}</span>}
                            </div>
                          )}
                        </div>
                        <div className="row-side">
                          {c.source === "ai" && c.confidence !== undefined && <Confidence value={c.confidence} />}
                          <StatusPill status={c.status} signature={f.signature} />
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}

        {filter === "attention" && attentionCount === 0 && (
          <div className="all-clear"><UserCheck /><h3>Nothing left to review</h3><p>All required tasks are resolved.</p></div>
        )}
      </div>
    </div>
  );
}

type PhotoMarker = { id: string; x: number; y: number; label: string; field?: string };

function LiveRoomsTab({
  stills, splats, world, cells, onOpenField,
}: {
  stills: RemoteMedia[];
  splats: RemoteMedia[];
  world: World;
  cells: Map<string, LiveCell>;
  onOpenField: (key: string) => void;
}) {
  const groups = useMemo(() => {
    const m = new Map<string, RemoteMedia[]>();
    for (const st of stills) {
      const sp = st.space || "other";
      const list = m.get(sp) ?? [];
      list.push(st);
      m.set(sp, list);
    }
    return Array.from(m.entries());
  }, [stills]);

  const [selectedSpace, setSelectedSpace] = useState<string>(groups[0]?.[0] ?? "");
  const [idx, setIdx] = useState(0);
  const [ratio, setRatio] = useState(4 / 3);
  const hasPreparedScan = splats.some((s) => s.uri === "/worlds/active.json");
  const captureJob = splats.find((s) => (s.meta as { capture_job_id?: string })?.capture_job_id);
  const [mode, setMode] = useState<"photos" | "3d">(hasPreparedScan ? "3d" : "photos");

  useEffect(() => {
    if (!selectedSpace && groups.length) setSelectedSpace(groups[0][0]);
  }, [groups, selectedSpace]);

  const activeItems = groups.find(([sp]) => sp === selectedSpace)?.[1] ?? groups[0]?.[1] ?? [];
  const current = activeItems[idx] ?? activeItems[0];
  const markers = ((current?.meta?.markers as PhotoMarker[] | undefined) ?? []).filter(
    (m) => typeof m.x === "number" && typeof m.y === "number" && m.label,
  );

  if (!groups.length && !hasPreparedScan) {
    return (
      <div className="all-clear">
        <Images />
        <h3>No photos or video frames</h3>
        <p>This visit was processed from a transcript only. Upload photos or videos to populate spaces and photo slots.</p>
      </div>
    );
  }

  return (
    <div className="rooms-layout">
      <section className="viewer">
        <div className="stage-top">
          <div className="stage-title">
            <h2>{(selectedSpace || "Space").replace(/_/g, " ")}</h2>
            <p>{activeItems.length} classified photo(s) / frame(s){markers.length ? ` · ${markers.length} annotations` : ""}</p>
          </div>
          <div className="segmented" role="tablist">
            {hasPreparedScan && <button role="tab" aria-selected={mode === "3d"} onClick={() => setMode("3d")}><Box />3D</button>}
            <button role="tab" aria-selected={mode === "photos"} onClick={() => setMode("photos")}><Images />Photos <span>{activeItems.length}</span></button>
          </div>
        </div>
        <div className="stage-canvas">
          {mode === "3d" && hasPreparedScan ? (
            <ScanViewer world={world} />
          ) : current ? (
            <div className="photo-stage" style={{ "--photo": `url(${current.uri})` } as React.CSSProperties}>
              <div className="photo-frame" style={{ aspectRatio: ratio }}>
                <img
                  src={current.uri}
                  alt={String(current.meta?.caption ?? "")}
                  onLoad={(e) => setRatio(e.currentTarget.naturalWidth / Math.max(1, e.currentTarget.naturalHeight))}
                />
                {markers.map((m, i) => {
                  const linkedField = m.field && fieldByKey.has(m.field) ? m.field : undefined;
                  const st = linkedField ? cells.get(linkedField)?.status ?? "filled" : "filled";
                  return (
                    <button
                      key={m.id || i}
                      type="button"
                      className={"marker " + st}
                      style={{ left: `${m.x}%`, top: `${m.y}%` }}
                      onClick={() => linkedField && onOpenField(linkedField)}
                      aria-label={m.label}
                    >
                      <span className="marker-dot">{i + 1}</span>
                      <span className="marker-label">{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
        <div className="stage-bottom">
          {mode === "photos" && activeItems.length > 1 && (
            <div className="filmstrip">
              {activeItems.map((ph, i) => (
                <button key={ph.media_id} aria-selected={i === idx} onClick={() => setIdx(i)}>
                  <img src={ph.uri} alt="" />
                  <span>{String(ph.meta?.caption ?? ph.meta?.filename ?? `Image ${i + 1}`).slice(0, 40)}</span>
                </button>
              ))}
            </div>
          )}
          {captureJob && (
            <div className="stage-badges">
              <Link className="badge" href="/upload">
                <Sparkles size={13} /> 3D Echo 3 capture queued · view status <ArrowUpRight size={13} />
              </Link>
            </div>
          )}
        </div>
      </section>

      <aside className="rooms-side">
        <div className="side-card">
          <h3>Detected spaces <span>{groups.length}</span></h3>
          <div className="room-list">
            {groups.map(([sp, list]) => (
              <button key={sp} className="room-card" aria-pressed={sp === selectedSpace} onClick={() => { setSelectedSpace(sp); setIdx(0); setMode("photos"); }}>
                <img src={list[0].uri} alt="" />
                <span className="room-meta">
                  <b>{sp.replace(/_/g, " ")}</b>
                  <small>{list.length} {list.length === 1 ? "image" : "images"}</small>
                </span>
              </button>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}

function LiveRecordingTab({
  clips, transcript, seek,
}: {
  clips: RemoteMedia[];
  transcript: RemoteTranscriptSegment[];
  seek: { mediaId?: string; t: number; n: number };
}) {
  const [selectedClip, setSelectedClip] = useState<string>(clips[0]?.media_id ?? "");
  const [pendingSeek, setPendingSeek] = useState<{ mediaId: string; t: number; n: number } | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const clipIds = useMemo(() => new Set(clips.map((c) => c.media_id)), [clips]);

  useEffect(() => {
    if (!selectedClip && clips.length) setSelectedClip(clips[0].media_id);
  }, [clips, selectedClip]);

  useEffect(() => {
    if (!seek.n) return;
    if (seek.mediaId) {
      if (!clipIds.has(seek.mediaId)) return;
      setSelectedClip(seek.mediaId);
      setPendingSeek({ mediaId: seek.mediaId, t: seek.t, n: seek.n });
      return;
    }
    const fallback = clips[0]?.media_id;
    if (!fallback) return;
    setSelectedClip(fallback);
    setPendingSeek({ mediaId: fallback, t: seek.t, n: seek.n });
  }, [seek, clips, clipIds]);

  const clip = clips.find((c) => c.media_id === selectedClip) ?? clips[0];
  const isAudio = clip?.mime?.startsWith("audio/");

  useEffect(() => {
    if (!pendingSeek || !clip || clip.media_id !== pendingSeek.mediaId) return;
    const el = videoRef.current ?? audioRef.current;
    if (!el) return;
    const apply = () => {
      el.currentTime = pendingSeek.t;
      el.play().catch(() => {});
    };
    if (el.readyState >= 1) {
      apply();
    } else {
      el.addEventListener("loadedmetadata", apply, { once: true });
      return () => el.removeEventListener("loadedmetadata", apply);
    }
  }, [pendingSeek, clip]);

  function jump(mediaId: string, t: number) {
    if (!clipIds.has(mediaId)) return;
    setSelectedClip(mediaId);
    setPendingSeek({ mediaId, t, n: Date.now() });
  }

  return (
    <div className="recording-layout">
      <section className="player">
        {clips.length > 0 ? (
          <>
            {clips.length > 1 && (
              <div className="clip-tabs">
                {clips.map((c) => (
                  <button key={c.media_id} aria-selected={c.media_id === clip?.media_id} onClick={() => setSelectedClip(c.media_id)}>
                    <span><b>{String(c.meta?.filename ?? c.media_id)}</b><small>{c.mime}</small></span>
                  </button>
                ))}
              </div>
            )}
            <div className="player-stage">
              {clip && (isAudio ? (
                <audio key={clip.media_id} ref={audioRef} src={clip.uri} controls style={{ width: "100%" }} />
              ) : (
                <video key={clip.media_id} ref={videoRef} src={clip.uri} controls playsInline />
              ))}
            </div>
          </>
        ) : (
          <div className="all-clear"><Film /><h3>Transcript-only visit</h3><p>No video or audio file was uploaded for this visit.</p></div>
        )}
      </section>

      <aside className="transcript">
        <header>
          <h3>Transcript</h3>
          <span>{transcript.length} segments</span>
        </header>
        <div className="lines">
          {transcript.map((l) => {
            const playable = clipIds.has(l.media_id);
            return (
              <div key={`${l.media_id}:${l.segment_id}`} className="line">
                <span className={"avatar sm " + (l.speaker || "homeowner").toLowerCase().split(" ")[0]}>{(l.speaker || "?")[0]}</span>
                <div>
                  <div className="line-head">
                    <b>{l.speaker || "Speaker"}</b>
                    {playable ? (
                      <button className="time" onClick={() => jump(l.media_id, l.start_s)}><Play />{stamp(l.start_s)}</button>
                    ) : (
                      <time className="time">{stamp(l.start_s)}</time>
                    )}
                  </div>
                  <p>{l.text}</p>
                </div>
              </div>
            );
          })}
          {!transcript.length && <p className="empty"><Film /> No transcript segments recorded.</p>}
        </div>
      </aside>
    </div>
  );
}

function LiveFieldSheet({
  fieldKey, cell, stills, mediaById, onSave, onPlayAt, close,
}: {
  fieldKey: string;
  cell: LiveCell;
  stills: RemoteMedia[];
  mediaById: Map<string, RemoteMedia>;
  onSave: (key: string, value: unknown, status: Status) => Promise<void>;
  onPlayAt: (mediaId: string | undefined, t: number) => void;
  close: () => void;
}) {
  const f = cell.field;
  const [option, setOption] = useState(cell.option ?? "");
  const [options, setOptions] = useState<string[]>(cell.options ?? []);
  const [text, setText] = useState(f.type === "Freetext" ? cell.answer : "");
  const [photo, setPhoto] = useState(cell.photo ?? "");
  const [na, setNa] = useState(cell.status === "not_applicable");
  const [saving, setSaving] = useState(false);

  const canSave = na || (f.type === "Radio" ? !!option : f.type === "Checkbox" ? true : f.type === "Freetext" ? !!text.trim() : !!photo);

  async function submit() {
    setSaving(true);
    try {
      if (na) {
        await onSave(fieldKey, { text: "Not applicable" }, "not_applicable");
      } else if (f.type === "Radio") {
        const opt = f.options.find((o) => o.id === option);
        await onSave(fieldKey, toValue(f.itemId, { answer: opt?.text ?? "", option, status: "filled" }), opt?.text === "Not sure" ? "needs_human" : "filled");
      } else if (f.type === "Checkbox") {
        await onSave(fieldKey, toValue(f.itemId, { answer: "", options, status: "filled" }), "filled");
      } else if (f.type === "Freetext") {
        await onSave(fieldKey, toValue(f.itemId, { answer: text.trim(), status: "filled" }), "filled");
      } else {
        await onSave(fieldKey, toValue(f.itemId, { answer: "Selected still", photo, status: "filled" }), "filled");
      }
      close();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet close={close} eyebrow={<>{statusLabel[cell.status]}</>} title={fieldLabel(f)}>
      <div className="fs-status">
        <StatusPill status={cell.status} signature={f.signature} />
        {f.required && !f.signature && <span className="muted">Required task</span>}
      </div>
      {f.description && <p className="fs-desc">{f.description.replace(/\*\*/g, "")}</p>}

      {f.signature ? (
        <div className="callout"><PenLine /><div><b>Signed on site</b><p>Signatures are given on the device by a person, never by AI.</p></div></div>
      ) : (
        <>
          {cell.source === "human" && (
            <div className="answer-card human">
              <div className="answer-head"><UserCheck /> Your correction<span>{cell.author}</span></div>
              {cell.photo && <img src={cell.photo} alt="" className="answer-photo" />}
              <p className="answer-value">{cell.answer}</p>
            </div>
          )}
          {cell.ai && (
            <div className={"answer-card ai" + (cell.source === "human" ? " superseded" : "")}>
              <div className="answer-head"><Sparkles /> AI suggestion{cell.confidence !== undefined && <Confidence value={cell.confidence} />}</div>
              {cell.photo && cell.source === "ai" && <img src={cell.photo} alt="" className="answer-photo" />}
              {cell.answer && cell.source === "ai" && <p className="answer-value">{cell.answer}</p>}
              {cell.note && <p className="answer-note">{cell.note}</p>}
            </div>
          )}
          {!cell.ai && cell.source === "none" && (
            <div className="callout muted"><Eye /><div><b>Not found in recording</b><p>{cell.note || "Add it below or request from homeowner."}</p></div></div>
          )}

          {cell.evidence.length > 0 && (
            <section className="evidence">
              <h3>Evidence</h3>
              {cell.evidence.map((e: RemoteEvidenceRef, i: number) => {
                if (e.source === "transcript") {
                  return (
                    <div key={i} className="ev-card quote">
                      <span className={"avatar sm " + (e.speaker || "homeowner").toLowerCase().split(" ")[0]}>{(e.speaker || "?")[0]}</span>
                      <div>
                        <div className="ev-head">
                          <b>{e.speaker || "Transcript"}</b>
                          {e.ts_s != null && <button className="time" onClick={() => onPlayAt(e.media_id, e.ts_s!)}><Play />{stamp(e.ts_s)}</button>}
                        </div>
                        <p>“{e.quote}”</p>
                      </div>
                    </div>
                  );
                }
                const m = mediaById.get(e.media_id);
                return (
                  <div key={i} className="ev-card photo">
                    {m && <img src={m.uri} alt={e.viewpoint ?? ""} />}
                    <div>
                      <div className="ev-head"><b><Camera />{e.viewpoint || e.space || "Photo evidence"}</b></div>
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          <section className="correct">
            <h3>{cell.source === "human" ? "Change answer" : "Correct or confirm"}</h3>
            <fieldset disabled={na || saving}>
              {f.type === "Radio" && (
                <div className="option-grid">
                  {f.options.map((o) => (
                    <label key={o.id} className={"option" + (option === o.id ? " on" : "")}>
                      <input type="radio" name="opt" checked={option === o.id} onChange={() => setOption(o.id)} />
                      {o.text}
                    </label>
                  ))}
                </div>
              )}
              {f.type === "Checkbox" && (
                <div className="option-grid">
                  {f.options.map((o) => (
                    <label key={o.id} className={"option check" + (options.includes(o.id) ? " on" : "")}>
                      <input type="checkbox" checked={options.includes(o.id)}
                        onChange={(e) => setOptions((v) => e.target.checked ? [...v, o.id] : v.filter((x) => x !== o.id))} />
                      {o.text}
                    </label>
                  ))}
                </div>
              )}
              {f.type === "Freetext" && (
                <textarea className="input" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Type the answer" />
              )}
              {f.type === "Image" && (
                <div className="still-grid">
                  {stills.map((s) => (
                    <button type="button" key={s.media_id} className={photo === s.uri ? "on" : ""} onClick={() => setPhoto(s.uri)}>
                      <img src={s.uri} alt={String(s.meta?.caption ?? "")} />
                    </button>
                  ))}
                  {!stills.length && <p className="hint"><Upload size={13} /> No uploaded photos available in this visit.</p>}
                </div>
              )}
            </fieldset>
            <label className="na-toggle"><input type="checkbox" checked={na} onChange={(e) => setNa(e.target.checked)} /> Not applicable for this property</label>
            <div className="fs-actions">
              <button className="btn primary" disabled={!canSave || saving} onClick={submit}>
                {saving ? <Loader2 className="spin" /> : <Check />}Save to ClickHouse
              </button>
            </div>
          </section>
        </>
      )}
    </Sheet>
  );
}
