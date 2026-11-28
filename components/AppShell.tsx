"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useState, type ReactNode } from "react";
import { LayoutDashboard, ScanLine, Settings, Video } from "lucide-react";
import { Drawer, useSaved } from "./Shared";

const Profile = createContext({ name: "Surveyor", openSettings: () => {} });
export const useProfile = () => useContext(Profile);

export default function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [name, saveName] = useSaved("plenum:profile-name", "Surveyor");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  function openSettings() {
    setDraft(name);
    setEditing(true);
  }
  return (
    <Profile.Provider value={{ name, openSettings }}>
      <div className="app-shell">
        <aside className="site-sidebar">
          <Link href="/workspace" className="brand" aria-label="Plenum">
            <img src="/plenum.svg" width="30" height="32" alt="" />
            <span>Plenum</span>
          </Link>
          <nav aria-label="Main navigation">
            <Link href="/workspace" aria-label="Workspace" title="Workspace" aria-current={path === "/workspace" ? "page" : undefined}>
              <LayoutDashboard /><span>Workspace</span>
            </Link>
            <Link href="/record" aria-label="Capture" title="Capture" aria-current={path === "/record" ? "page" : undefined}>
              <ScanLine /><span>Capture</span>
            </Link>
            <Link href="/upload" aria-label="Upload video" title="Upload video" aria-current={path === "/upload" ? "page" : undefined}>
              <Video /><span>Upload video</span>
            </Link>
          </nav>
          <button className="settings-link" aria-label="Settings" title="Settings" onClick={openSettings}>
            <Settings /><span>Settings</span>
          </button>
        </aside>
        <div className="app-content">{children}</div>
      </div>
      {editing && (
        <Drawer title="Settings" close={() => setEditing(false)}>
          <form onSubmit={(event) => {
            event.preventDefault();
            if (!draft.trim()) return;
            saveName(draft.trim());
            setEditing(false);
          }}>
            <label>Display name<input value={draft} onChange={e => setDraft(e.target.value)} maxLength={48} required /></label>
            <button className="primary" disabled={!draft.trim()}>Save changes</button>
          </form>
        </Drawer>
      )}
    </Profile.Provider>
  );
}
