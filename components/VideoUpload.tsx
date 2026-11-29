"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { RiDownloadLine as Download, RiFilmLine as Film, RiSendPlaneLine as Send, RiDeleteBinLine as Trash2, RiUploadLine as Upload } from "@remixicon/react";
import { Title } from "./Shared";

type Job = {
  id: string; title: string; status: "uploading" | "processing" | "ready" | "submitted" | "completed" | "failed";
  stage?: string; error?: string; frames?: number; width?: number; height?: number; bytes?: number;
  estimatedCredits?: number; requestId?: string; worldStatus?: string; progress?: number;
};
type Config = { hasKey: boolean; publicBaseUrl: string };
const labels: Record<Job["status"], [string, string]> = {
  uploading: ["Uploading", "missing"], processing: ["Processing", "missing"], ready: ["Ready to send", "needs_human"],
  submitted: ["Generating", "missing"], completed: ["World ready", "filled"], failed: ["Failed", "conflict"],
};
const megabytes = (bytes = 0) => (bytes / 1e6).toFixed(bytes < 1e7 ? 1 : 0) + " MB";

export default function VideoUpload() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [config, setConfig] = useState<Config | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [focal, setFocal] = useState("27");
  const [sent, setSent] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [confirming, setConfirming] = useState("");
  const [busy, setBusy] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const data = await (await fetch("/api/captures", { cache: "no-store" })).json();
      setJobs(data.jobs);
      setConfig(data.config);
    } catch {}
  }, []);
  useEffect(() => { load(); }, [load]);
  const active = jobs.some(job => ["uploading", "processing", "submitted"].includes(job.status));
  useEffect(() => {
    if (!active) return;
    const id = setInterval(load, 3000);
    return () => clearInterval(id);
  }, [active, load]);

  function upload(event: React.FormEvent) {
    event.preventDefault();
    if (!file) return;
    setMessage("");
    setSent(0);
    const query = new URLSearchParams({ title: title.trim() || file.name.replace(/\.[^.]+$/, ""), focal });
    const request = new XMLHttpRequest();
    request.open("POST", "/api/captures?" + query);
    request.upload.onprogress = e => e.lengthComputable && setSent(e.loaded / e.total);
    request.onloadend = () => {
      setSent(null);
      if (request.status === 202) {
        setFile(null);
        setTitle("");
        if (input.current) input.current.value = "";
        load();
      } else {
        let error = "The upload failed. Check that the server is running.";
        try { error = JSON.parse(request.responseText).error || error; } catch {}
        setMessage(error);
      }
    };
    request.send(file);
  }

  async function act(job: Job, method: "POST" | "DELETE") {
    setBusy(job.id);
    setConfirming("");
    setMessage("");
    try {
      const response = await fetch(`/api/captures/${job.id}${method === "POST" ? "/submit" : ""}`, { method });
      if (!response.ok) setMessage((await response.json()).error);
    } catch {
      setMessage("The server could not be reached.");
    }
    setBusy("");
    load();
  }

  const missing = config && [!config.hasKey && "SPAITIAL_API_KEY", !config.publicBaseUrl && "PUBLIC_BASE_URL"].filter(Boolean).join(" and ");
  return (
    <main className="capture upload-page">
      <Title title="Upload video" />
      <section className="capture-card upload-card">
        <form onSubmit={upload}>
          <label className="upload">
            <span className="muted"><Film />Walkthrough video</span>
            <input ref={input} type="file" accept="video/*" required disabled={sent !== null}
              onChange={e => setFile(e.target.files?.[0] ?? null)} />
            <small>Film at 1x without zooming, moving slowly. The original file gives better results than a messenger copy.</small>
          </label>
          <div className="upload-fields">
            <label>Name<input value={title} onChange={e => setTitle(e.target.value)} maxLength={200} placeholder={file?.name.replace(/\.[^.]+$/, "") || "Boiler room"} /></label>
            <label>Focal length (35 mm equivalent)
              <input type="number" min={10} max={200} step={0.5} value={focal} onChange={e => setFocal(e.target.value)} required />
            </label>
          </div>
          <small>A phone main camera at 1x is about 26 to 28 mm. Frames are extracted on this server; nothing is sent to SpAItial until you choose to.</small>
          {sent !== null && <progress value={sent} max={1} aria-label="Upload progress" />}
          <button className="primary" disabled={!file || sent !== null}><Upload />{sent !== null ? `Uploading ${Math.round(sent * 100)}%` : "Upload and extract frames"}</button>
        </form>
        {message && <p className="warning" role="alert">{message}</p>}
      </section>

      {missing && (
        <p className="upload-note">Sending to SpAItial is off until {missing} {missing.includes(" and ") ? "are" : "is"} set on the server. You can still build and download capture bundles.</p>
      )}

      <section className="upload-jobs" aria-live="polite">
        {jobs.map(job => {
          const [label, tone] = labels[job.status];
          return (
            <article className="capture-card upload-job" key={job.id}>
              <div className="upload-job-head">
                <h2>{job.title}</h2>
                <span className={"status " + tone}>{label}</span>
              </div>
              {job.status === "processing" && <p className="muted">{job.stage || "Working"}…</p>}
              {job.frames && (
                <p className="muted">{job.frames} frames · {job.width} × {job.height} px · {megabytes(job.bytes)}</p>
              )}
              {job.status === "submitted" && (
                <>
                  <progress value={job.progress || 0} max={1} aria-label="World generation progress" />
                  <p className="muted">Echo 3 usually needs about half an hour. This page updates on its own.</p>
                </>
              )}
              {job.requestId && <p className="muted">Request <code>{job.requestId}</code></p>}
              {job.status === "completed" && (
                <p className="muted">Make it the active world: <code>npm run world:import -- --request-id {job.requestId}</code></p>
              )}
              {job.error && <p className="warning">{job.error}</p>}
              <div className="upload-actions">
                {job.status === "ready" && (confirming === job.id ? (
                  <>
                    <span className="muted">This spends about {job.estimatedCredits} credits.</span>
                    <button className="primary" disabled={busy === job.id} onClick={() => act(job, "POST")}>Confirm and send</button>
                    <button className="secondary" onClick={() => setConfirming("")}>Cancel</button>
                  </>
                ) : (
                  <button className="primary" disabled={Boolean(missing) || busy === job.id} onClick={() => setConfirming(job.id)}>
                    <Send />Send to SpAItial
                  </button>
                ))}
                {job.bytes && confirming !== job.id && (
                  <a className="secondary" href={`/api/captures/${job.id}/bundle.zip`}><Download />Download bundle</a>
                )}
                {job.status !== "processing" && job.status !== "uploading" && confirming !== job.id && (
                  <button className="secondary" aria-label={`Remove ${job.title}`} disabled={busy === job.id} onClick={() => act(job, "DELETE")}><Trash2 /></button>
                )}
              </div>
            </article>
          );
        })}
      </section>
    </main>
  );
}
