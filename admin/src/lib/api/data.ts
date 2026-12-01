// The admin data layer (backend: procintel.api.routes.data, procintel.datasource): types and calls.
import { call } from "./client";

export type Health = "ok" | "warn" | "fail" | "unknown" | "off" | "planned" | "running";

export interface CheckResult { table: string; check: string; status: "pass" | "fail" | "known" | "warn"; detail: string }
export interface ContractCheck {
  version: string;
  source: string;
  ok: boolean;
  counts?: { pass: number; fail: number; known: number; warn: number };
  results?: CheckResult[];
  error?: string;
  asOf?: string | null;
  tables?: number;
  checkedAt: string;
  seconds: number;
}

export interface DataSourceInfo {
  name: string;
  selected: boolean;
  configured: boolean;
  lastCheck: ContractCheck | null;
  store?: string; path?: string | null;            // local
  folder?: string | null;                          // parquet
  host?: string | null; schema?: string | null; warehouse?: string | null; tokenVar?: string; tokenSet?: boolean;   // databricks
}

export interface ContractTable {
  name: string; topic: string; description: string; builtBy: string; key: string[];
  columns: Record<string, string>; knownIssues: Record<string, string>;
}

export interface SyncStep { step: string; seconds: number; detail: string }
export interface SyncRun {
  id: string; started_at: string; finished_at: string | null; source: string; contract: string;
  mode: "apply" | "dry-run"; status: "running" | "applied" | "dry-run" | "refused" | "failed"; as_of: string | null;
  contract_counts: { pass: number; fail: number; known: number; warn: number } | null;
  tables: Record<string, { current: number | null; incoming: number | null }> | null;
  steps: SyncStep[]; error: string | null;
}

export interface CoverageGap { source: string; gap: string; numbers: Record<string, unknown>; meaning: string }
export interface CoverageRow { source: string; table: string; region: string; year: number | null; measure: string; value: number }
export interface Coverage { builtAt: string; rows: CoverageRow[]; gaps: CoverageGap[]; langs: Record<string, number> }

export interface FlowNode { id: string; layer: string; label: string; status: Health; detail: string; selected?: boolean; [k: string]: unknown }
export interface FlowEdge { from: string; to: string; label: string; active: boolean }

export interface DataConnector {
  name: string; source: string; mode: string; every: string; enabled: boolean; failures: number; due: boolean;
  lastRead: string | null; nextRead: string | null;
  lastSuccess: { at: string; items: number; events: number; note: string | null } | null;
  lastError: { at: string; message: string } | null;
}

export interface DataJob { id: string; kind: string; status: string; reason: string; created_at: string; started_at: string | null; finished_at: string | null; error: string | null }

export interface IntakeState {
  on: boolean; by: string | null; at: string | null; reason: string | null;
  held: { id: string; kind: string; reason: string }[];
}

export interface ModelTable {
  name: string; topic: string; kind: string; target: string; description: string; builtBy: string; key: string[];
  columns: Record<string, string>; present: boolean; rows: number | null; standardColumns: string[];
}
export interface ModelReference {
  from: string; column: string; to: string; toColumn: string; note: string | null; rowsSet: number | null; orphans: number | null;
}
export interface DataModel {
  version: string; source: string; kinds: Record<string, string>; tables: ModelTable[]; references: ModelReference[];
}

export type TargetStatus = "have" | "partial" | "missing";
export interface TargetNode {
  id: string; layer: string; label: string; status: TargetStatus; detail: string; today: string; missing: string;
  items: string[]; doc: string | null; paused: boolean;
}
export interface TargetEdge { from: string; to: string; label: string }
export interface TargetArchitecture {
  about: { title?: string; summary?: string; outcomes?: string[]; stakeholders?: string; platform?: string };
  layers: { id: string; label: string; band?: boolean }[]; nodes: TargetNode[]; edges: TargetEdge[];
  counts: Record<string, number>; intakeOn: boolean; file: string; version: string;
  updated: { by: string; at: string } | null;
}
/** What the edit mode sends: the parts and arrows, and the version it started from. */
export interface TargetEdit {
  version: string;
  nodes: Omit<TargetNode, "paused">[];
  edges: TargetEdge[];
}

export interface DataOverview {
  generatedAt: string;
  selectedSource: string;
  contract: { version: string; versions: string[]; error: string | null; tables: ContractTable[] };
  sources: DataSourceInfo[];
  serving: { backend: string; asOf?: string | null; tables?: number; rows?: number; sizeMB?: number; rollbackCopy?: string | null;
    contractRows?: Record<string, number | null>; error?: string };
  vectorStore: { backend: string; url: string | null };
  syncs: SyncRun[];
  refresh: { startedAt: string; finishedAt: string | null; status: string; error: string | null; steps: { step: string; seconds: number }[] } | null;
  connectors: DataConnector[];
  jobs: DataJob[];
  coverage: Coverage | null;
  versions: Record<string, { versions: number; current: number; removed: number; since: string }>;
  intake: IntakeState;
  graph: { layers: string[]; nodes: FlowNode[]; edges: FlowEdge[] };
}

export const dataApi = {
  overview: () => call<DataOverview>("/data/overview"),
  check: (source: string) => call<ContractCheck>(`/data/sources/${encodeURIComponent(source)}/check`, { method: "POST" }),
  sync: (source: string, apply: boolean) =>
    call<{ queued: string | null; note: string | null }>("/data/sync", { method: "POST", body: JSON.stringify({ source, apply }) }),
  syncs: () => call<{ syncs: SyncRun[] }>("/data/syncs"),
  model: () => call<DataModel>("/data/model"),
  target: () => call<TargetArchitecture>("/data/target"),
  saveTarget: (edit: TargetEdit) => call<TargetArchitecture>("/data/target", { method: "PUT", body: JSON.stringify(edit) }),
  intake: () => call<IntakeState>("/data/intake"),
  setIntake: (on: boolean, reason?: string) =>
    call<IntakeState>("/data/intake", { method: "POST", body: JSON.stringify({ on, reason: reason || null }) }),
};
