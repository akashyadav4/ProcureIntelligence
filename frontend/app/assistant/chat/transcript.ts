import type { Conversation, Message } from "./chat-types";

/** A conversation as Markdown, with the sources of each answer. */
export function transcriptOf({ title }: Conversation, messages: Message[]): string {
  const parts = messages.map(({ role, text, answer, sample }) => {
    const sources = (answer?.citations ?? []).map((source) => `- [${source.number}] ${[source.title, source.locator, source.url].filter(Boolean).join(", ")}`);
    const visuals = (answer?.blocks ?? []).map((block) => `- ${block.title}: ${block.description}`);
    return [
      `## ${role === "user" ? "You" : "PRISM"}`, ...(sample ? ["This is a sample answer. Its data is made up."] : []), text,
      ...(visuals.length ? [`**Data**\n\n${visuals.join("\n")}`] : []),
      ...(sources.length ? [`**Sources**\n\n${sources.join("\n")}`] : []),
    ].join("\n\n");
  });
  return [`# ${title}`, ...parts].join("\n\n") + "\n";
}

export function downloadTranscript(conversation: Conversation, messages: Message[]) {
  const url = URL.createObjectURL(new Blob([transcriptOf(conversation, messages)], { type: "text/markdown" }));
  Object.assign(document.createElement("a"), { href: url, download: "prism-chat.md" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
