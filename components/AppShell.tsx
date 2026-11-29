"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { RiArrowRightSLine as ChevronRight, RiFolderLine as Folder, RiKanbanView2 as FolderKanban, RiFolderOpenLine as FolderOpen, RiChat3Line as MessageSquare, RiSideBarFill as PanelLeftClose, RiSideBarFill as PanelLeftOpen, RiSettings4Line as Settings, RiLogoutBoxRLine as LogOut } from "@remixicon/react";
import { projects } from "../lib/demo";
import { listVisits, VISIT_ID, type RemoteVisit } from "../lib/backend";
import { useRuns } from "./runs";
import { Drawer, useSaved } from "./Shared";

const Profile = createContext({ name: "Surveyor", openSettings: () => {} });
export const useProfile = () => useContext(Profile);

export type Recent = { id: string; label: string; thumb: string };
export const RECENT_KEY = "plenum:recent-projects";

/** True below the width where the sidebar no longer fits expanded. */
function useNarrow() {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 1080px)");
    const sync = () => setNarrow(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  return narrow;
}

/**
 * Sidebar adapted from BoardUI's free Sidebar block (MIT, https://github.com/BoardUI/boardui):
 * the floating panel, 36px rows, the selected pill, tree rows with guide lines and the
 * 60px collapsed rail whose labels morph away. Recoloured with Plenum's palette.
 */
export default function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [name, saveName] = useSaved("plenum:profile-name", "Surveyor");
  const [folded, setFolded] = useSaved("plenum:sidebar-folded", false);
  const [open, setOpen] = useSaved("plenum:sidebar-projects-open", true);
  const [runs] = useRuns();
  const [remote, setRemote] = useState<RemoteVisit[]>([]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const narrow = useNarrow();
  const [ready, setReady] = useState(false); // no fold animation while the saved state loads
  useEffect(() => {
    const id = setTimeout(() => setReady(true), 150);
    return () => clearTimeout(id);
  }, []);
  const rail = folded || narrow;
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => Array.from(w)[0]).join("").toUpperCase();

  useEffect(() => {
    listVisits().then(setRemote, () => {});
  }, []);

  // Same set the projects overview lists: your runs, backend visits, then the demo projects.
  const folders = useMemo(() => {
    const seen = new Set<string>();
    const list: { id: string; label: string; hint: string; thumb: string }[] = [];
    for (const r of runs) {
      if (!r.visitId || seen.has(r.visitId)) continue;
      seen.add(r.visitId);
      list.push({ id: r.visitId, label: r.address || r.customer || "Site visit", hint: r.customer || "Site visit", thumb: r.thumb ?? "/rooms/utility/overview.webp" });
    }
    for (const v of remote) {
      if (v.visit_id === VISIT_ID || seen.has(v.visit_id)) continue;
      seen.add(v.visit_id);
      list.push({ id: v.visit_id, label: v.address || "Site visit", hint: "Site visit", thumb: "/rooms/utility/overview.webp" });
    }
    for (const p of projects) list.push({ id: p.id, label: p.address, hint: `${p.customer} · ${p.city}`, thumb: p.thumb });
    return list;
  }, [runs, remote]);

  // Remember the projects opened last; the chat start screen shows them.
  const [, setRecent] = useSaved<Recent[]>(RECENT_KEY, []);
  useEffect(() => {
    const id = path.startsWith("/projects/") ? decodeURIComponent(path.slice("/projects/".length)) : "";
    const f = folders.find((x) => x.id === id);
    if (!f) return;
    setRecent((list) => (list[0]?.id === f.id && list[0].label === f.label ? list : [{ id: f.id, label: f.label, thumb: f.thumb }, ...list.filter((r) => r.id !== f.id)].slice(0, 6)));
  }, [path, folders, setRecent]);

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
  const onOverview = path === "/projects";
  const inProject = path.startsWith("/projects/");
  const treeOpen = open && !rail;
  return (
    <Profile.Provider value={{ name, openSettings }}>
      <div className="app-shell">
        <aside className={"site-sidebar" + (rail ? " rail" : "") + (ready ? " ready" : "")}>
          <div className="bui-panel">
            <div className="bui-head">
              <Link href="/projects" className="brand" aria-label="Plenum home">
                <img src="/plenum.svg" width="26" height="28" alt="" />
                <span className="bui-label">Plenum</span>
              </Link>
              <button
                type="button" className="bui-toggle"
                aria-label={rail ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!rail}
                onClick={() => setFolded(!folded)}
              >
                {rail ? <PanelLeftOpen /> : <PanelLeftClose />}
              </button>
            </div>

            <nav className="bui-nav" aria-label="Main navigation">
              <div className="bui-group">
                <Link
                  href="/projects" title={rail ? "Projects" : undefined}
                  className={"bui-row" + (inProject ? " within" : "")}
                  aria-current={onOverview ? "page" : undefined}
                >
                  <FolderKanban />
                  <span className="bui-label">Projects</span>
                </Link>
                <button
                  type="button" className={"bui-chevron" + (open ? " open" : "")}
                  aria-label={open ? "Hide project folders" : "Show project folders"} aria-expanded={open}
                  aria-controls="sidebar-projects" tabIndex={rail ? -1 : 0}
                  onClick={() => setOpen(!open)}
                >
                  <ChevronRight />
                </button>
              </div>
              <div className={"bui-fold" + (treeOpen ? "" : " closed")} inert={!treeOpen}>
                <ul className="bui-tree" id="sidebar-projects">
                  {folders.map((f) => {
                    const current = path === `/projects/${f.id}`;
                    return (
                      <li key={f.id}>
                        <Link href={`/projects/${f.id}`} className="bui-row" title={f.hint} aria-current={current ? "page" : undefined}>
                          {current ? <FolderOpen /> : <Folder />}
                          <span className="bui-text">{f.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
              <Link href="/chat" className="bui-row" title={rail ? "Chat" : undefined} aria-current={path.startsWith("/chat") ? "page" : undefined}>
                <MessageSquare />
                <span className="bui-label">Chat</span>
              </Link>
            </nav>

            <div className="sidebar-foot">
              <div className={"bui-fold" + (rail ? " closed" : "")}>
                <div><div className="demo-note"><b>Demo workspace</b><span>Scripted, fictional customer data</span></div></div>
              </div>
              <button className="profile" onClick={openSettings} aria-label={`Settings for ${name}`}>
                <span className="avatar">{initials}</span>
                <span className="bui-label"><span className="profile-name">{name}<small>Planner</small></span></span>
                <span className="bui-label bui-end"><Settings /></span>
              </button>
              <button className="bui-row" type="button" onClick={signOut} title={rail ? "Sign out" : undefined} aria-label="Sign out">
                <LogOut />
                <span className="bui-label">Sign out</span>
              </button>
            </div>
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
