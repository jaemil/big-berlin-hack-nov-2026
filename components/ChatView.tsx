"use client";
import { useEffect, useRef, useState } from "react";
import { RiArrowUpLine as ArrowUp, RiRobot2Line as AgentIcon, RiStopFill as Square, RiDeleteBinLine as Trash2 } from "@remixicon/react";
import { fieldLabel, segments } from "../lib/checklist";
import { inScope, projects } from "../lib/demo";
import { RECENT_KEY, useProfile, type Recent } from "./AppShell";
import { useSaved } from "./Shared";
import { useReview } from "./useReview";

type Msg = { role: "user" | "assistant"; content: string; error?: boolean };

const starters = [
  "What is still open before Lindenstraße 24 can go to planning?",
  "Where does the homeowner contradict what we saw on site?",
  "Summarise the kitchen table conversation in five points.",
  "Which projects need my attention today?",
];

export default function ChatView() {
  const { name } = useProfile();
  const review = useReview();
  const [messages, setMessages] = useSaved<Msg[]>("plenum:chat:v1", []);
  const [opened] = useSaved<Recent[]>(RECENT_KEY, []);
  // The three projects opened last; filled up from the project list on a fresh browser.
  const recent = [...opened, ...projects.filter((p) => !opened.some((r) => r.id === p.id)).map((p) => ({ id: p.id, label: p.address, thumb: p.thumb }))].slice(0, 3);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages]);
  useEffect(() => () => abort.current?.abort(), []);

  // The planner's own checklist state, so answers reflect corrections made in this browser.
  function reviewState() {
    const lines = [`Required tasks done: ${review.done} of ${review.total}. Open flags: ${review.openFlags.map((f) => f.title).join("; ") || "none"}.`];
    for (const seg of segments.filter(inScope)) {
      for (const f of seg.fields) {
        const c = review.get(f.key);
        const value = c.answer ?? c.options?.join(", ") ?? c.option ?? "";
        lines.push(`- ${fieldLabel(f)}: ${c.status}${value ? `, ${value}` : ""} (${c.source === "human" ? `set by ${c.author || "planner"}` : c.source === "ai" ? "agent suggestion" : "empty"})`);
      }
    }
    return lines.join("\n");
  }

  async function send(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    const history: Msg[] = [...messages.filter((m) => !m.error), { role: "user", content: question }];
    setMessages([...history, { role: "assistant", content: "" }]);
    setDraft("");
    setBusy(true);
    const controller = new AbortController();
    abort.current = controller;
    const answer = (content: string, error = false) => setMessages([...history, { role: "assistant", content, error }]);
    let got = "";
    try {
      const res = await fetch("/chat-api", {
        method: "POST", signal: controller.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history.map(({ role, content }) => ({ role, content })), review: reviewState() }),
      });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || `The chat request failed (${res.status}).`);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        got += decoder.decode(value, { stream: true });
        answer(got);
      }
      if (!got.trim()) throw new Error("The agent returned an empty answer.");
    } catch (err) {
      if (controller.signal.aborted) answer(got || "Stopped.", !got);
      else answer(err instanceof Error ? err.message : "The chat request failed.", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="chat">
      <h1 className="sr-only">Chat</h1>
      {messages.length > 0 && (
        <button className="icon-btn chat-clear" aria-label="Clear chat" title="Clear chat" onClick={() => { abort.current?.abort(); setMessages([]); }}><Trash2 /></button>
      )}

      <div className="chat-scroll">
        <div className="chat-thread">
          {messages.length === 0 ? (
            <div className="chat-empty">
              <div className="chat-recent">
                {recent.map((r) => (
                  <button key={r.id} onClick={() => send(`Where does ${r.label} stand, and what is still open?`)} title={`Ask about ${r.label}`}>
                    <img src={r.thumb} alt="" />
                    <span>{r.label}</span>
                  </button>
                ))}
              </div>
              <h2>Ask about any site visit, {name.split(" ")[0]}</h2>
              <p className="lede">The agent reads all {projects.length} projects, every recording and transcript, the rooms, the checklist with your corrections, the flags and the proposal.</p>
              <div className="chat-starters">
                {starters.map((s) => <button key={s} onClick={() => send(s)}>{s}</button>)}
              </div>
            </div>
          ) : messages.map((m, i) => (
            <div key={i} className={"chat-msg " + m.role + (m.error ? " error" : "")}>
              {m.role === "assistant" && <span className="avatar sm consultant"><AgentIcon /></span>}
              <div className="chat-bubble">
                {m.content || <span className="chat-typing"><i /><i /><i /></span>}
              </div>
            </div>
          ))}
          <div ref={end} />
        </div>
      </div>

      <form className="chat-composer" onSubmit={(e) => { e.preventDefault(); send(draft); }}>
        <textarea
          value={draft} rows={1} placeholder="Ask about a project, a recording or the checklist" aria-label="Message"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft); } }}
        />
        {busy
          ? <button type="button" className="chat-send" aria-label="Stop" onClick={() => abort.current?.abort()}><Square /></button>
          : <button className="chat-send" aria-label="Send" disabled={!draft.trim()}><ArrowUp /></button>}
      </form>
    </main>
  );
}
