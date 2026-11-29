"use client";
import { useMemo, useState } from "react";
import { RiAlarmWarningLine as AlertOctagon, RiErrorWarningLine as AlertTriangle, RiCameraLine as Camera, RiArrowRightSLine as ChevronRight, RiInformationLine as Info, RiPlayFill as Play, RiUserFollowLine as UserCheck } from "@remixicon/react";
import { fieldLabel, resolved, segments, type Field } from "../../lib/checklist";
import { inScope, roomName, stamp, type Flag } from "../../lib/demo";

const scoped = segments.filter(inScope);
const outside = segments.filter((s) => !inScope(s));
import type { Current, Review } from "../useReview";
import { Bar, Confidence, Ring, StatusIcon, StatusPill } from "../ui";
import type { Nav } from "./Project";

type Filter = "attention" | "all" | "done" | "signatures";

export default function ChecklistView({ review, nav }: { review: Review; nav: Nav }) {
  const [filter, setFilter] = useState<Filter>("attention");
  const show = (f: Field) => {
    const c = review.get(f.key);
    if (filter === "attention") return c.attention;
    if (filter === "done") return !f.signature && resolved(c.status);
    if (filter === "signatures") return f.signature;
    return true;
  };
  const counts = useMemo(() => ({
    attention: review.attention.length,
    all: scoped.reduce((n, s) => n + s.fields.length, 0),
    done: scoped.flatMap((s) => s.fields).filter((f) => !f.signature && resolved(review.get(f.key).status)).length,
    signatures: scoped.flatMap((s) => s.fields).filter((f) => f.signature).length,
  }), [review]);
  const blocks = [...new Set(scoped.map((s) => s.blockLabel))];

  return (
    <div className="checklist-layout">
      <aside className="cl-nav">
        <div className="cl-summary">
          <Ring value={review.done} total={review.total} size={64} />
          <div>
            <b>{review.done} of {review.total}</b>
            <span>required tasks done</span>
            <small>{review.total - review.done} open · {review.signatures} signatures on site</small>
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
              {scoped.filter((s) => s.blockLabel === b).map((s) => {
                const req = s.fields.filter((f) => f.required && !f.signature);
                const done = req.filter((f) => resolved(review.get(f.key).status)).length;
                const hot = s.fields.some((f) => review.get(f.key).status === "conflict");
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
        {(filter === "attention" || filter === "all") && review.openFlags.length > 0 && (
          <section className="flags-panel" aria-label="Flags">
            <header><h3>Flags</h3><span>Sorted by severity · resolve them first</span></header>
            {review.openFlags.map((flag) => <FlagRow key={flag.id} flag={flag} review={review} nav={nav} />)}
          </section>
        )}

        {scoped.map((s) => {
          const visible = s.fields.filter(show);
          if (!visible.length) return null;
          const req = s.fields.filter((f) => f.required && !f.signature);
          const done = req.filter((f) => resolved(review.get(f.key).status)).length;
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
                  return (
                    <li key={f.key}>
                      {sub && <div className="row-heading">{sub}</div>}
                      <Row f={f} c={review.get(f.key)} nav={nav} />
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        {filter === "all" && (
          <details className="out-scope">
            <summary>Not part of this heat pump project · {outside.length} sections</summary>
            <p>{outside.map((s) => `${s.blockLabel} · ${s.name}`).join(", ")}. They stay empty and don't count towards progress.</p>
          </details>
        )}
        {filter === "attention" && review.attention.length === 0 && (
          <div className="all-clear"><UserCheck /><h3>Nothing left to review</h3><p>All required tasks are resolved. Signatures are collected on site.</p></div>
        )}
      </div>
    </div>
  );
}

function FlagRow({ flag, review, nav }: { flag: Flag; review: Review; nav: Nav }) {
  const Icon = flag.severity === "critical" ? AlertOctagon : flag.severity === "warning" ? AlertTriangle : Info;
  const open = flag.fields.filter((k) => !resolved(review.get(k).status)).length;
  return (
    <button className={"flag-row " + flag.severity} onClick={() => nav.openField(flag.fields.find((k) => !resolved(review.get(k).status)) ?? flag.fields[0])}>
      <Icon />
      <span className="flag-text"><b>{flag.title}</b><small>{flag.detail}</small></span>
      {flag.cost && <span className="flag-cost">{flag.cost}</span>}
      <span className="flag-meta">{open} {open === 1 ? "field" : "fields"}{flag.room ? ` · ${roomName(flag.room)}` : ""}</span>
      <ChevronRight />
    </button>
  );
}

function Row({ f, c, nav }: { f: Field; c: Current; nav: Nav }) {
  const optional = !f.required && c.source === "none";
  const quote = c.ai?.evidence?.find((e) => e.kind === "quote");
  const photoEv = c.ai?.evidence?.find((e) => e.kind === "photo");
  const value = f.type === "Checkbox" && c.options ? `${c.options.length} of ${f.options.length} ticked`
    : f.type === "Image" && c.photo ? (c.source === "human" ? c.answer : photoEv?.kind === "photo" ? photoEv.caption : "Still from the visit")
    : c.answer;
  return (
    <div className={"row" + (optional ? " optional" : "") + (c.attention ? " attention" : "")}
      onClick={() => nav.openField(f.key)}>
      <StatusIcon status={c.status} signature={f.signature} />
      <div className="row-body">
        <button className="row-title" onClick={(e) => { e.stopPropagation(); nav.openField(f.key); }}>
          {fieldLabel(f)}{f.required && !f.signature && <span className="req" title="Required">*</span>}
        </button>
        {f.type === "Image" && f.slot && <div className="row-sub">{f.title}</div>}
        <div className="row-value">
          {f.signature ? <span className="muted">Signed on site by a person, never by the AI</span>
            : c.photo ? <img className="row-thumb" src={c.photo} alt="" />
            : null}
          {!f.signature && (value ? <span className="answer">{value}</span>
            : <span className="muted">{optional ? "Optional · not recorded" : c.ai?.note ?? "Not found in the recording"}</span>)}
        </div>
        {!f.signature && (quote || photoEv || c.source === "human") && (
          <div className="chips">
            {quote?.kind === "quote" && (
              <button className="chip ev" onClick={(e) => { e.stopPropagation(); nav.playAt(quote.clip, quote.t); }}>
                <Play />{stamp(quote.t)} · {quote.speaker}: “{quote.text.length > 42 ? quote.text.slice(0, 40) + "…" : quote.text}”
              </button>
            )}
            {photoEv?.kind === "photo" && (
              <button className="chip ev" onClick={(e) => { e.stopPropagation(); nav.showInRoom(photoEv.room, photoEv.marker); }}>
                <Camera />{roomName(photoEv.room)}
              </button>
            )}
            {c.source === "human" && <span className="chip human"><UserCheck />Corrected by {c.author ?? "planner"}</span>}
          </div>
        )}
      </div>
      <div className="row-side">
        {c.source === "ai" && c.ai?.confidence !== undefined && <Confidence value={c.ai.confidence} />}
        <StatusPill status={c.status} signature={f.signature} />
      </div>
    </div>
  );
}
