"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useState, type ReactNode } from "react";
import { FolderKanban, LogOut, ScanLine, Settings, Sparkles, Video } from "lucide-react";
import { Drawer, useSaved } from "./Shared";

const Profile = createContext({ name: "Surveyor", openSettings: () => {} });
export const useProfile = () => useContext(Profile);

const nav = [
  { href: "/projects", label: "Projects", Icon: FolderKanban },
  { href: "/agent", label: "Site visit agent", Icon: Sparkles },
  { href: "/record", label: "Capture", Icon: ScanLine },
  { href: "/upload", label: "Video to 3D", Icon: Video },
];

export default function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [name, saveName] = useSaved("plenum:profile-name", "Surveyor");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => Array.from(w)[0]).join("").toUpperCase();
  function openSettings() {
    setDraft(name);
    setEditing(true);
  }
  async function signOut() {
    await fetch("/login/session", { method: "DELETE" }).catch(() => {});
    window.location.assign("/login");
  }
  if (path.startsWith("/share") || path.startsWith("/login")) {
    return <Profile.Provider value={{ name, openSettings }}>{children}</Profile.Provider>;
  }
  return (
    <Profile.Provider value={{ name, openSettings }}>
      <div className="app-shell">
        <aside className="site-sidebar">
          <Link href="/projects" className="brand" aria-label="Plenum home">
            <img src="/plenum.svg" width="26" height="28" alt="" />
            <span>Plenum</span>
          </Link>
          <nav aria-label="Main navigation">
            {nav.map(({ href, label, Icon }) => (
              <Link key={href} href={href} title={label} aria-current={path.startsWith(href) ? "page" : undefined}>
                <Icon /><span>{label}</span>
              </Link>
            ))}
          </nav>
          <div className="sidebar-foot">
            <div className="demo-note"><b>Demo workspace</b><span>Scripted, fictional customer data</span></div>
            <button className="profile" onClick={openSettings} aria-label={`Settings for ${name}`}>
              <span className="avatar">{initials}</span>
              <span className="profile-name">{name}<small>Planner</small></span>
              <Settings />
            </button>
            <button className="signout-btn" onClick={signOut} title="Sign out" aria-label="Sign out">
              <LogOut /><span>Sign out</span>
            </button>
          </div>
        </aside>
        <div className="app-content">{children}</div>
      </div>
      {editing && (
        <Drawer title="Settings" close={() => setEditing(false)}>
          <form className="stack" onSubmit={(event) => {
            event.preventDefault();
            if (!draft.trim()) return;
            saveName(draft.trim());
            setEditing(false);
          }}>
            <label className="field">Display name<input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={48} required /></label>
            <p className="hint">Shown as the author of your checklist corrections.</p>
            <button className="btn primary" disabled={!draft.trim()}>Save changes</button>
            <button className="btn" type="button" onClick={signOut}><LogOut />Sign out</button>
          </form>
        </Drawer>
      )}
    </Profile.Provider>
  );
}
