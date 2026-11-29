"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { RiArrowLeftSLine as ArrowLeft, RiFlag2Line as Flag, RiBox3Line as Box, RiListCheck3 as ClipboardList, RiFileTextLine as FileText, RiFilmLine as Film, RiResetLeftLine as RotateCcw, RiShareForwardLine as Share2, RiUploadLine as Upload } from "@remixicon/react";
import type { World } from "../../lib/world";
import { DEMO_PROJECT, clips, projects, resultPlacement, rooms as fixtureRooms, scanRoom, stageLabel, type ClipId, type RoomId } from "../../lib/demo";
import ShareDialog from "./ShareDialog";
import { useReview } from "../useReview";
import { Ring } from "../ui";
import RoomsView from "./RoomsView";
import ChecklistView from "./ChecklistView";
import RecordingView from "./RecordingView";
import ProposalView from "./ProposalView";
import FieldSheet from "./FieldSheet";
import LiveProject from "./LiveProject";

export type View = "rooms" | "checklist" | "recording" | "proposal";
export type Nav = {
  openField: (key: string) => void;
  showInRoom: (room: RoomId, marker?: string) => void;
  playAt: (clip: ClipId, t: number) => void;
  setView: (v: View) => void;
  showResult: () => void;
};

const views: { id: View; label: string; Icon: typeof Box }[] = [
  { id: "rooms", label: "Rooms", Icon: Box },
  { id: "checklist", label: "Checklist", Icon: ClipboardList },
  { id: "recording", label: "Recording", Icon: Film },
  { id: "proposal", label: "Proposal", Icon: FileText },
];

export default function Project({ id, world, worlds = {}, initialView }: { id: string; world: World; worlds?: Record<string, World>; initialView?: string }) {
  if (id === DEMO_PROJECT) return <DemoProject world={world} worlds={worlds} initialView={initialView} />;
  const project = projects.find((p) => p.id === id);
  if (project) return <ProjectStub id={id} />;
  return <LiveProject id={id} world={world} initialView={initialView} />;
}

function DemoProject({ world, worlds, initialView }: { world: World; worlds: Record<string, World>; initialView?: string }) {
  const project = projects[0];
  const review = useReview();
  const rooms = useMemo(() => [scanRoom(world), ...fixtureRooms], [world]);
  const placement = useMemo(() => resultPlacement(world), [world]);
  const [showResult, setShowResult] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [view, setViewState] = useState<View>(views.some((v) => v.id === initialView) ? (initialView as View) : "rooms");
  const [room, setRoom] = useState<RoomId>("scan");
  const [marker, setMarker] = useState<string>();
  const [field, setField] = useState<string | null>(null);
  const [seek, setSeek] = useState<{ clip: ClipId; t: number; n: number }>({ clip: "visit", t: 0, n: 0 });

  function setView(v: View) {
    setViewState(v);
    const url = new URL(window.location.href);
    url.searchParams.set("view", v);
    window.history.replaceState(null, "", url);
  }
  const nav: Nav = {
    openField: setField,
    setView,
    showInRoom: (r, m) => { setField(null); setRoom(r); setMarker(m); setView("rooms"); },
    playAt: (clip, t) => { setField(null); setSeek((s) => ({ clip, t, n: s.n + 1 })); setView("recording"); },
    showResult: () => { setField(null); setRoom("scan"); setView("rooms"); setShowResult(true); },
  };
  useEffect(() => { if (marker) { const id = setTimeout(() => setMarker(undefined), 4000); return () => clearTimeout(id); } }, [marker]);

  const stage = review.ready ? "ready" : "review";
  return (
    <main className="project">
      <header className="pbar">
        <div className="pbar-title">
          <Link href="/projects" className="icon-btn" aria-label="All projects" title="All projects"><ArrowLeft /></Link>
          <h1 title={`${project.customer} · ${project.city} · Visit ${project.visit}`}>{project.address}</h1>
          <span className={"stage " + stage} role="img" title={stageLabel[stage]} aria-label={stageLabel[stage]}><i /></span>
        </div>
        <nav className="view-tabs" role="tablist" aria-label="Project views">
          {views.map(({ id, label, Icon }) => (
            <button key={id} role="tab" aria-selected={view === id} onClick={() => setView(id)}>
              <Icon />{label}
              {id === "checklist" && review.attention.length > 0 && <span className="count">{review.attention.length}</span>}
            </button>
          ))}
        </nav>
        <div className="pbar-actions">
          <span className={"sync " + (review.online ? "on" : review.online === false ? "off" : "")} role="img"
            title={review.online ? "Synced with ClickHouse" : review.online === false ? "Local demo data" : "Connecting…"}
            aria-label={review.online ? "Synced with ClickHouse" : review.online === false ? "Local demo data" : "Connecting"}><i /></span>
          <button className="pbar-stat" onClick={() => setView("checklist")}
            title={`${review.done} of ${review.total} required tasks · ${review.signatures} signatures on site`}>
            <Ring value={review.done} total={review.total} size={32} />
          </button>
          {review.openFlags.length > 0 && (
            <button className="pbar-flags" onClick={() => setView("checklist")} title={`${review.openFlags.length} open flags`} aria-label={`${review.openFlags.length} open flags`}>
              <Flag />{review.openFlags.length}
            </button>
          )}
          <button className="btn primary" onClick={() => setSharing(true)}><Share2 />Share</button>
          <button className="icon-btn" title="Reset local corrections" aria-label="Reset local corrections" onClick={() => { if (confirm("Reset the corrections stored in this browser? Corrections already saved to ClickHouse stay.")) review.reset(); }}><RotateCcw /></button>
        </div>
      </header>
      <div className={"project-body view-" + view}>
        {view === "rooms" && <RoomsView rooms={rooms} room={room} setRoom={setRoom} marker={marker} world={world} worlds={worlds} review={review} nav={nav}
          placement={placement} showResult={showResult} setShowResult={setShowResult} share={() => setSharing(true)} />}
        {view === "checklist" && <ChecklistView review={review} nav={nav} />}
        {view === "recording" && <RecordingView seek={seek} review={review} nav={nav} />}
        {view === "proposal" && <ProposalView review={review} nav={nav} />}
      </div>
      {sharing && <ShareDialog review={review} close={() => setSharing(false)} />}
      {field && <FieldSheet key={field} fieldKey={field} review={review} nav={nav} close={() => setField(null)} />}
    </main>
  );
}

function ProjectStub({ id }: { id: string }) {
  const p = projects.find((x) => x.id === id)!;
  return (
    <main className="page">
      <div className="crumbs"><Link href="/projects">Projects</Link><span>/</span><span>{p.customer}</span></div>
      <div className="stub">
        <img src={p.thumb} alt="" />
        <div>
          <span className={"stage " + p.stage}><i />{stageLabel[p.stage]}</span>
          <h1>{p.address}</h1>
          <p className="lede">{p.customer} · {p.city} · {p.products.join(", ")}</p>
          {p.stage === "scheduled" ? (
            <>
              <p>The visit is planned for {p.visit}. Upload the recording afterwards and the agent builds the checklist.</p>
              <Link className="btn primary" href="/agent"><Upload /> Upload visit recording</Link>
            </>
          ) : (
            <>
              <p>This is an example project for the overview. The full review is prepared for Lindenstraße 24.</p>
              <Link className="btn primary" href={`/projects/${DEMO_PROJECT}`}>Open Lindenstraße 24</Link>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
