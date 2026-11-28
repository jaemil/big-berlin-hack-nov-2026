"use client";
import { useEffect, useMemo, useState } from "react";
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

export type Edit = Answer & { author?: string; at?: string };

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
      if (r?.current.source === "human") {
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

  function correct(key: string, edit: Answer & { photo?: string; options?: string[] }, file?: File) {
    const f = fieldByKey.get(key)!;
    const entry: Edit = { ...edit, author: name, at: new Date().toISOString() };
    if (file) {
      const url = URL.createObjectURL(file);
      setPhotos((p) => ({ ...p, [key]: url }));
      entry.attachment = file.name;
      entry.photo = undefined;
    }
    save((e) => ({ ...e, [key]: entry }));
    if (remote === null) return;
    saveCorrection(f.itemId, f.partId || undefined, toValue(f.itemId, entry), entry.status, name).then(
      (field) => setRemote((r) => ({ ...r, [key]: field })),
      (err) => {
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
  }

  return {
    get, done, total: automatable.length, signatures: signatures.length, attention, openFlags, flagOpen,
    correct, reset, online: remote ? true : remote === null ? false : undefined, editCount: Object.keys(edits).length,
  };
}
export type Review = ReturnType<typeof useReview>;
