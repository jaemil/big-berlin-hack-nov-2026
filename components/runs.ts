"use client";
import { useSaved } from "./Shared";
import type { Product } from "../lib/demo";

export type SourceKind = "video" | "audio" | "transcript" | "photo";
export type Source = { name: string; kind: SourceKind; size: number; duration?: number; lines?: number; sample?: boolean };

/** A site-visit agent run stored in browser history and linked to a backend visit_id. */
export type Run = {
  id: string;
  visitId?: string;
  customer: string;
  address: string;
  products: Product[];
  sources: Source[];
  started: number;
  finished?: number;
  thumb?: string;
};

export const useRuns = () => useSaved<Run[]>("plenum:runs:v1", []);
