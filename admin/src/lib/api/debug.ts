// The Debugging tab's calls (backend: procintel.api.routes.debug, engine: procintel.debugrun). Kept apart from
// client.ts so this area's types and calls live in one place. All routes need the admin role.
import { API_BASE, call } from "./client";

/** POST JSON; a 400 answer's message is thrown as the error (e.g. "run the document's stages first"). */
async function send<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error ?? `failed (${res.status})`);
  return out as T;
}

/** One stage as the canvas draws it: its definition plus its result so far. */
export interface DebugStage {
  id: string;
  name: string;
  number: number;
  part: "document" | "question";
  does: string;                                   // one sentence: what the stage does
  status: "waiting" | "running" | "done" | "failed" | "stopped";
  started?: string | null;
  ms?: number | null;                             // how long it took
  params?: Record<string, unknown> | null;        // the settings actually used
  summary?: Record<string, unknown> | null;       // a few numbers and notes
  error?: string | null;
  progress?: { done: number; total: number; note: string } | null;
}

export type RunStatus = "ready" | "running" | "paused" | "done" | "failed" | "stopped" | "interrupted";

export interface DebugRun {
  run_id: string;
  created: string;
  way: "upload" | "corpus";
  filename: string | null;
  doc_id: string | null;
  title: string | null;
  matched_doc_id: string | null;
  doc_type: string | null;
  has_pdf: boolean | null;
  bank_text: boolean | null;
  page_sizes: { width: number; height: number }[] | null;   // PDF points, for drawing boxes over page pictures
  error: string | null;
  question: string | null;                        // the question asked of this document, once one has been
  status: RunStatus;
  stages: DebugStage[];
}

/** A run as listed: its description only. */
export type DebugRunListing = Pick<DebugRun, "run_id" | "created" | "way" | "filename" | "doc_id" | "title" | "status">;

export interface CorpusReport {
  doc_id: string;
  title: string | null;
  doc_type: string | null;
  project_id: string | null;
  doc_date: string | null;
  has_text: boolean;
  has_pdf: boolean;
}

export interface ItemsPage<T> {
  items: T[];
  total: number;
  offset: number;
}

// --- each stage's outputs (the backend's items) -----------------------------------------------------------------

export interface PageText { page: number; ours: string | null; world_bank: string | null; similarity: number | null }
export interface TableItem {
  n: number; page: number; caption: string | null; bbox: [number, number, number, number] | null;
  rows: string[][]; n_rows: number; n_cols: number; markdown: string; passages: number; searched: boolean;
}
export interface FigureItem {
  n: number; page: number; bbox: [number, number, number, number]; caption: string | null;
  description: string | null; description_error: string | null; searched: boolean;
}
export interface PassageItem {
  seq: number; section: string; para: string | null; kind: string; text: string; n_chars: number;
  page: number | null; searched: boolean; parents: string[] | null;
}
export interface IdentifyItem { opening: string; scores: Record<string, number> | null }

/** One language-model call as recorded by the backend (core.llm.record): exactly what was sent and what came back. */
export interface LlmCall {
  model: string; system: string; user: string; reply: string; seconds: number;
  temperature: number | null; max_tokens: number | null;
}
export interface EmbeddingItem { seq: number; section: string; kind: string; norm: number; first_values: number[] }
export interface TaggingItem {
  seq: number; section: string; para: string | null; text: string; tag: string; confidence: number;
  probs: Record<string, number>;
  check: { problem: boolean | null; kind: string | null; error: string | null; calls: LlmCall[] } | null;
}
/** A passage as the question stages show it (seq: its number in stage 6's list). */
export interface PassageRef {
  seq: number; section: string; para: string | null; kind: string; text: string;
  score?: number; via?: string; number?: number;
}
export type RetrievalItem =
  | { query: string; bm25: number[]; vector: number[] | null; fused: PassageRef[] }
  | { query: null; merged: PassageRef[] };
export type EvidenceItem = ({ kept: boolean } & PassageRef) | { calls: LlmCall[] };
export interface PromptItem { system: string; user: string; numbered: PassageRef[] }
export interface AnswerItem { text: string; kept: boolean; citations?: number[]; why?: string; how?: string }

// --- calls --------------------------------------------------------------------------------------------------------

const enc = encodeURIComponent;

export const debugApi = {
  corpus: (q = "") => call<{ reports: CorpusReport[] }>(`/debug/corpus?q=${enc(q)}`),
  runs: () => call<{ runs: DebugRunListing[] }>("/debug/runs"),
  run: (id: string) => call<DebugRun>(`/debug/runs/${enc(id)}`),
  fromCorpus: (docId: string) =>
    call<DebugRun>("/debug/runs/corpus", { method: "POST", body: JSON.stringify({ doc_id: docId }) }),
  /** A run for an uploaded PDF. Sent as a form, so the JSON content type of `call` is not used. */
  async fromUpload(file: File): Promise<DebugRun> {
    const form = new FormData();
    form.append("file", file);
    const res = await fetch(`${API_BASE}/debug/runs`, { method: "POST", body: form });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error ?? `upload failed (${res.status})`);
    return out as DebugRun;
  },
  ask: (id: string, question: string) =>
    send<DebugRun>(`/debug/runs/${enc(id)}/ask`, { question }),
  control: (id: string, action: "play" | "pause" | "step" | "reset") =>
    call<DebugRun>(`/debug/runs/${enc(id)}/${action}`, { method: "POST" }),
  remove: (id: string) => call<{ deleted: string }>(`/debug/runs/${enc(id)}`, { method: "DELETE" }),
  items: <T>(id: string, stage: string, offset = 0, limit = 500) =>
    call<ItemsPage<T>>(`/debug/runs/${enc(id)}/stages/${enc(stage)}/items?offset=${offset}&limit=${limit}`),
  pageImage: (id: string, page: number) => `${API_BASE}/debug/runs/${enc(id)}/pages/${page}.png`,
  figureImage: (id: string, n: number) => `${API_BASE}/debug/runs/${enc(id)}/figures/${n}.png`,
};
