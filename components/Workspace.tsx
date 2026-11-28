"use client";
import { useState, useEffect } from "react";
import {
  Camera,
  ChevronDown,
  FileText,
  ListChecks,
  PlugZap,
  ThermometerSun,
  Ruler,
  MapPinned,
  Check,
  SlidersHorizontal,
} from "lucide-react";
import { Header, Title, Drawer, useSaved } from "./Shared";
import {
  findings,
  labels,
  optionsFor,
  type Finding,
  type Status,
} from "../lib/visit";
import Proposal from "./Proposal";
import ScanViewer from "./ScanViewer";
import type { World } from "../lib/world";
const icons = [PlugZap, ThermometerSun, Camera, Ruler, MapPinned];
type Edit = {
  answer: string;
  option?: string;
  attachment?: string;
  status: Status;
};
export default function Workspace({ world }: { world: World }) {
  const [edits, save] = useSaved<Record<string, Edit>>("copilot:review:v1", {});
  const [panel, open] = useState<string | null>(null),
    [photo, setPhoto] = useState(""),
    [resetKey, resetProposal] = useState(0),
    [filter, setFilter] = useState(false);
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
  const status = (f: Finding): Status =>
    f.key === "box" && !photo ? "missing" : (edits[f.key]?.status ?? f.status);
  const answer = (f: Finding) =>
    f.key === "box" && edits.box && !photo
      ? "Reselect local photo"
      : (edits[f.key]?.answer ?? f.value);
  const complete = findings.filter((f) => status(f) === "filled").length;
  function reset() {
    save({});
    setPhoto("");
    setFilter(false);
    open(null);
    localStorage.removeItem("copilot:proposal:v1");
    resetProposal((v) => v + 1);
  }
  const selected = findings.find((f) => f.key === panel);
  const sorted = [...findings].sort(
    (a, b) => Number(status(a) === "filled") - Number(status(b) === "filled"),
  );
  return (
    <div className="room-workspace">
      <Header reset={reset} />
      <main className="room-stage" aria-label={world.title}>
        <ScanViewer world={world} />
        <section className="floating-checklist" aria-label="Checklist">
          <div className="checklist-heading">
            <h2>
              <button
                className="checklist-toggle"
                onClick={() => setExpanded(!expanded)}
                aria-expanded={expanded}
                aria-controls="room-checklist"
              >
                <ListChecks /> <strong>Checklist <small>· boiler-room demo notes</small></strong>
                <span>
                  {complete}/{findings.length}
                </span>
                <ChevronDown className={expanded ? "turned" : ""} />
              </button>
            </h2>
            {expanded && (
              <button
                aria-label="Show only unresolved findings"
                title="Show only unresolved findings"
                aria-pressed={filter}
                onClick={() => setFilter(!filter)}
              >
                <SlidersHorizontal />
              </button>
            )}
          </div>
          <div id="room-checklist" hidden={!expanded}>
            <progress
              aria-label="Verified checklist items"
              value={complete}
              max={findings.length}
            />
            <div className="finding-list">
              {sorted
                .filter((f) => !filter || status(f) !== "filled")
                .map((f) => {
                  const Icon = icons[findings.indexOf(f)];
                  return (
                    <button
                      className="finding"
                      key={f.key}
                      onClick={() => open(f.key)}
                    >
                      <i className="tile">
                        <Icon />
                      </i>
                      <span className="row-text">
                        <b>{f.title}</b>
                        <small>{answer(f)}</small>
                      </span>
                      <span className={"status " + status(f)}>
                        {labels[status(f)]}
                      </span>
                    </button>
                  );
                })}
              {filter && complete === 5 && <p>All findings verified.</p>}
            </div>
            <button className="secondary proposal-link" onClick={() => open("proposal")}>
              <FileText /> Boiler-room demo proposal
            </button>
          </div>
        </section>
        <div className="scene-caption">
          <Title title={world.title} />
        </div>
      </main>
      {selected && (
        <FindingDetail
          key={selected.key}
          f={selected}
          edit={edits[selected.key]}
          photo={photo}
          close={() => open(null)}
          save={(edit) => {
            save((e) => ({ ...e, [selected.key]: edit }));
            open(null);
          }}
          attach={(file) => {
            setPhoto(URL.createObjectURL(file));
            save((e) => ({
              ...e,
              box: {
                answer: file.name,
                status: "filled",
                attachment: file.name,
              },
            }));
          }}
        />
      )}
      <Proposal
        key={resetKey}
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
        <small>Original suggestion</small>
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
