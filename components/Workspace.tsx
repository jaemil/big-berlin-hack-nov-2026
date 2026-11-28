"use client";
import { useState, useEffect } from "react";
import { ArrowUpRight, Camera, Check, ChevronDown, FileText } from "lucide-react";
import { Drawer, useSaved } from "./Shared";
import {
  findings,
  labels,
  optionsFor,
  type Finding,
  type Status,
} from "../lib/visit";
import Proposal from "./Proposal";
import ScanViewer from "./ScanViewer";
import WorkspaceTools, { type RoomId } from "./WorkspaceTools";
import { useProfile } from "./AppShell";
import type { World } from "../lib/world";
import {
  fetchFields,
  fieldKey,
  saveCorrection,
  toAnswer,
  toValue,
  type Answer as Edit,
  type RemoteField,
} from "../lib/backend";
export default function Workspace({ world }: { world: World }) {
  const [edits, save] = useSaved<Record<string, Edit>>("copilot:review:v1", {});
  // Checklist state from the backend: undefined while loading, null when unreachable.
  // Without a backend value, the scripted fixture and local edits are used.
  const [remote, setRemote] = useState<Record<string, RemoteField> | null>();
  const { name } = useProfile();
  useEffect(() => {
    fetchFields().then(
      // Corrections saved while loading are newer than the fetched checklist.
      (fields) => setRemote((r) => ({ ...fields, ...r })),
      (e) => {
        console.warn("Backend unavailable, using local demo data", e);
        setRemote((r) => r ?? null);
      },
    );
  }, []);
  const remoteFor = (f: Finding) => (f.itemId && remote?.[fieldKey(f.itemId, f.partId)]) || undefined;
  const editFor = (f: Finding): Edit | undefined => {
    const r = remoteFor(f);
    if (r?.current.source !== "human") return r ? undefined : edits[f.key];
    return toAnswer(r, (id) => optionsFor(f.itemId).find((o) => o.id === id)?.text);
  };
  const persist = (f: Finding, edit: Edit) => {
    save((e) => ({ ...e, [f.key]: edit }));
    if (remote === null || !f.itemId) return;
    const key = fieldKey(f.itemId, f.partId);
    saveCorrection(f.itemId, f.partId, toValue(f.itemId, edit), edit.status, name).then(
      (field) => setRemote((r) => ({ ...r, [key]: field })),
      (e) => {
        console.error("Correction not saved to backend; keeping it locally", e);
        // Drop the stale backend value so the local edit shows.
        setRemote((r) => {
          if (!r) return r;
          const { [key]: _, ...rest } = r;
          return rest;
        });
      },
    );
  };
  const [panel, open] = useState<string | null>(null),
    [photo, setPhoto] = useState("");
  const [room, setRoom] = useSaved<RoomId>("plenum:room", "scan");
  const [requests, saveRequests] = useSaved<{ key: string; room: RoomId; text: string }[]>("plenum:requests", []);
  const scanName = world.title === "Modern office meeting and workspace" ? "Office" : world.title;
  const roomTitle = room === "boiler" ? "Boiler room" : world.title;
  const roomRequests: Finding[] = requests.filter(r => r.room === room).map(r => ({
    key: r.key, title: r.text, value: r.text, status: "needs_human",
  }));
  const checklist = [...findings, ...roomRequests];
  const [expanded, setExpanded] = useState(true);
  useEffect(() => {
    const mobile = window.matchMedia("(max-width: 720px)");
    const adapt = () => setExpanded(!mobile.matches);
    adapt();
    mobile.addEventListener("change", adapt);
    return () => mobile.removeEventListener("change", adapt);
  }, []);
  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo);
    },
    [photo],
  );
  const status = (f: Finding): Status => {
    const r = remoteFor(f);
    if (r) return r.current.status;
    return f.key === "box" && !photo ? "missing" : (edits[f.key]?.status ?? f.status);
  };
  const complete = checklist.filter((f) => status(f) === "filled").length;
  const selected = checklist.find((f) => f.key === panel);
  const sorted = [...checklist].sort(
    (a, b) => Number(status(a) === "filled") - Number(status(b) === "filled"),
  );
  return (
    <div className="room-workspace">
      <WorkspaceTools
        room={room}
        scanName={scanName}
        changeRoom={setRoom}
        pending={sorted.filter(f => status(f) !== "filled").map(f => ({
          key: f.key, title: f.title, status: labels[status(f)],
        }))}
        openFinding={open}
        addRequest={text => {
          const request = { key: `request-${crypto.randomUUID()}`, text, room };
          saveRequests(previous => [...previous, request]);
          setExpanded(true);
        }}
      />
      <main className="room-stage" aria-label={roomTitle}>
        {room === "boiler" ? (
          <>
            <div className="scan-surface"><img className="scan-still" src="/room.webp" alt="Boiler room survey photo" /></div>
            <div className="scene-caption"><h1>Boiler room</h1></div>
          </>
        ) : <ScanViewer world={world} />}
        <section className="floating-checklist" aria-label="Checklist">
          <h2>
            <button
              className="checklist-toggle"
              onClick={() => setExpanded(!expanded)}
              aria-expanded={expanded}
              aria-controls="room-checklist"
            >
              Visit checklist
              <span aria-label={`${complete} of ${checklist.length} verified`}>{complete}/{checklist.length}</span>
              <ChevronDown />
            </button>
          </h2>
          <div id="room-checklist" hidden={!expanded}>
            <ul className="checklist-rows">
              {sorted.map((f) => (
                <li key={f.key}>
                  <button className="checklist-row" onClick={() => open(f.key)}>
                    <span>{f.title}</span>
                    <small data-status={status(f)}>{labels[status(f)]}</small>
                  </button>
                </li>
              ))}
            </ul>
            <button className="proposal-link" onClick={() => open("proposal")}>
              <FileText /> View proposal <ArrowUpRight />
            </button>
          </div>
        </section>
      </main>
      {selected && (
        <FindingDetail
          key={selected.key}
          f={selected}
          edit={editFor(selected)}
          photo={selected.key === "box" ? photo : ""}
          close={() => open(null)}
          save={(edit) => {
            persist(selected, edit);
            open(null);
          }}
          attach={(file) => {
            setPhoto(URL.createObjectURL(file));
            // Only the file name is recorded; the photo itself stays in this tab.
            persist(selected, {
              answer: file.name,
              status: "filled",
              attachment: file.name,
            });
          }}
        />
      )}
      <Proposal
        visible={panel === "proposal"}
        close={() => open(null)}
        warnings={findings
          .filter((f) => status(f) !== "filled")
          .map((f) => f.title)}
      />
    </div>
  );
}
function FindingDetail({
  f,
  edit,
  photo,
  close,
  save,
  attach,
}: {
  f: Finding;
  edit?: Edit;
  photo: string;
  close: () => void;
  save: (e: Edit) => void;
  attach: (file: File) => void;
}) {
  const opts = optionsFor(f.itemId);
  const [value, set] = useState(
      edit?.option ?? (opts.length ? "" : (edit?.answer ?? f.value)),
    ),
    [active, focusTime] = useState(false);
  return (
    <Drawer title={f.title} close={close}>
      {(f.media || photo) && (
        <img
          className="detail-photo"
          src={f.media ? "/" + f.media + ".webp" : photo}
          alt={f.title}
        />
      )}
      <div className="detail-block">
        <small>{f.key.startsWith("request-") ? "Room request" : "Original suggestion"}</small>
        <p>{f.value}</p>
        {f.confidence && (
          <small>{f.confidence} confidence · Scripted visit</small>
        )}
      </div>
      {f.quote && (
        <div className={"quote " + (active ? "active" : "")}>
          <div>
            <b>{f.speaker}</b>
            <button onClick={() => focusTime(true)} aria-pressed={active}>
              {f.time}
            </button>
          </div>
          <p>“{f.quote}”</p>
          {f.key === "tank" && (
            <small>
              The room still shows a storage cylinder. Confirm which system
              serves this home.
            </small>
          )}
          {active && <small>Selected transcript segment · {f.time}</small>}
        </div>
      )}
      {f.key === "box" ? (
        <label className="upload">
          <Camera />
          {photo
            ? "Replace photo"
            : edit?.attachment
              ? "Reselect " + edit.attachment
              : "Attach connection box photo"}
          <input
            type="file"
            accept="image/*"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file?.type.startsWith("image/")) attach(file);
            }}
          />
          <small>Local photo available until refresh.</small>
        </label>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const option = opts.find((o) => o.id === value);
            save({
              answer: option?.text ?? value.trim(),
              option: option?.id,
              status: option?.text === "Not sure" ? "needs_human" : "filled",
            });
          }}
        >
          <label>
            Reviewed answer
            {opts.length ? (
              <select
                value={value}
                required
                onChange={(e) => set(e.target.value)}
              >
                <option value="">Select answer</option>
                {opts.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.text}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={value}
                required
                onChange={(e) => set(e.target.value)}
              />
            )}
          </label>
          <button className="primary" disabled={!value.trim()}>
            <Check />
            Save answer
          </button>
        </form>
      )}
    </Drawer>
  );
}
