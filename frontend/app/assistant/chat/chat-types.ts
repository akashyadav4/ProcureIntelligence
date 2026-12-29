/** The chat part of the PRISM API contract, v0.5. Names and shapes match it, except where a comment says "not in the
    contract": those fields come from Ask PRISM. */
export type Conversation = {
  id: string;
  title: string;
  updated_at: string;
  /** Not in the contract: a chat about a draft package, and a chat that can plan its tender. */
  packageChat?: boolean;
  planning?: boolean;
};

export type Citation = {
  number: number;
  source_type: "document" | "dataset";
  title: string;
  /** Not in the contract: the address of the document. */
  url?: string;
  document_id?: string | null;
  locator?: string;
  passage?: string;
  query?: { dataset: string; measure: string; group_by: string; period?: string } | null;
  as_of?: string | null;
};

export type Column = { key: string; label: string; type: "string" | "number" | "date" | "country" | "region"; unit?: string | null };
export type TableData = { columns: Column[]; rows: Record<string, unknown>[]; total_rows?: number; truncated?: boolean };

type BlockBase = { id: string; title: string; description: string; citation_numbers: number[]; as_of?: string | null; claim_id?: string | null };
export type TableBlock = BlockBase & { type: "table"; data: TableData };
export type ChartBlock = BlockBase & {
  type: "chart";
  chart_type: "bar" | "stacked_bar" | "line" | "area" | "scatter" | "pie" | "range";
  x: string;
  y: string[];
  series?: string | null;
  data: TableData;
};
export type MapBlock = BlockBase & {
  type: "map";
  level: "country" | "region";
  value_label?: string | null;
  unit?: string | null;
  places: { label: string; code?: string | null; value?: number | null }[];
  truncated?: boolean;
};
export type MetricBlock = BlockBase & {
  type: "metric";
  value: number;
  value_high?: number | null;
  unit?: string | null;
  compared_with?: { label: string; value: number } | null;
};
/** The contract also has `graph`, which is on hold: it shows as its description. */
export type AnswerBlock = TableBlock | ChartBlock | MapBlock | MetricBlock | (BlockBase & { type: "graph" });

export type Answer = {
  id: string;
  status: "answered" | "no_answer" | "blocked";
  text: string;
  language: string;
  citations: Citation[];
  conflicts?: { summary: string; used?: string; conflict_id?: string | null }[];
  follow_ups?: string[];
  claim_id?: string | null;
  blocks: AnswerBlock[];
  output_note?: string | null;
};

export type Feedback = "helpful" | "not_helpful";
export type Message = { id: string; role: "user" | "assistant"; text: string; answer?: Answer | null; feedback?: Feedback | null; created_at: string; /** Not in the contract: a made-up answer that an earlier version saved. */ sample?: boolean };
export type Output = "auto" | "text" | "table" | "chart" | "map";
export type Evidence = { id: string; reason: string; checks: string[]; citations: Citation[] };

/** What a reply reports on its way: a stage, a finished paragraph, a page to open, or a problem to mention. */
export type Progress = {
  stage: (stage: string) => void;
  text?: (paragraph: string) => void;
  open?: (href: string) => void;
  notice?: (text: string) => void;
};

/** What the chat page needs, from the PRISM API or from Ask PRISM. */
export type ChatService = {
  /** Answers come from Ask PRISM: text from the reports, page commands, and no output choice or feedback. */
  reports: boolean;
  maxLength: number;
  list(): Promise<Conversation[]>;
  create(): Promise<Conversation>;
  messages(conversationId: string): Promise<Message[]>;
  /** Resolves with the finished reply. */
  send(conversationId: string, question: { text: string; output: Output }, progress: Progress, signal: AbortSignal): Promise<Message>;
  feedback(messageId: string, value: Feedback): Promise<void>;
  evidence(claimId: string): Promise<Evidence>;
};

export class ChatError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}
