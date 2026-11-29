"use client";
import { useEffect, useState } from "react";
import { RiLayoutRightLine as PanelIcon, RiCloseLine as Close, RiHome5Line as Unit, RiBox3Line as Box, RiArrowRightSLine as ChevronRight, RiFilmLine as Film, RiImage2Line as Images, RiPlayFill as Play, RiRuler2Line as Ruler, RiShareForwardLine as Share2, RiSurveyLine as Sparkles } from "@remixicon/react";
import ScanViewer, { type Placement } from "../ScanViewer";
import type { World } from "../../lib/world";
import { clipById, clips, stamp, suggestions, type Room, type RoomId } from "../../lib/demo";
import { fieldByKey, fieldLabel, fields, resolved } from "../../lib/checklist";
import type { Review } from "../useReview";
import { StatusIcon } from "../ui";
import type { Nav } from "./Project";

type Mode = "3d" | "photos" | "video";

export function roomFields(room: RoomId) {
  return fields.filter((f) => suggestions[f.key]?.room === room);
}

export default function RoomsView({ rooms, room: roomId, setRoom, marker, world, worlds, review, nav, placement, showResult, setShowResult, share }: {
  rooms: Room[]; room: RoomId; setRoom: (r: RoomId) => void; marker?: string; world: World; worlds: Record<string, World>; review: Review; nav: Nav;
  placement?: Placement; showResult: boolean; setShowResult: (v: boolean) => void; share: () => void;
}) {
  // Rooms without a 3D world of their own are shown without the 3D tab.
  const room = rooms.find((r) => r.id === roomId) ?? rooms[0];
  const worldForRoom = (r: Room) => r.world ? worlds[r.world] : world;
  const scanWorld = worldForRoom(room);
  const hasScan = room.hasScan && !!scanWorld;
  const [mode, setMode] = useState<Mode>(hasScan ? "3d" : "photos");
  const [photo, setPhoto] = useState(0);
  const [panel, setPanel] = useState(false);
  useEffect(() => { setMode(hasScan ? "3d" : "photos"); setPhoto(0); }, [room.id, hasScan]);
  useEffect(() => { if (marker) { setMode("photos"); setPhoto(0); } }, [marker]);

  const items = roomFields(room.id).sort((a, b) => Number(review.get(b.key).attention) - Number(review.get(a.key).attention));
  const roomFlags = review.openFlags.filter((f) => f.room === room.id);
  const clip = room.clip ? clipById[room.clip] : undefined;
  const videoSrc = clip?.src ?? (hasScan ? scanWorld.video : undefined);
  const videoPoster = clip ? clip.poster : scanWorld?.still;
  const detected = clips.flatMap((c) => c.lines.filter((l) => l.detects).map((l) => ({ clip: c.id, ...l })))[0];
  const hasResult = room.id === "scan" && !!placement;

  const openHere = items.filter((f) => review.get(f.key).attention).length + roomFlags.length;

  return (
    <section className="viewer world" aria-label={room.name}>
      <div className="stage-canvas">
        {mode === "3d" && hasScan && <ScanViewer world={scanWorld} placement={room.id === "scan" ? placement : undefined} showResult={showResult} />}
        {mode === "photos" && <PhotoStage room={room} index={photo} marker={marker} review={review} nav={nav} />}
        {mode === "video" && videoSrc && (
          <div className="video-stage">
            <video key={videoSrc} src={videoSrc} poster={videoPoster} controls playsInline />
          </div>
        )}
      </div>

      <div className="world-top">
        <div className="room-pills" role="tablist" aria-label="Rooms">
          {rooms.map((r) => {
            const open = roomFields(r.id).filter((f) => review.get(f.key).attention).length;
            return (
              <button key={r.id} role="tab" aria-selected={r.id === room.id} onClick={() => setRoom(r.id)}
                title={`${r.floor} · ${r.purpose}`}>
                <img src={r.cover} alt="" />
                <span>{r.name}</span>
                {open > 0 && <b aria-label={`${open} open`}>{open}</b>}
              </button>
            );
          })}
        </div>
        <div className="world-tools">
          <div className="segmented" role="tablist" aria-label="Room view">
            {hasScan && <button role="tab" aria-selected={mode === "3d"} onClick={() => setMode("3d")}><Box />3D</button>}
            <button role="tab" aria-selected={mode === "photos"} onClick={() => setMode("photos")}><Images />Photos</button>
            {videoSrc && <button role="tab" aria-selected={mode === "video"} onClick={() => setMode("video")}><Film />Video</button>}
          </div>
          {hasResult && mode === "3d" && (
            <button className={"glass-btn" + (showResult ? " on" : "")} aria-pressed={showResult} onClick={() => setShowResult(!showResult)}
              title={showResult ? "Hide the planned heat pump" : "Show the planned heat pump"}>
              <Unit />{showResult ? "Hide result" : "Show result"}
            </button>
          )}
          <button className={"glass-btn icon" + (panel ? " on" : "")} aria-pressed={panel} aria-label="Room details" title="Room details" onClick={() => setPanel(!panel)}>
            <PanelIcon />{openHere > 0 && !panel && <b>{openHere}</b>}
          </button>
        </div>
      </div>

      {mode === "photos" && room.photos.length > 1 && (
        <div className="filmstrip world-strip" role="listbox" aria-label="Room photos">
          {room.photos.map((ph, i) => (
            <button key={ph.src} role="option" aria-selected={i === photo} aria-label={ph.caption} title={ph.caption} onClick={() => setPhoto(i)}>
              <img src={ph.src} alt="" />
            </button>
          ))}
        </div>
      )}

      {panel && (
        <aside className="world-panel" aria-label="Room details">
          <header>
            <h3>{room.name}</h3>
            <button className="icon-btn" aria-label="Close room details" onClick={() => setPanel(false)}><Close /></button>
          </header>

          {hasResult && detected && (
            <div className="panel-actions">
              <button className={"btn" + (showResult ? "" : " primary")} onClick={() => { setMode("3d"); setShowResult(!showResult); }}>
                <Unit />{showResult ? "Hide" : "Show in 3D"}
              </button>
              <button className="btn" onClick={() => nav.playAt(detected.clip, detected.t)} title={`“${detected.text}”`}><Play />{stamp(detected.t)}</button>
              <button className="btn" onClick={share} aria-label="Share with customer" title="Share with customer"><Share2 /></button>
            </div>
          )}

          {(items.length ? roomFlags : review.openFlags).map((flag) => (
            <button key={flag.id} className={"flag-line " + flag.severity} title={flag.detail} onClick={() => nav.openField(flag.fields[0])}>
              <i /><span>{flag.title}</span>{flag.cost && <em>{flag.cost}</em>}
            </button>
          ))}

          {items.length > 0 && (
            <ul className="mini-list">
              {items.map((f) => {
                const c = review.get(f.key);
                return (
                  <li key={f.key}>
                    <button onClick={() => nav.openField(f.key)} title={c.answer ?? c.ai?.note}>
                      <StatusIcon status={c.status} />
                      <span><b>{fieldLabel(f)}</b></span>
                      <ChevronRight />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {room.measurements.length > 0 && (
            <dl className="panel-measures">
              {room.measurements.map((m) => (
                <div key={m.label} title={m.source}><dt><Ruler />{m.label}</dt><dd>{m.value}</dd></div>
              ))}
            </dl>
          )}
          {mode === "3d" && <p className="hint">Drag to look around, WASD or arrow keys to walk. The 3D scan is a spatial impression, not to scale.</p>}
        </aside>
      )}
    </section>
  );
}

function PhotoStage({ room, index, marker, review, nav }: { room: Room; index: number; marker?: string; review: Review; nav: Nav }) {
  const ph = room.photos[index] ?? room.photos[0];
  const [ratio, setRatio] = useState(3 / 4);
  return (
    <div className="photo-stage" style={{ "--photo": `url(${ph.src})` } as React.CSSProperties}>
      <div className="photo-frame" style={{ aspectRatio: ratio }}>
        <img src={ph.src} alt={ph.caption} onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} />
        {index === 0 && room.markers.map((m, i) => {
          const status = review.get(m.field).status;
          const f = fieldByKey.get(m.field)!;
          return (
            <button key={m.id} className={"marker " + status + (marker === m.id ? " pulse" : "")}
              style={{ left: `${m.x}%`, top: `${m.y}%` }} onClick={() => nav.openField(m.field)}
              aria-label={`${m.label}: ${fieldLabel(f)}`}>
              <span className="marker-dot">{i + 1}</span>
              <span className="marker-label">{m.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

