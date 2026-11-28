"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronRight, Loader2, Plus, Search, Sparkles } from "lucide-react";
import { projects, stageLabel, type Project, type Stage } from "../lib/demo";
import { listVisits, VISIT_ID, type RemoteVisit } from "../lib/backend";
import { useReview } from "./useReview";
import { useRuns } from "./runs";
import { Bar } from "./ui";

const tabs: { id: Stage | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "review", label: "Needs review" },
  { id: "processing", label: "Processing" },
  { id: "scheduled", label: "Scheduled" },
  { id: "ready", label: "Ready" },
];

export default function ProjectsOverview() {
  const review = useReview();
  const [runs] = useRuns();
  const [remoteVisits, setRemoteVisits] = useState<RemoteVisit[]>([]);
  const [tab, setTab] = useState<Stage | "all">("all");
  const [query, setQuery] = useState("");

  useEffect(() => {
    listVisits().then(setRemoteVisits, () => {});
  }, []);

  const all: Project[] = useMemo(() => {
    const remoteById = new Map(remoteVisits.map((v) => [v.visit_id, v]));
    const seen = new Set<string>();
    const fromRuns: Project[] = runs.filter((r) => Boolean(r.visitId)).map((r) => {
      const id = r.visitId!;
      seen.add(id);
      const remote = remoteById.get(id);
      const isProcessing = remote ? remote.status === "processing" || remote.status === "created" : !r.finished;
      return {
        id, customer: r.customer || "Site visit", address: remote?.address || r.address || "Address from recording", city: "",
        products: r.products, stage: isProcessing ? "processing" : "review",
        visit: new Date(remote?.created_at ?? r.started).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
        consultant: "You", thumb: r.thumb ?? "/rooms/utility/overview.webp", rooms: isProcessing ? 0 : 2, progress: isProcessing ? 40 : 100,
      };
    });
    const fromBackend: Project[] = remoteVisits
      .filter((v) => v.visit_id !== VISIT_ID && !seen.has(v.visit_id))
      .map((v) => ({
        id: v.visit_id,
        customer: "Site visit",
        address: v.address,
        city: "",
        products: ["PV", "Heat pump"],
        stage: v.status === "processing" || v.status === "created" ? "processing" : "review",
        visit: new Date(v.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }),
        consultant: "Agent",
        thumb: "/rooms/utility/overview.webp",
        rooms: 0,
      }));
    return [...fromRuns, ...fromBackend, ...projects].map((p) =>
      p.demo ? { ...p, done: review.done, total: review.total, flags: review.openFlags.length, stage: review.ready ? "ready" : "review" } : p,
    );
  }, [runs, remoteVisits, review.done, review.total, review.openFlags.length, review.ready]);

  const visible = all.filter((p) => (tab === "all" || p.stage === tab) &&
    `${p.customer} ${p.address} ${p.city}`.toLowerCase().includes(query.trim().toLowerCase()));
  const count = (s: Stage) => all.filter((p) => p.stage === s).length;
  const openFlags = all.reduce((n, p) => n + (p.flags ?? 0), 0);

  return (
    <main className="page">
      <header className="page-head">
        <div>
          <div className="eyebrow">Workspace · Berlin team</div>
          <h1>Projects</h1>
          <p className="lede">Every site visit, turned into a Reonic checklist with evidence.</p>
        </div>
        <div className="page-actions">
          <label className="search">
            <Search />
            <input placeholder="Search customer or address" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search projects" />
          </label>
          <Link className="btn primary" href="/agent"><Plus /> New site visit</Link>
        </div>
      </header>

      <section className="stats" aria-label="Summary">
        <Stat label="Needs review" value={count("review")} tone="review" hint="Checklists waiting for a planner" />
        <Stat label="Agent processing" value={count("processing")} tone="processing" hint="Recordings being analysed" />
        <Stat label="Ready for planning" value={count("ready")} tone="ready" hint="All required tasks resolved" />
        <Stat label="Open flags" value={openFlags} tone="flag" hint="Conflicts and gaps across projects" />
      </section>

      <div className="table-card">
        <div className="table-toolbar">
          <div className="tabs" role="tablist" aria-label="Filter by stage">
            {tabs.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
                {t.label}<span>{t.id === "all" ? all.length : count(t.id)}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="ptable" role="table" aria-label="Projects">
          <div className="ptable-row head" role="row">
            <span role="columnheader">Customer</span>
            <span role="columnheader">Products</span>
            <span role="columnheader">Stage</span>
            <span role="columnheader">Checklist</span>
            <span role="columnheader">Flags</span>
            <span role="columnheader">Rooms</span>
            <span role="columnheader">Visit</span>
            <span aria-hidden />
          </div>
          {visible.map((p) => <Row key={p.id} p={p} run={runs.some((r) => r.id === p.id)} />)}
          {!visible.length && <p className="empty">No projects match.</p>}
        </div>
      </div>
    </main>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: number; hint: string; tone: string }) {
  return (
    <div className={"stat " + tone}>
      <span className="stat-label"><i />{label}</span>
      <b>{value}</b>
      <small>{hint}</small>
    </div>
  );
}

function Row({ p, run }: { p: Project; run: boolean }) {
  const href = p.stage === "processing" && run ? `/agent?run=${encodeURIComponent(p.id)}` : `/projects/${encodeURIComponent(p.id)}`;
  return (
    <Link href={href} className={"ptable-row" + (p.demo ? " featured" : "")} role="row">
      <span className="cust" role="cell">
        <img src={p.thumb} alt="" />
        <span><b>{p.customer}</b><small>{p.address}{p.city && `, ${p.city}`}</small></span>
      </span>
      <span className="chips" role="cell">{p.products.map((x) => <span key={x} className={"chip prod " + x.replace(" ", "-").toLowerCase()}>{x}</span>)}</span>
      <span role="cell"><span className={"stage " + p.stage}>{p.stage === "processing" ? <Loader2 className="spin" /> : <i />}{stageLabel[p.stage]}</span></span>
      <span className="progress-cell" role="cell">
        {p.total ? <><Bar value={p.done ?? 0} total={p.total} /><small>{p.done}/{p.total}</small></>
          : p.stage === "processing" ? <><Bar value={p.progress ?? 0} total={100} /><small><Sparkles /> {p.progress}%</small></>
          : <small className="muted">No recording yet</small>}
      </span>
      <span role="cell">{p.flags ? <span className="flagcount"><AlertTriangle />{p.flags}</span> : p.total ? <span className="muted">—</span> : null}</span>
      <span role="cell" className="muted">{p.rooms || "—"}</span>
      <span className="visit" role="cell"><b>{p.visit}</b><small>{p.consultant}</small></span>
      <ChevronRight className="row-chevron" />
    </Link>
  );
}
