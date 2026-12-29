import assert from "node:assert/strict";
import test from "node:test";
import { amount, barsOf, cellText } from "./answer-blocks";
import { readReply } from "./chat-service";
import { groupByAge } from "./chat-sidebar";
import { chatIdentity, type Project } from "@/app/workspace/workspace-projects";
import type { ChartBlock } from "./chat-types";
import { mayOpenPage, messagesOf } from "./prism-service";
import { draftOf, partsOf, plainOf } from "./reply-text";
import { transcriptOf } from "./transcript";
import { nextStop } from "./typist";

const stream = (...chunks: string[]) => new ReadableStream<Uint8Array>({
  start(controller) {
    chunks.forEach((chunk) => controller.enqueue(new TextEncoder().encode(chunk)));
    controller.close();
  },
});

test("a reply is read across chunks, after its status events", async () => {
  const stages: string[] = [];
  const reply = await readReply(stream('event: status\r\ndata: {"stage":"sear', 'ching"}\r\n\r', '\nevent: message\ndata: {"id":"msg_1","text":"Done"}\n\n'), (stage) => stages.push(stage));
  assert.deepEqual(stages, ["searching"]);
  assert.equal(reply.id, "msg_1");
});

test("an answer arrives in pieces, and a new stage starts it over", async () => {
  const drafts: string[] = [];
  const piece = (text: string) => `event: text\ndata: ${JSON.stringify({ text })}\n\n`;
  await readReply(stream(piece("Let me"), 'event: status\ndata: {"stage":"writing"}\n\n', piece("Two"), `${piece(" are late")}event: message\ndata: {"id":"m"}\n\n`), () => {}, (draft) => drafts.push(draft));
  assert.deepEqual(drafts, ["Let me", "", "Two", "Two are late"]);
});

test("an answer half written shows no source marks or open bold", () => {
  assert.equal(draftOf("Two are late [1]. It was **du"), "Two are late. It was **du**");
  assert.equal(draftOf("Two are late 【1†pro"), "Two are late");
  assert.equal(draftOf("Two.\n\n## "), "Two.");
  assert.equal(draftOf("**One** is late\n- "), "**One** is late");
  assert.equal(plainOf("## Next\n**One**<br>two"), "Next\nOne\ntwo");
});

test("an answer is typed in whole words, and a long one still within about a second and a half", () => {
  assert.equal(nextStop("Two packages are late", 0), 12);
  const text = "word ".repeat(300);
  let shown = 0, ticks = 0;
  while (shown < text.length) { shown = nextStop(text, shown); ticks++; }
  assert.ok(ticks * 30 < 1_600, `${ticks} ticks`);
});

test("amounts read as words", () => {
  assert.deepEqual([amount(19041934.18, "USD"), amount(98, "%"), amount(59, "days"), amount(1234)], ["USD 19 million", "98%", "59 days", "1,234"]);
});

test("an error event and a stream that ends early both fail", async () => {
  await assert.rejects(readReply(stream('event: error\ndata: {"code":"busy","title":"Busy","detail":"Try later."}\n\n'), () => {}), /Try later\./);
  await assert.rejects(readReply(stream('event: status\ndata: {"stage":"searching"}\n\n'), () => {}), /stopped before/);
});

test("simple bars and ranges are drawn; other charts are left to the table", () => {
  const block: ChartBlock = {
    id: "b", type: "chart", title: "", description: "", citation_numbers: [], chart_type: "bar", x: "k", y: ["v"],
    data: { columns: [], rows: [{ k: "A", v: 2, w: 5 }] },
  };
  assert.deepEqual(barsOf(block), [{ label: "A", low: 0, high: 2 }]);
  assert.deepEqual(barsOf({ ...block, chart_type: "range", y: ["v", "w"] }), [{ label: "A", low: 2, high: 5 }]);
  assert.equal(barsOf({ ...block, chart_type: "line" }), null);
  assert.equal(barsOf({ ...block, data: { columns: [], rows: [{ k: "A", v: null }] } }), null);
});

test("chats are grouped by age, newest first", () => {
  const now = new Date(2027, 0, 12, 9);
  const chat = (id: string, day: number, hour: number) => ({ id, title: id, updated_at: new Date(2027, 0, day, hour).toISOString() });
  const groups = groupByAge([chat("old", 1, 9), chat("early", 12, 1), chat("late", 12, 8), chat("yesterday", 11, 23), chat("week", 6, 9)], now);
  assert.deepEqual(groups.map(({ name, items }) => [name, items.map(({ id }) => id)]), [["Today", ["late", "early"]], ["Yesterday", ["yesterday"]], ["Last 7 days", ["week"]], ["Earlier", ["old"]]]);
});

test("a transcript keeps the sources, and marks a made-up answer that an earlier version saved", () => {
  const messages = messagesOf("c", [
    { question: "How long?", answer: "Six months [1]", sources: [{ title: "Report", url: "https://example.org/a" }] },
    { question: "Old", answer: "Old answer" },
  ]);
  const text = transcriptOf({ id: "c", title: "Durations", updated_at: "" }, messages);
  assert.match(text, /^# Durations\n\n## You\n\nHow long\?/);
  assert.match(text, /- \[1\] Report, https:\/\/example\.org\/a/);
  assert.equal(text.match(/made up/g)?.length, 1);
});

test("a chat saved by Ask PRISM opens with its linked sources, and one with no time is among the earlier chats", () => {
  const [question, answer, older] = [...messagesOf("c", [
    { question: "Why?", answer: "Because [1] [2]", sources: [{ title: "Report", url: "https://example.org/a" }, { title: "Note" }], at: "2027-01-12T08:00:00Z" },
    { question: "Old", answer: "Old answer" },
  ])].filter((_, index) => index !== 2);
  assert.equal(question.text, "Why?");
  assert.deepEqual(answer.answer?.citations.map(({ number, title, url }) => [number, title, url]), [[1, "Report", "https://example.org/a"], [2, "Note", undefined]]);
  assert.deepEqual([answer.sample, older.sample], [false, true]);
  const groups = groupByAge([{ id: "none", title: "none", updated_at: "" }, { id: "new", title: "new", updated_at: "2027-01-12T08:00:00Z" }], new Date("2027-01-12T12:00:00Z"));
  assert.deepEqual(groups.map(({ items }) => items.map(({ id }) => id)), [["new"], ["none"]]);
});

test("asking about a project stays in the chat, and only a request to open a page opens one", () => {
  for (const question of ["Show me the projects", "Projects", "Packages in P156634", "Show me the documents for P156634", "Tell me about the Kenya project"]) {
    assert.equal(mayOpenPage(question), false, question);
  }
  for (const question of ["Open projects", "Can you open the documents for P156634?", "Go to packages in P156634"]) assert.equal(mayOpenPage(question), true, question);
  assert.equal(mayOpenPage("P156634", "Open the documents"), true);
});

test("a chat follows the project and package a page command opens", () => {
  const projects: Project[] = [{ id: "one", name: "One", reference: "P123456", packages: [] }];
  const before = { projectId: "P654321", workspaceProjectId: "two" };
  assert.deepEqual(chatIdentity("c", projects, before, "/workspace?view=archived"), { id: "c", ...before });
  assert.deepEqual(chatIdentity("c", projects, before, "/workspace?project=one&package=P123456%2FA-1&tab=timeline"), {
    id: "c", projectId: "P123456", packageId: "P123456/A-1", workspaceProjectId: "one", workspacePackageId: "P123456/A-1",
  });
});

test("an answer splits into headings, lists and tables", () => {
  const parts = partsOf("Two are late [1].\n\n**What stands out:**\n- **One** is late\n* Two\n\n1. Check\n2) Ask\n| A | B |\n|---|---|\n| 1 | 2 |\n## Next");
  assert.deepEqual(parts.map(({ kind, lines }) => [kind, lines.length]), [["text", 1], ["heading", 1], ["bullet", 2], ["step", 2], ["table", 3], ["heading", 1]]);
  assert.equal(parts[1].lines[0], "What stands out");
  assert.equal(partsOf("**Bold** words in a sentence.")[0].kind, "text");
});

test("a table cell reads as a date, whole dollars or nothing", () => {
  assert.equal(cellText("2022-04-13", { type: "date" }), "Apr 13, 2022");
  assert.equal(cellText(19041934.18, { type: "number", unit: "USD" }), "19,041,934");
  assert.equal(cellText(3.14159, { type: "number" }), "3.14");
  assert.equal(cellText(null, { type: "string" }), null);
});
