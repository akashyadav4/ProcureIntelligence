import { ChatError, type ChatService, type Conversation, type Evidence, type Message } from "./chat-types";
import { prismService } from "./prism-service";

const BASE = "/api/assistant";
const PAGE = 100;

async function call(path: string, init?: RequestInit) {
  let response: Response;
  try {
    response = await fetch(BASE + path, { cache: "no-store", ...init });
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new ChatError("offline", "PRISM could not be reached. Check your connection and try again.");
  }
  if (response.ok) return response;
  const problem = await response.json().catch(() => null);
  throw new ChatError(problem?.code ?? "error", problem?.detail ?? problem?.title ?? "Something went wrong. Try again.");
}

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const at = (id: string) => encodeURIComponent(id);

/** Reads the reply stream: `status` events, the answer in pieces as `text` events, then one `message` or `error`.
    `onDraft` gets the answer so far; a new `status` starts it over. */
export async function readReply(body: ReadableStream<Uint8Array>, onStage: (stage: string) => void, onDraft: (answer: string) => void = () => {}): Promise<Message> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let draft = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      pending += decoder.decode(value, { stream: !done });
      const events = pending.split(/\r?\n\r?\n/);
      pending = events.pop() ?? "";
      if (done && pending.trim()) events.push(pending);
      for (const event of events) {
        const lines = event.split(/\r?\n/);
        const name = lines.find((line) => line.startsWith("event:"))?.slice(6).trim();
        const text = lines.filter((line) => line.startsWith("data:")).map((line) => line.slice(5)).join("\n");
        if (!name || !text) continue;
        const data = JSON.parse(text);
        if (name === "status") {
          onStage(data.stage);
          if (draft) onDraft(draft = "");
        }
        if (name === "text") onDraft(draft += data.text);
        if (name === "message") return data;
        if (name === "error") throw new ChatError(data.code, data.detail ?? data.title);
      }
      if (done) throw new ChatError("interrupted", "The answer stopped before it was finished. Try again.");
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export const readEvidence = async (id: string): Promise<Evidence> => (await call(`/evidence/${at(id)}`)).json();

const liveService: ChatService = {
  reports: false,
  maxLength: 4_000,
  async list() {
    const items: Conversation[] = [];
    let cursor: string | null = null;
    do {
      const query: string = cursor ? `&cursor=${at(cursor)}` : "";
      const page: { items: Conversation[]; next_cursor: string | null } = await (await call(`/conversations?limit=${PAGE}${query}`)).json();
      items.push(...page.items);
      cursor = page.next_cursor;
    } while (cursor && items.length < 500);
    return items;
  },
  create: async () => (await call("/conversations", json("POST", {}))).json(),
  messages: async (id) => (await (await call(`/conversations/${at(id)}`)).json()).messages,
  async send(id, { text }, progress, signal) {
    // PRISM chooses between text, tables and charts itself.
    const response = await call(`/conversations/${at(id)}/messages`, { ...json("POST", { text, output: "auto" }), signal });
    if (!response.body) throw new ChatError("interrupted", "The answer was empty. Try again.");
    return readReply(response.body, progress.stage, progress.draft);
  },
  async feedback(id, value) { await call(`/messages/${at(id)}/feedback`, json("PUT", { value })); },
  evidence: readEvidence,
};

/** The PRISM API when it has the chat endpoints, or Ask PRISM until then. Any other failure is thrown. */
export async function connect(): Promise<{ service: ChatService; conversations: Conversation[] }> {
  try {
    return { service: liveService, conversations: await liveService.list() };
  } catch (error) {
    if (!(error instanceof ChatError) || error.code !== "not_available") throw error;
    const service = prismService();
    return { service, conversations: await service.list() };
  }
}
