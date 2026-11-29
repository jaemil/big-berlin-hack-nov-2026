"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, AudioLines, Eye, Film, Sparkles } from "lucide-react";
import { clips, clipById, roomName, stamp, suggestions, type Clip, type ClipId, type Speaker } from "../../lib/demo";
import { fieldByKey, fieldLabel } from "../../lib/checklist";
import type { Review } from "../useReview";
import { StatusIcon } from "../ui";
import type { Nav } from "./Project";

// Fields whose evidence points at this moment of a clip.
function linked(clip: ClipId, t: number, kind: "line" | "scene") {
  const evKind = kind === "line" ? "quote" : "seen";
  return Object.entries(suggestions)
    .filter(([, s]) => s.evidence?.some((e) => e.kind === evKind && e.clip === clip && Math.abs(e.t - t) < 0.6))
    .map(([key]) => key);
}

export default function RecordingView({ seek, review, nav }: { seek: { clip: ClipId; t: number; n: number }; review: Review; nav: Nav }) {
  const [clipId, setClip] = useState<ClipId>(seek.clip);
  const [time, setTime] = useState(0);
  const video = useRef<HTMLMediaElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const clip = clipById[clipId];

  useEffect(() => {
    setClip(seek.clip);
    if (!seek.n) return;
    const go = () => {
      const v = video.current;
      if (!v) return;
      v.currentTime = seek.t;
      v.play().catch(() => {});
    };
    const id = setTimeout(go, 60);
    return () => clearTimeout(id);
  }, [seek]);

  const entries = useMemo(() => [
    ...clip.lines.map((l) => ({ kind: "line" as const, t: l.t, end: l.end, speaker: l.speaker, text: l.text, detects: l.detects })),
    ...clip.scenes.map((s) => ({ kind: "scene" as const, t: s.t, end: s.t + 1.5, speaker: undefined, text: s.text, detects: undefined })),
  ].sort((a, b) => a.t - b.t), [clip]);
  const active = entries.findLastIndex((e) => e.t <= time + 0.05);
  const markers = useMemo(() => entries.filter((e, i) => linked(clip.id, e.t, e.kind).length && entries.findIndex((x) => x.t === e.t) === i), [entries, clip.id]);

  useEffect(() => {
    list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active]);

  function jump(t: number) {
    const v = video.current;
    if (!v) return;
    v.currentTime = t;
    v.play().catch(() => {});
  }

  return (
    <div className="recording-layout">
      <section className="player">
        <div className="clip-tabs" role="tablist" aria-label="Clips">
          {clips.map((c) => (
            <button key={c.id} role="tab" aria-selected={c.id === clipId} onClick={() => { setClip(c.id); setTime(0); }}>
              {c.audio ? <i className="tab-audio"><AudioLines /></i> : <img src={c.poster} alt="" />}
              <span><b>{c.title}</b><small>{stamp(c.duration)} · {c.device}{c.room ? ` · ${roomName(c.room)}` : ""}</small></span>
            </button>
          ))}
        </div>
        <div className="player-stage">
          {clip.audio ? (
            <AudioStage clip={clip} time={time} jump={jump}>
              <audio key={clip.id} ref={(el) => { video.current = el; }} src={clip.src} controls preload="metadata"
                onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)} />
            </AudioStage>
          ) : (
            <video key={clip.id} ref={(el) => { video.current = el; }} src={clip.src} poster={clip.poster} controls playsInline
              onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)} />
          )}
        </div>
        <div className="timeline" aria-label="Evidence on the timeline">
          <div className="timeline-track">
            <i className="timeline-fill" style={{ width: `${(time / clip.duration) * 100}%` }} />
            {markers.map((m, i) => (
              <button key={i} className="tl-marker" style={{ left: `${(m.t / clip.duration) * 100}%` }}
                onClick={() => jump(m.t)} title={`${stamp(m.t)} · ${m.text}`} aria-label={`Jump to ${stamp(m.t)}`} />
            ))}
          </div>
          <div className="timeline-legend"><span><i />Evidence used in the checklist</span><span>{stamp(time)} / {stamp(clip.duration)}</span></div>
        </div>
      </section>

      <aside className="transcript">
        <header>
          <h3>Transcript</h3>
          <span>{clip.audio ? "Reonic meeting transcript · speakers by Gemini" : clip.lines.length ? "Gradium speech-to-text · speakers by Gemini" : "No speech · scene notes by Gemini"}</span>
        </header>
        <div className="lines" ref={list}>
          {entries.map((e, i) => {
            const keys = linked(clip.id, e.t, e.kind);
            return (
              <div key={i} data-i={i} className={"line " + e.kind + (i === active ? " active" : "")}>
                <span className={"avatar sm " + (e.speaker?.toLowerCase() ?? "ai")}>{e.speaker ? e.speaker[0] : <Eye />}</span>
                <div>
                  <div className="line-head">
                    <b>{e.speaker ?? "Scene"}</b>
                    <button className="time" onClick={() => jump(e.t)}>{stamp(e.t)}</button>
                  </div>
                  <p>{e.text}</p>
                  {e.detects && (
                    <button className="detect-chip" onClick={() => nav.showResult()}>
                      <Sparkles /><span><b>Heat pump detected</b> · {e.detects}</span><span className="go">Show in 3D <ArrowUpRight /></span>
                    </button>
                  )}
                  {keys.length > 0 && (
                    <div className="chips">
                      {keys.map((k) => {
                        const f = fieldByKey.get(k)!;
                        return (
                          <button key={k} className="chip link-chip" onClick={() => nav.openField(k)}>
                            <StatusIcon status={review.get(k).status} />{fieldLabel(f)}<ArrowUpRight />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          {!entries.length && <p className="empty"><Film /> No transcript for this clip.</p>}
        </div>
      </aside>
    </div>
  );
}

// An audio-only recording has no picture: show who speaks when, and the line being said.
function AudioStage({ clip, time, jump, children }: { clip: Clip; time: number; jump: (t: number) => void; children: React.ReactNode }) {
  const current = clip.lines.findLast((l) => l.t <= time + 0.05);
  const speaking = current && time <= current.end + 0.4 ? current : undefined;
  const lanes: Speaker[] = ["Consultant", "Homeowner"];
  const pct = (t: number) => `${(t / clip.duration) * 100}%`;
  return (
    <div className="audio-stage">
      <div className="audio-head"><AudioLines /><span>Audio only · {clip.device.replace(/ · audio only$/i, "")} on the table</span></div>
      <p className={"audio-caption" + (speaking ? "" : " idle")}>
        {speaking ? <><b className={speaking.speaker.toLowerCase()}>{speaking.speaker}</b>{speaking.text}</> : time > 0 ? "…" : `${clip.lines.length} lines · ${stamp(clip.duration)}`}
      </p>
      <div className="audio-lanes">
        {lanes.map((sp) => (
          <div key={sp} className="audio-lane">
            <span className={"lane-label " + sp.toLowerCase()}>{sp}</span>
            <div className="lane-track" onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              jump(((e.clientX - r.left) / r.width) * clip.duration);
            }}>
              {clip.lines.filter((l) => l.speaker === sp).map((l) => (
                <i key={l.t} className={sp.toLowerCase() + (l === speaking ? " on" : "")} style={{ left: pct(l.t), width: pct(Math.max(l.end - l.t, 1)) }} />
              ))}
              <span className="lane-head" style={{ left: pct(time) }} />
            </div>
          </div>
        ))}
      </div>
      {children}
    </div>
  );
}
