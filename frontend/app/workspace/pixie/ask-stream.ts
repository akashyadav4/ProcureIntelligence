export type AskSource = { title: string; url?: string };
export type AskAnswer = { answer: string; sources: AskSource[] };

type ReportAnswer = {
  answer: { text: string; citations: number[] }[];
  citations: { title: string; url?: string | null }[];
};

type AskEvent =
  | { type: "stage" | "sentence"; text: string }
  | { type: "error" }
  | { type: "done"; result: ReportAnswer & { unsupported?: boolean; fallback?: ReportAnswer | null } };

function formatAnswer(result: Extract<AskEvent, { type: "done" }>["result"]): AskAnswer {
  const report = result.unsupported && result.fallback ? result.fallback : result;
  if (!Array.isArray(report?.answer) || !Array.isArray(report.citations)) {
    throw new Error("The answer service returned an unreadable answer. Try again.");
  }

  const sources: AskSource[] = [];
  const citationNumbers = new Map<number, number>();
  const paragraphs = report.answer.map(({ text, citations }) => {
    const markers = citations.flatMap((index) => {
      const source = report.citations[index];
      if (!source || typeof source.title !== "string") return [];
      if (!citationNumbers.has(index)) {
        sources.push({ title: source.title, url: source.url && /^https?:\/\//i.test(source.url) ? source.url : undefined });
        citationNumbers.set(index, sources.length);
      }
      return [`[${citationNumbers.get(index)}]`];
    });
    return [text, ...markers].join(" ");
  });

  if (result.unsupported) paragraphs.unshift("The reports do not contain a direct answer.");
  if (result.unsupported && result.fallback && paragraphs.length > 1) paragraphs.splice(1, 0, "Related findings");
  return { answer: paragraphs.join("\n\n") || "The reports do not contain an answer.", sources };
}

export async function readAskStream(body: ReadableStream<Uint8Array>, onProgress: (event: { type: "stage" | "sentence"; text: string }) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      pending += decoder.decode(value, { stream: !done });
      const messages = pending.split(/\r?\n\r?\n/);
      pending = messages.pop() ?? "";
      if (done && pending.trim()) messages.push(pending);

      for (const message of messages) {
        const data = message.split(/\r?\n/)
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.slice(5).replace(/^ /, ""))
          .join("\n");
        if (!data) continue;

        const event = JSON.parse(data) as AskEvent;
        if (event.type === "done") return formatAnswer(event.result);
        if (event.type === "error") throw new Error("The answer service could not finish. Try again.");
        if ((event.type === "stage" || event.type === "sentence") && typeof event.text === "string") onProgress(event);
      }
      if (done) break;
    }
    throw new Error("The answer stream ended early. Try again.");
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function askQuestion(question: string, signal: AbortSignal, onProgress: Parameters<typeof readAskStream>[1]) {
  const response = await fetch("/api/ask/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
    signal,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.message || "Could not start the answer. Try again.");
  }
  if (!response.body) throw new Error("The answer service returned an empty stream. Try again.");
  return readAskStream(response.body, onProgress);
}
