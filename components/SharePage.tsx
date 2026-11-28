"use client";
import { useMemo, useState } from "react";
import { Camera, Check, MessageCircle, Phone, Quote, Send, Sparkles } from "lucide-react";
import ScanViewer from "./ScanViewer";
import type { World } from "../lib/world";
import { clipById, flags, projects, resultPlacement } from "../lib/demo";
import { useSaved } from "./Shared";
import { useReview } from "./useReview";

/** `asks`: flag ids from the link; undefined shows every open request. */
export default function SharePage({ world, withResult, asks: askIds }: { world: World; withResult: boolean; asks?: string[] }) {
  const project = projects[0];
  const placement = useMemo(() => resultPlacement(world), [world]);
  const review = useReview();
  const [after, setAfter] = useState(withResult);
  const [sent, setSent] = useSaved<Record<string, string>>("plenum:share-answers:v1", {});
  const lines = clipById.visit.lines;
  const asks = (askIds ? flags.filter((f) => askIds.includes(f.id)) : review.openFlags).filter((f) => f.ask);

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
              <h3>What we still need from you <span>{asks.filter((f) => sent[f.id]).length}/{asks.length}</span></h3>
              <ul className="asks">
                {asks.map((f) => (
                  <li key={f.id} className={sent[f.id] ? "done" : ""}>
                    <span className="ask-icon">{sent[f.id] ? <Check /> : f.ask!.startsWith("A photo") ? <Camera /> : <MessageCircle />}</span>
                    <span className="ask-text">{f.ask}{sent[f.id] && <small>Sent: {sent[f.id]}</small>}</span>
                    {!sent[f.id] && (f.ask!.startsWith("A photo") ? (
                      <label className="btn">
                        <Camera />Add photo
                        <input type="file" accept="image/*" hidden onChange={(e) => { const x = e.target.files?.[0]; if (x) setSent((v) => ({ ...v, [f.id]: x.name })); }} />
                      </label>
                    ) : (
                      <form className="ask-form" onSubmit={(e) => {
                        e.preventDefault();
                        const value = new FormData(e.currentTarget).get("a")?.toString().trim();
                        if (value) setSent((v) => ({ ...v, [f.id]: value }));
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
