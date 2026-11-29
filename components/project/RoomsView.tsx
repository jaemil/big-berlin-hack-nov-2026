"use client";
import { useEffect, useState } from "react";
import { Box, ChevronRight, Film, Images, Play, Ruler, Share2, Sparkles } from "lucide-react";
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
  useEffect(() => { setMode(hasScan ? "3d" : "photos"); setPhoto(0); }, [room.id, hasScan]);
  useEffect(() => { if (marker) { setMode("photos"); setPhoto(0); } }, [marker]);

  const items = roomFields(room.id).sort((a, b) => Number(review.get(b.key).attention) - Number(review.get(a.key).attention));
  const roomFlags = review.openFlags.filter((f) => f.room === room.id);
  const clip = room.clip ? clipById[room.clip] : undefined;
  const videoSrc = clip?.src ?? (hasScan ? scanWorld.video : undefined);
  const videoPoster = clip ? clip.poster : scanWorld?.still;
  const detected = clips.flatMap((c) => c.lines.filter((l) => l.detects).map((l) => ({ clip: c.id, ...l })))[0];
  const hasResult = room.id === "scan" && !!placement;

  return (
    <div className="rooms-layout">
      <section className="viewer" aria-label={room.name}>
        <div className="stage-top">
          <div className="stage-title">
            <h2>{room.name}</h2>
            <p>{room.floor} · {room.purpose}</p>
          </div>
          <div className="segmented" role="tablist" aria-label="Room view">
            {hasScan && <button role="tab" aria-selected={mode === "3d"} onClick={() => setMode("3d")}><Box />3D</button>}
            <button role="tab" aria-selected={mode === "photos"} onClick={() => setMode("photos")}><Images />Photos <span>{room.photos.length}</span></button>
            {videoSrc && <button role="tab" aria-selected={mode === "video"} onClick={() => setMode("video")}><Film />Video</button>}
          </div>
          {hasResult && mode === "3d" && (
            <label className={"result-switch" + (showResult ? " on" : "")}>
              <input type="checkbox" role="switch" checked={showResult} onChange={(e) => setShowResult(e.target.checked)} />
              <span className="track"><i /></span><Sparkles />Show result
            </label>
          )}
        </div>

        <div className="stage-canvas">
          {mode === "3d" && hasScan && <ScanViewer world={scanWorld} placement={room.id === "scan" ? placement : undefined} showResult={showResult} />}
          {mode === "photos" && (
            <PhotoStage room={room} index={photo} marker={marker} review={review} nav={nav} />
          )}
          {mode === "video" && videoSrc && (
            <div className="video-stage">
              <video key={videoSrc} src={videoSrc} poster={videoPoster} controls playsInline />
            </div>
          )}
        </div>

        <div className="stage-bottom">
          {mode === "photos" && room.photos.length > 1 && (
            <div className="filmstrip" role="listbox" aria-label="Room photos">
              {room.photos.map((ph, i) => (
                <button key={ph.src} role="option" aria-selected={i === photo} onClick={() => setPhoto(i)}>
                  <img src={ph.src} alt="" /><span>{ph.caption}</span>
                </button>
              ))}
            </div>
          )}
          <div className="stage-badges">
            {mode === "3d" && <span className="badge">Spatial impression · not to scale</span>}
            {room.measurements.map((m) => (
              <span key={m.label} className="badge measure" title={m.source}><Ruler />{m.label}: {m.value}</span>
            ))}
          </div>
        </div>
      </section>

      <aside className="rooms-side">
        <div className="side-card">
          <h3>Rooms <span>{rooms.length}</span></h3>
          <div className="room-list">
            {rooms.map((r) => {
              const open = roomFields(r.id).filter((f) => review.get(f.key).attention).length;
              const hasVideo = r.clip || (r.hasScan && worldForRoom(r)?.video);
              return (
                <button key={r.id} className="room-card" aria-pressed={r.id === room.id} onClick={() => setRoom(r.id)}>
                  <img src={r.cover} alt="" />
                  <span className="room-meta">
                    <b>{r.name}</b>
                    <small>{r.floor}{r.hasScan ? " · 3D" : ""}{hasVideo ? " · video" : ""}</small>
                  </span>
                  {open > 0 ? <span className="room-open">{open} open</span> : roomFields(r.id).length ? <span className="room-ok">✓</span> : null}
                </button>
              );
            })}
          </div>
        </div>

        {hasResult && detected && (
          <div className="result-card">
            <div className="result-head"><Sparkles /><b>Planned from the conversation</b></div>
            <p className="result-quote">“{detected.text}”</p>
            <div className="result-meta">
              <button className="time" onClick={() => nav.playAt(detected.clip, detected.t)}><Play />{stamp(detected.t)}</button>
              <span>{detected.speaker} · {detected.detects}</span>
            </div>
            <div className="result-actions">
              <button className={"btn" + (showResult ? "" : " primary")} onClick={() => { setMode("3d"); setShowResult(!showResult); }}>
                <Box />{showResult ? "Hide result" : "Show in 3D"}
              </button>
              <button className="btn" onClick={share}><Share2 />Share with customer</button>
            </div>
          </div>
        )}

        {roomFlags.map((flag) => (
          <button key={flag.id} className={"flag-card " + flag.severity} onClick={() => nav.openField(flag.fields[0])}>
            <b>{flag.title}</b><span>{flag.detail}</span>{flag.cost && <em>{flag.cost}</em>}
          </button>
        ))}

        <div className="side-card grow">
          {items.length ? <h3>Found in this room <span>{items.filter((f) => resolved(review.get(f.key).status)).length}/{items.length}</span></h3> : <h3>Open flags <span>{review.openFlags.length}</span></h3>}
          {items.length ? (
            <ul className="mini-list">
              {items.map((f) => {
                const c = review.get(f.key);
                return (
                  <li key={f.key}>
                    <button onClick={() => nav.openField(f.key)}>
                      <StatusIcon status={c.status} />
                      <span><b>{fieldLabel(f)}</b><small>{c.answer ?? (c.photo ? "Photo selected" : c.ai?.note ?? "—")}</small></span>
                      <ChevronRight />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="side-empty">
              <p>Drag to look around, WASD or arrow keys to walk, Q / E to go down or up.</p>
              {review.openFlags.map((flag) => (
                <button key={flag.id} className={"flag-line " + flag.severity} onClick={() => nav.openField(flag.fields[0])}>
                  <i />{flag.title}
                </button>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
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

