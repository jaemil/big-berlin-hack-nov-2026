"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSaved } from "./Shared";
import { useProfile } from "./AppShell";
import { fieldByKey, fields as allFields, resolved, segmentOf, type Field, type Status } from "../lib/checklist";
import { flags, inScope, suggestions, type Flag, type Suggestion } from "../lib/demo";

// Only the checklist segments that belong to this project count.
const fields = allFields.filter((f) => inScope(segmentOf.get(f.key)!));
const automatable = fields.filter((f) => f.required && !f.signature);
const signatures = fields.filter((f) => f.signature && f.required);
const scoped = new Set(fields.map((f) => f.key));
import { fetchFields, saveCorrection, toAnswer, toValue, type Answer, type RemoteField } from "../lib/backend";

// `synced: false` until the backend confirms the save; such edits win over older synced corrections.
export type Edit = Answer & { author?: string; at?: string; synced?: boolean };

export type Current = {
  field: Field;
  status: Status;
  answer?: string;
  option?: string;
  options?: string[];
  photo?: string;
  source: "ai" | "human" | "none";
  author?: string;
  at?: string;
  ai?: Suggestion;
  attention: boolean; // shown under "Needs attention"
};

const optionText = (f: Field, id?: string) => f.options.find((o) => o.id === id)?.text;

export function useReview() {
  const [edits, save] = useSaved<Record<string, Edit>>("plenum:edits:v2", {});
  const [remote, setRemote] = useState<Record<string, RemoteField> | null>();
  const [photos, setPhotos] = useState<Record<string, string>>({}); // local uploads, this tab only
  const { name } = useProfile();
  const latest = useRef<Record<string, string>>({}); // newest edit per field; older save responses are ignored

  // The share page runs in another tab and saves the customer's answers there; pick them up here.
  useEffect(() => {
    const sync = (e: StorageEvent) => { if (e.key === "plenum:edits:v2") save(e.newValue ? JSON.parse(e.newValue) : {}); };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [save]);

  useEffect(() => {
    fetchFields().then(
      (f) => setRemote((r) => ({ ...f, ...r })),
      () => setRemote((r) => r ?? null),
    );
  }, []);

  const current = useMemo(() => {
    const out = new Map<string, Current>();
    for (const f of allFields) {
      const ai = suggestions[f.key];
      const r = remote?.[f.key];
      let edit: Edit | undefined = edits[f.key];
      if (r?.current.source === "human" && edit?.synced !== false) {
        edit = { ...toAnswer(r, (id) => optionText(f, id)), author: r.current.author, at: r.current.version_at };
      }
      let c: Current;
      if (edit) {
        c = {
          field: f, status: edit.status, answer: edit.answer, option: edit.option, options: edit.options,
          photo: photos[f.key] ?? edit.photo, source: "human", author: edit.author, at: edit.at, ai, attention: false,
        };
      } else if (ai) {
        c = { field: f, status: r?.current.status ?? ai.status, answer: ai.answer, option: ai.option, options: ai.options, photo: ai.photo, source: "ai", ai, attention: false };
      } else {
        c = { field: f, status: r?.current.status ?? "missing", source: "none", attention: false };
      }
      c.attention = scoped.has(f.key) && !f.signature && (c.status === "conflict" || c.status === "needs_human" || (f.required && !resolved(c.status)));
      out.set(f.key, c);
    }
    return out;
  }, [edits, remote, photos]);

  const get = (key: string) => current.get(key)!;
  const done = automatable.filter((f) => resolved(get(f.key).status)).length;
  const attention = fields.filter((f) => get(f.key).attention);
  const flagOpen = (flag: Flag) => flag.fields.some((k) => !resolved(get(k).status));
  const openFlags = flags.filter(flagOpen);

  /** `author` defaults to the signed-in profile; the share page passes "Customer". */
  function correct(key: string, edit: Answer & { photo?: string; options?: string[] }, file?: File, author = name) {
    const f = fieldByKey.get(key)!;
    const entry: Edit = { ...edit, author, at: new Date().toISOString(), synced: false };
    latest.current[key] = entry.at!;
    if (photos[key]) URL.revokeObjectURL(photos[key]);
    const url = file ? URL.createObjectURL(file) : undefined;
    setPhotos((p) => {
      const { [key]: _, ...rest } = p;
      return url ? { ...rest, [key]: url } : rest;
    });
    if (file) {
      entry.attachment = file.name;
      entry.photo = undefined;
    }
    save((e) => ({ ...e, [key]: entry }));
    if (remote === null) return;
    saveCorrection(f.itemId, f.partId || undefined, toValue(f.itemId, entry), entry.status, author).then(
      (field) => {
        if (latest.current[key] !== entry.at) return;
        setRemote((r) => ({ ...r, [key]: field }));
        save((e) => (e[key]?.at === entry.at ? { ...e, [key]: { ...e[key], synced: true } } : e));
      },
      (err) => {
        if (latest.current[key] !== entry.at) return;
        console.warn("Correction kept locally; backend unavailable", err);
        setRemote((r) => {
          if (!r) return r;
          const { [key]: _, ...rest } = r;
          return rest;
        });
      },
    );
  }

  function reset() {
    save({});
    setPhotos({});
    try {
      localStorage.removeItem("plenum:share-answers:v1"); // the customer's answers on the share page
    } catch {}
  }

  return {
    get, done, total: automatable.length, ready: done === automatable.length && !openFlags.length, signatures: signatures.length, attention, openFlags, flagOpen,
    correct, reset, online: remote ? true : remote === null ? false : undefined, editCount: Object.keys(edits).length,
  };
}
export type Review = ReturnType<typeof useReview>;
