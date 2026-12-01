import assert from "node:assert/strict";
import { test } from "node:test";
import { attentionPage, attentionUrl, rankAttentionPackages, readAttentionFilters, type AttentionPackage } from "./home-attention-data";

test("ranks tracked packages and lets users reach the last of 53 results", () => {
  const tracked: AttentionPackage[] = Array.from({ length: 54 }, (_, index) => ({
    project: { id: `project-${index % 2}`, name: "Project" },
    item: { id: String(index), name: `Package ${index}`, category: "Works" },
    gaps: index % 2 && index < 53 ? ["Category"] : [],
    actionCount: index % 2 ? 0 : 1,
    attentionCount: index === 53 ? 0 : index === 2 ? 2 : 1,
    verifyCount: index === 4 ? 1 : 0,
  }));
  const ranked = rankAttentionPackages(tracked);
  assert.deepEqual(ranked.slice(0, 3).map(({ item }) => item.id), ["2", "4", "0"]);

  const all = readAttentionFilters(new URL(attentionUrl({ projectId: "", type: "", page: 6 }), "https://prism.test").searchParams);
  const last = attentionPage(ranked, all);
  assert.deepEqual([last.start, last.end, last.total, last.lastPage], [50, 53, 53, 6]);

  const filtered = { ...all, projectId: "project-1", type: "details" } as const;
  assert.deepEqual(readAttentionFilters(new URL(attentionUrl(filtered), "https://prism.test").searchParams), filtered);
  const matches = attentionPage(ranked, filtered);
  assert.deepEqual([matches.page, matches.total, matches.rows.length], [3, 26, 6]);
  assert.ok(matches.rows.every(({ project, gaps }) => project.id === "project-1" && gaps.length > 0));
  assert.equal(attentionPage(ranked, { ...filtered, type: "actions" }).total, 0);
  assert.equal(attentionPage(ranked, { projectId: "", type: "lessons", page: 1 }).total, 1);
  assert.deepEqual(readAttentionFilters(new URLSearchParams("attentionType=invalid&attentionPage=-5")), { projectId: "", type: "", page: 1 });
});
