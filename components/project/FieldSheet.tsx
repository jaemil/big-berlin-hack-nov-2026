"use client";
import { useState } from "react";
import { RiErrorWarningLine as AlertTriangle, RiCameraLine as Camera, RiCheckLine as Check, RiEyeLine as Eye, RiMapPinLine as MapPin, RiQuillPenLine as PenLine, RiPlayFill as Play, RiSurveyLine as Sparkles, RiUploadLine as Upload, RiUserFollowLine as UserCheck } from "@remixicon/react";
import { fieldByKey, fieldLabel, segmentOf, type Status } from "../../lib/checklist";
import { rooms as fixtureRooms, roomName, stamp, type Evidence, type Room } from "../../lib/demo";
import type { Review } from "../useReview";
import { Confidence, Sheet, StatusPill } from "../ui";
import type { Nav } from "./Project";

export default function FieldSheet({ fieldKey, rooms = fixtureRooms, review, nav, close }: { fieldKey: string; rooms?: Room[]; review: Review; nav: Nav; close: () => void }) {
  const f = fieldByKey.get(fieldKey)!;
  const seg = segmentOf.get(fieldKey)!;
  const c = review.get(fieldKey);
  const ai = c.ai;

  const [option, setOption] = useState(c.option ?? "");
  const [options, setOptions] = useState<string[]>(c.options ?? []);
  const [text, setText] = useState(c.source !== "none" && f.type === "Freetext" ? c.answer ?? "" : "");
  const [photo, setPhoto] = useState(c.photo ?? "");
  const [file, setFile] = useState<File>();
  const [na, setNa] = useState(c.status === "not_applicable");

  const canSave = na || (f.type === "Radio" ? !!option : f.type === "Checkbox" ? true : f.type === "Freetext" ? !!text.trim() : !!(photo || file));

  function save(status: Status = "filled") {
    if (na) return review.correct(fieldKey, { answer: "Not applicable", status: "not_applicable" }), close();
    const opt = f.options.find((o) => o.id === option);
    if (f.type === "Radio") review.correct(fieldKey, { answer: opt!.text, option, status: opt?.text === "Not sure" ? "needs_human" : status });
    else if (f.type === "Checkbox") review.correct(fieldKey, { answer: `${options.length} of ${f.options.length} ticked`, options, status });
    else if (f.type === "Freetext") review.correct(fieldKey, { answer: text.trim(), status });
    else review.correct(fieldKey, { answer: file?.name ?? "Visit still", photo: file ? undefined : photo, status }, file);
    close();
  }

  const stills = rooms.flatMap((r) => r.photos.map((p) => ({ ...p, room: r.id })));

  return (
    <Sheet close={close} eyebrow={<>{seg.blockLabel} · {seg.name}</>} title={fieldLabel(f)}>
      <div className="fs-status">
        <StatusPill status={c.status} signature={f.signature} />
        {f.required && !f.signature && <span className="muted">Required task</span>}
        {f.type === "Image" && f.slot && <span className="muted">Photo slot of “{f.title}”</span>}
      </div>
      {f.description && <p className="fs-desc">{f.description.replace(/\*\*/g, "")}</p>}

      {f.signature ? (
        <div className="callout"><PenLine /><div><b>Signed on site</b><p>Signatures are given on the device by the consultant or the customer. Plenum never signs on anyone's behalf.</p></div></div>
      ) : (
        <>
          {c.source === "human" && (
            <div className="answer-card human">
              <div className="answer-head"><UserCheck /> {c.author === "Customer" ? "Sent by the customer" : "Your correction"}<span>{c.author}{c.at ? ` · ${new Date(c.at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}</span></div>
              {c.photo && <img src={c.photo} alt="" className="answer-photo" />}
              <p className="answer-value">{c.answer}</p>
              <small>Human corrections always win, also over later AI reruns.</small>
            </div>
          )}
          {c.status === "conflict" && (
            <div className="callout conflict"><AlertTriangle /><div><b>What was said and what was seen disagree</b><p>Check the quote and the photos below, then confirm the right answer.</p></div></div>
          )}
          {ai && (
            <div className={"answer-card ai" + (c.source === "human" ? " superseded" : "")}>
              <div className="answer-head"><Sparkles /> {c.source === "human" ? "Original AI suggestion" : "AI suggestion"}{ai.confidence !== undefined && <Confidence value={ai.confidence} />}</div>
              {ai.photo && <img src={ai.photo} alt="" className="answer-photo" />}
              {ai.answer && <p className="answer-value">{ai.answer}</p>}
              {ai.note && <p className="answer-note">{ai.note}</p>}
            </div>
          )}
          {!ai && c.source === "none" && <div className="callout muted"><Eye /><div><b>Nothing in the recording</b><p>Neither said nor seen during the visit. Add it here or ask the homeowner.</p></div></div>}

          {ai?.evidence?.length ? (
            <section className="evidence">
              <h3>Evidence</h3>
              {ai.evidence.map((e, i) => <EvidenceCard key={i} e={e} nav={nav} />)}
            </section>
          ) : null}

          <section className="correct">
            <h3>{c.source === "human" ? "Change answer" : "Correct or confirm"}</h3>
            <fieldset disabled={na}>
              {f.type === "Radio" && (
                <div className="option-grid" role="radiogroup" aria-label={fieldLabel(f)}>
                  {f.options.map((o) => (
                    <label key={o.id} className={"option" + (option === o.id ? " on" : "")}>
                      <input type="radio" name="opt" checked={option === o.id} onChange={() => setOption(o.id)} />
                      {o.text}{ai?.option === o.id && <span className="ai-tag">AI</span>}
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
                <textarea className="input" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={ai?.answer ?? "Type the answer"} aria-label="Answer" />
              )}
              {f.type === "Image" && (
                <>
                  <p className="hint">Pick a still from the visit or upload a photo.</p>
                  <div className="still-grid">
                    {stills.map((s) => (
                      <button type="button" key={s.src} className={photo === s.src && !file ? "on" : ""} onClick={() => { setPhoto(s.src); setFile(undefined); }} title={`${roomName(s.room)} · ${s.caption}`}>
                        <img src={s.src} alt={s.caption} />
                      </button>
                    ))}
                  </div>
                  <label className="upload-btn">
                    <Upload />{file ? file.name : "Upload photo"}
                    <input type="file" accept="image/*" onChange={(e) => { const x = e.target.files?.[0]; if (x?.type.startsWith("image/")) setFile(x); }} />
                  </label>
                  {file && <small className="hint">Uploaded photos stay in this tab until refresh; the file name is saved.</small>}
                </>
              )}
            </fieldset>
            <label className="na-toggle"><input type="checkbox" checked={na} onChange={(e) => setNa(e.target.checked)} /> Not applicable for this property</label>
            <div className="fs-actions">
              <button className="btn primary" disabled={!canSave} onClick={() => save()}><Check />Save answer</button>
              {ai && c.source === "ai" && c.status !== "filled" && (ai.option || ai.answer || ai.photo) && (
                <button className="btn" onClick={() => {
                  review.correct(fieldKey, { answer: ai.answer ?? "Visit still", option: ai.option, options: ai.options, photo: ai.photo, status: "filled" });
                  close();
                }}>Accept AI answer</button>
              )}
            </div>
            <small className="hint">{review.online ? "Saved to ClickHouse as a new version; the AI suggestion is kept." : "Saved in this browser; the AI suggestion is kept."}</small>
          </section>
        </>
      )}
    </Sheet>
  );
}

function EvidenceCard({ e, nav }: { e: Evidence; nav: Nav }) {
  if (e.kind === "quote")
    return (
      <div className="ev-card quote">
        <span className={"avatar sm " + e.speaker.toLowerCase()}>{e.speaker[0]}</span>
        <div>
          <div className="ev-head"><b>{e.speaker}</b><button className="time" onClick={() => nav.playAt(e.clip, e.t)}><Play />{stamp(e.t)}</button></div>
          <p>“{e.text}”</p>
        </div>
      </div>
    );
  if (e.kind === "seen")
    return (
      <div className="ev-card seen">
        <span className="avatar sm ai"><Eye /></span>
        <div>
          <div className="ev-head"><b>Seen in video</b><button className="time" onClick={() => nav.playAt(e.clip, e.t)}><Play />{stamp(e.t)}</button></div>
          <p>{e.text}</p>
        </div>
      </div>
    );
  return (
    <div className="ev-card photo">
      <img src={e.src} alt={e.caption} />
      <div>
        <div className="ev-head"><b><Camera />{e.caption}</b></div>
        <button className="link" onClick={() => nav.showInRoom(e.room, e.marker)}><MapPin />Show in {roomName(e.room)}</button>
      </div>
    </div>
  );
}
