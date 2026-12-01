import assert from "node:assert/strict";
import { test } from "node:test";
import { GET } from "./[...resource]/route";
import { packageActionsSchema, packageTimelineSchema } from "../../workspace/packages/package-review-data";

function requestSample(resource: string, query = "id=roads") {
  return GET(new Request(`http://localhost/api/monitoring/${resource}?${query}`), {
    params: Promise.resolve({ resource: [resource] }),
  });
}

test("returns the sample responses with sources for each suggested action", async () => {
  const [actionResponse, timelineResponse, comparableResponse, evidenceResponse] = await Promise.all(
    ["actions", "timeline", "comparables", "risks-and-lessons"].map((resource) => requestSample(resource)),
  );
  assert.ok([actionResponse, timelineResponse, comparableResponse, evidenceResponse].every((response) => response.ok));
  const review = packageActionsSchema.parse(await actionResponse.json());
  const timeline = packageTimelineSchema.parse(await timelineResponse.json());
  const comparables = await comparableResponse.json();
  const evidence = await evidenceResponse.json();
  assert.equal(timeline.milestones[1].plannedDate, "2027-02-18");
  assert.equal(comparables.comparables.length, 2);
  assert.equal(evidence.lessons.length, 2);
  assert.deepEqual(review.actions.map((action) => action.finding_id), ["document-review", "site-access"]);
  for (const action of review.actions) {
    const finding = review.findings.find(({ id }) => id === action.finding_id);
    assert.equal(finding?.applicability, "applies");
    assert.ok(finding && [...finding.past_source_ids, ...finding.package_source_ids].every((id) => review.sources.some((source) => source.id === id)));
  }
});

test("updates the document review finding when the planned tender date changes", async () => {
  const response = await requestSample("actions", "id=roads&tenderDate=2027-03-01");
  const review = packageActionsSchema.parse(await response.json());
  assert.deepEqual(review.actions.map((action) => action.finding_id), ["site-access"]);
  assert.equal((await requestSample("timeline", "id=roads&tenderDate=2027-02-30")).status, 400);
  assert.equal((await requestSample("actions", "id=another-package")).status, 400);
});

test("forwards the actual package ID to the live actions service", async (context) => {
  const savedToken = process.env.PROCINTEL_MONITORING_TOKEN;
  process.env.PROCINTEL_MONITORING_TOKEN = "test-token";
  context.after(() => {
    if (savedToken === undefined) delete process.env.PROCINTEL_MONITORING_TOKEN;
    else process.env.PROCINTEL_MONITORING_TOKEN = savedToken;
  });
  const calls: string[] = [];
  context.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    return Response.json({ package_id: "P176429/CWSIP/S1" });
  });
  const response = await requestSample("actions", "id=P176429%2FCWSIP%2FS1");
  assert.equal(response.status, 200);
  assert.deepEqual(calls, ["https://procintel-demo.vercel.app/api/backend/v1/packages/P176429%2FCWSIP%2FS1/actions"]);
  assert.equal((await response.json()).package_id, "P176429/CWSIP/S1");
});

test("loads timelines once for a project and preserves the planned-date query", async (context) => {
  const savedToken = process.env.PROCINTEL_MONITORING_TOKEN;
  process.env.PROCINTEL_MONITORING_TOKEN = "test-token";
  context.after(() => {
    if (savedToken === undefined) delete process.env.PROCINTEL_MONITORING_TOKEN;
    else process.env.PROCINTEL_MONITORING_TOKEN = savedToken;
  });
  const calls: string[] = [];
  context.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    return Response.json({ projectId: "P176429", count: 0, packages: [] });
  });
  const response = await GET(new Request("http://localhost/api/monitoring/projects/P176429/package-timelines?planned=true"), {
    params: Promise.resolve({ resource: ["projects", "P176429", "package-timelines"] }),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(calls, ["https://procintel-demo.vercel.app/api/backend/v1/projects/P176429/package-timelines?planned=true"]);
});
