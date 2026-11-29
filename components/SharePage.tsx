"use client";
import { useMemo, useState } from "react";
import { RiCameraLine as Camera, RiCheckLine as Check, RiChat3Line as MessageCircle, RiSmartphoneLine as Phone, RiDoubleQuotesL as Quote, RiSendPlaneLine as Send, RiSurveyLine as Sparkles } from "@remixicon/react";
import ScanViewer from "./ScanViewer";
import type { World } from "../lib/world";
import { clipById, flags, projects, resultPlacement, type Flag } from "../lib/demo";
import { useSaved } from "./Shared";
import { useReview } from "./useReview";

/** Shrinks a customer photo to a data URL small enough to keep with the answer. */
async function shrink(file: File, max = 900): Promise<string> {
  const img = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * k);
  canvas.height = Math.round(img.height * k);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.8);
}

/** `asks`: flag ids from the link; undefined shows every open request. */
export default function SharePage({ world, withResult, asks: askIds }: { world: World; withResult: boolean; asks?: string[] }) {
  const project = projects[0];
  const placement = useMemo(() => resultPlacement(world), [world]);
  const review = useReview();
  const [after, setAfter] = useState(withResult);
  const [sent, setSent] = useSaved<Record<string, string>>("plenum:share-answers:v1", {});
  const lines = clipById.visit.lines;
  const asks = (askIds ? flags.filter((f) => askIds.includes(f.id)) : review.openFlags).filter((f) => f.ask);

  // Answered here, or already filled in the checklist (e.g. sent from another device).
  const done = (f: Flag) => sent[f.id] ?? (review.flagOpen(f) ? undefined : review.get(f.fields[0]).answer ?? "Received");

  // An answer fills the flag's field in the project checklist, so the planner sees it without a second visit.
  async function answer(flag: Flag, value: string | File) {
    const key = flag.fields[0];
    if (typeof value === "string") review.correct(key, { answer: value, status: "filled" }, undefined, "Customer");
    else review.correct(key, { answer: value.name, photo: await shrink(value), status: "filled" }, undefined, "Customer");
    setSent((v) => ({ ...v, [flag.id]: typeof value === "string" ? value : value.name }));
  }

  return (
    <div className="share">
      <header className="share-bar">
        <div className="share-brand"><img src="/plenum.svg" width="24" height="26" alt="" /><b>Plenum</b></div>
        <div className="share-for">Heat pump plan for <b>{project.customer}</b> · {project.address}</div>
        <a className="share-contact" href="tel:+4930000000"><span className="avatar sm consultant">H</span><span><b>M. Hopf</b><small>Your consultant</small></span><Phone /></a>
      </header>

      <main className="share-main">
        <section className="share-stage">
          <ScanViewer world={world} placement={withResult ? placement : undefined} showResult={after} minimap={false} />
          {withResult && placement && (
            <div className="segmented share-toggle" role="tablist" aria-label="Before and after">
              <button role="tab" aria-selected={!after} onClick={() => setAfter(false)}>Today</button>
              <button role="tab" aria-selected={after} onClick={() => setAfter(true)}><Sparkles />With heat pump</button>
            </div>
          )}
          <span className="badge share-note">Spatial impression · not to scale</span>
        </section>

        <aside className="share-side">
          <div className="card">
            <div className="eyebrow"><Sparkles /> Your plan</div>
            <h1>Your heat pump goes in the corner you picked</h1>
            <p className="lede">The indoor unit hangs on the wall, the hot-water cylinder stands next to it in the back-right corner of the technical room. Drag to look around.</p>
            <blockquote className="share-quote">
              <Quote />
              <p>“{lines[5].text}”</p>
              <small>You, during the visit</small>
              <p>“{lines[6].text.split(". ")[0]}.”</p>
              <small>M. Hopf</small>
            </blockquote>
            <dl className="specs">
              <div><dt>Heat pump</dt><dd>Air-to-water, 9 kW</dd></div>
              <div><dt>Indoor unit</dt><dd>Wall-mounted, ≈ 40 × 81 × 32 cm</dd></div>
              <div><dt>Hot-water cylinder</dt><dd>Floor-standing, ≈ 1.9 m high</dd></div>
              <div><dt>Space needed</dt><dd>≈ 1.7 × 1.0 m incl. service clearance</dd></div>
            </dl>
          </div>

          {asks.length > 0 && (
            <div className="card">
              <h3>What we still need from you <span>{asks.filter(done).length}/{asks.length}</span></h3>
              <ul className="asks">
                {asks.map((f) => (
                  <li key={f.id} className={done(f) ? "done" : ""}>
                    <span className="ask-icon">{done(f) ? <Check /> : f.ask!.startsWith("A photo") ? <Camera /> : <MessageCircle />}</span>
                    <span className="ask-text">{f.ask}{done(f) && <small>Sent: {done(f)}</small>}</span>
                    {!done(f) && (f.ask!.startsWith("A photo") ? (
                      <label className="btn">
                        <Camera />Add photo
                        <input type="file" accept="image/*" hidden onChange={(e) => { const x = e.target.files?.[0]; if (x) answer(f, x); }} />
                      </label>
                    ) : (
                      <form className="ask-form" onSubmit={(e) => {
                        e.preventDefault();
                        const value = new FormData(e.currentTarget).get("a")?.toString().trim();
                        if (value) answer(f, value);
                      }}>
                        <input className="input" name="a" placeholder="Your answer" aria-label={f.ask} />
                        <button className="btn" aria-label="Send"><Send /></button>
                      </form>
                    ))}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="share-foot">Prepared with Plenum from your site visit on {project.visit}. 3D models: “Binnenunit warmtepomp” and “DS500-18 Cylinder”, CC BY (<a href="/models/CREDITS.md">credits</a>).</p>
        </aside>
      </main>
    </div>
  );
}
