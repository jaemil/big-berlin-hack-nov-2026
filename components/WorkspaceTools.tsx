"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, Bell, ChevronDown, MapPin, Sparkles, X } from "lucide-react";
import { useProfile } from "./AppShell";

export type RoomId = "scan" | "boiler";
type Props = {
  room: RoomId;
  scanName: string;
  changeRoom: (room: RoomId) => void;
  pending: { key: string; title: string; status: string }[];
  openFinding: (key: string) => void;
  addRequest: (prompt: string) => void;
};
export default function WorkspaceTools({ room, scanName, changeRoom, pending, openFinding, addRequest }: Props) {
  const { name, openSettings } = useProfile();
  const [panel, setPanel] = useState<"ai" | "alerts" | null>(null);
  const [draft, setDraft] = useState("");
  const tools = useRef<HTMLDivElement>(null);
  const ai = useRef<HTMLButtonElement>(null);
  const alerts = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join("").toUpperCase();

  useEffect(() => {
    if (!panel) return;
    if (panel === "ai") field.current?.focus();
    function closeOutside(event: PointerEvent) {
      if (!tools.current?.contains(event.target as Node)) setPanel(null);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [panel]);

  function closePanel() {
    (panel === "ai" ? ai : alerts).current?.focus();
    setPanel(null);
  }
  return (
    <div className="workspace-tools" ref={tools} onKeyDown={e => {
      if (panel && e.key === "Escape") closePanel();
    }} onBlur={e => {
      if (!e.currentTarget.contains(e.relatedTarget)) setPanel(null);
    }}>
      <div className="ai-tool">
        <button className="ai-trigger" ref={ai} aria-label="Ask AI" aria-expanded={panel === "ai"}
          onClick={() => setPanel(panel === "ai" ? null : "ai")}>
          <Sparkles /><span>Ask AI</span>
        </button>
        {panel === "ai" && (
          <form className="tool-panel ai-panel" onSubmit={e => {
            e.preventDefault();
            if (!draft.trim()) return;
            addRequest(draft.trim());
            setDraft("");
            closePanel();
          }}>
            <div className="tool-panel-head"><label htmlFor="room-prompt">Room request</label><button type="button" aria-label="Close prompt" onClick={closePanel}><X /></button></div>
            <textarea id="room-prompt" ref={field} value={draft} onChange={e => setDraft(e.target.value)}
              rows={3} maxLength={240} placeholder="e.g. Add heatpump" required />
            <button className="prompt-submit" disabled={!draft.trim()}>Add to checklist <ArrowUp /></button>
          </form>
        )}
      </div>
      <label className="room-picker">
        <MapPin /><select aria-label="Select room" value={room} onFocus={() => setPanel(null)}
          onChange={e => { changeRoom(e.target.value as RoomId); setDraft(""); }}>
          <option value="scan">{scanName}</option><option value="boiler">Boiler room</option>
        </select><ChevronDown />
      </label>
      <div className="notification-tool">
        <button className="bell-trigger" aria-label="Notifications" ref={alerts} aria-expanded={panel === "alerts"}
          onClick={() => setPanel(panel === "alerts" ? null : "alerts")}>
          <Bell />{pending.length > 0 && <i />}
        </button>
        {panel === "alerts" && (
          <section className="tool-panel alert-panel" aria-label="Notifications">
            <div className="tool-panel-head"><h2>Notifications</h2><button aria-label="Close notifications" onClick={closePanel}><X /></button></div>
            {pending.length ? pending.map(item => (
              <button className="alert-row" key={item.key} onClick={() => { closePanel(); openFinding(item.key); }}>
                <span>{item.title}</span><small>{item.status}</small>
              </button>
            )) : <p>All caught up.</p>}
          </section>
        )}
      </div>
      <button className="profile-trigger" aria-label={`Profile settings for ${name}`} onClick={() => { setPanel(null); openSettings(); }}>
        <span className="profile-avatar">{initials}</span><span className="profile-name">{name}</span><ChevronDown />
      </button>
    </div>
  );
}
