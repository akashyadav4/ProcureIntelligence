import assert from "node:assert/strict";
import test from "node:test";
import { barsOf } from "./answer-blocks";
import { readReply } from "./chat-service";
import { groupByAge } from "./chat-sidebar";
import { chatIdentity, type Project } from "@/app/workspace/workspace-projects";
import type { ChartBlock } from "./chat-types";
import { messagesOf } from "./prism-service";
import { transcriptOf } from "./transcript";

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

test("a chat follows the project and package a page command opens", () => {
  const projects: Project[] = [{ id: "one", name: "One", reference: "P123456", packages: [] }];
  const before = { projectId: "P654321", workspaceProjectId: "two" };
  assert.deepEqual(chatIdentity("c", projects, before, "/workspace?view=archived"), { id: "c", ...before });
  assert.deepEqual(chatIdentity("c", projects, before, "/workspace?project=one&package=P123456%2FA-1&tab=timeline"), {
    id: "c", projectId: "P123456", packageId: "P123456/A-1", workspaceProjectId: "one", workspacePackageId: "P123456/A-1",
  });
});
