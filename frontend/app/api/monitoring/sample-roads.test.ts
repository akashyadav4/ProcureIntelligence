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
  assert.deepEqual(calls, ["https://procintel-admin.vercel.app/api/backend/v1/packages/P176429%2FCWSIP%2FS1/actions"]);
  assert.equal((await response.json()).package_id, "P176429/CWSIP/S1");
});

test("loads project details with packages and documents from the project API", async (context) => {
  const savedToken = process.env.PROCINTEL_MONITORING_TOKEN;
  process.env.PROCINTEL_MONITORING_TOKEN = "test-token";
  context.after(() => {
    if (savedToken === undefined) delete process.env.PROCINTEL_MONITORING_TOKEN;
    else process.env.PROCINTEL_MONITORING_TOKEN = savedToken;
  });
  const project = {
    projectId: "P176429",
    documents: [{ docId: "40139387" }],
    packageList: [{ packageId: "P176429/CWSIP/S14" }],
  };
  const fetch = context.mock.method(globalThis, "fetch", async () => Response.json(project));
  const response = await GET(new Request("http://localhost/api/monitoring/projects/P176429?include=packages"), {
    params: Promise.resolve({ resource: ["projects", "P176429"] }),
  });
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(fetch.mock.calls[0].arguments[0], "https://procintel-admin.vercel.app/api/backend/v1/projects/P176429?include=packages");
  const headers = new Headers(fetch.mock.calls[0].arguments[1]?.headers);
  assert.equal(headers.get("Authorization"), "Bearer test-token");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), project);
});

test("requests individual packages with five comparables from the records API", async (context) => {
  const savedToken = process.env.PROCINTEL_MONITORING_TOKEN;
  process.env.PROCINTEL_MONITORING_TOKEN = "test-token";
  context.after(() => {
    if (savedToken === undefined) delete process.env.PROCINTEL_MONITORING_TOKEN;
    else process.env.PROCINTEL_MONITORING_TOKEN = savedToken;
  });
  const record = {
    packageId: "P181295/SB-HCC-458890-CS-CDS",
    projectId: "P181295",
    comparables: [{ packageId: "P181295/another-package" }],
  };
  const fetch = context.mock.method(globalThis, "fetch", async () => Response.json(record));
  for (const resource of ["package-detail", "package"]) {
    const response = await requestSample(resource, new URLSearchParams({ id: record.packageId }).toString());
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), record);
  }
  const expected = "https://procintel-admin.vercel.app/api/backend/v1/packages/P181295%2FSB-HCC-458890-CS-CDS?comparables=5";
  assert.deepEqual(fetch.mock.calls.map(({ arguments: [url] }) => url), [expected, expected]);
});

test("loads risks and lessons from the records API", async (context) => {
  const savedToken = process.env.PROCINTEL_MONITORING_TOKEN;
  process.env.PROCINTEL_MONITORING_TOKEN = "test-token";
  context.after(() => {
    if (savedToken === undefined) delete process.env.PROCINTEL_MONITORING_TOKEN;
    else process.env.PROCINTEL_MONITORING_TOKEN = savedToken;
  });
  const evidence = { packageId: "P181295/SB-HCC-458890-CS-CDS", risks: [], lessons: [], caveats: [] };
  const fetch = context.mock.method(globalThis, "fetch", async () => Response.json(evidence));
  const query = new URLSearchParams({ id: evidence.packageId }).toString();
  const response = await requestSample("risks-and-lessons", query);
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(fetch.mock.calls[0].arguments[0], "https://procintel-admin.vercel.app/api/backend/v1/packages/P181295%2FSB-HCC-458890-CS-CDS/risks-and-lessons");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), evidence);

  fetch.mock.mockImplementationOnce(async () => Response.json({ error: "no procurement method" }, { status: 409 }));
  const conflict = await requestSample("risks-and-lessons", query);
  assert.equal(conflict.status, 409);
  assert.match((await conflict.json()).message, /country and a procurement method/);
});

test("requests the individual package timeline with planned dates", async (context) => {
  const savedToken = process.env.PROCINTEL_MONITORING_TOKEN;
  process.env.PROCINTEL_MONITORING_TOKEN = "test-token";
  context.after(() => {
    if (savedToken === undefined) delete process.env.PROCINTEL_MONITORING_TOKEN;
    else process.env.PROCINTEL_MONITORING_TOKEN = savedToken;
  });
  const timeline = { packageId: "P181295/SB-HCC-458890-CS-CDS", milestones: [{ predictedDate: "2027-03-11" }] };
  const fetch = context.mock.method(globalThis, "fetch", async () => Response.json(timeline));
  const response = await requestSample("timeline", new URLSearchParams({ id: timeline.packageId }).toString());
  assert.equal(fetch.mock.callCount(), 1);
  assert.equal(fetch.mock.calls[0].arguments[0], "https://procintel-admin.vercel.app/api/backend/v1/packages/P181295%2FSB-HCC-458890-CS-CDS/timeline?planned=true");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), timeline);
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

test("loads a package map without caching and forwards its date and satellite choice", async (context) => {
  const savedToken = process.env.PROCINTEL_MONITORING_TOKEN;
  process.env.PROCINTEL_MONITORING_TOKEN = "test-token";
  context.after(() => {
    if (savedToken === undefined) delete process.env.PROCINTEL_MONITORING_TOKEN;
    else process.env.PROCINTEL_MONITORING_TOKEN = savedToken;
  });
  const snapshot = { packageId: "P176429/CWSIP/S14", asOf: "2026-06-30" };
  const fetch = context.mock.method(globalThis, "fetch", async () => Response.json(snapshot));
  const query = new URLSearchParams({ id: snapshot.packageId, asOf: snapshot.asOf, includeSatellite: "true" });
  const response = await requestSample("map", query.toString());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.deepEqual(await response.json(), snapshot);
  assert.equal(fetch.mock.calls[0].arguments[0],
    "https://procintel-admin.vercel.app/api/backend/v1/packages/P176429%2FCWSIP%2FS14/map?asOf=2026-06-30&includeSatellite=true");
  assert.equal(new Headers(fetch.mock.calls[0].arguments[1]?.headers).get("Authorization"), "Bearer test-token");
  query.set("asOf", "2026-02-30");
  assert.equal((await requestSample("map", query.toString())).status, 400);
  query.delete("asOf");
  query.set("includeSatellite", "maybe");
  assert.equal((await requestSample("map", query.toString())).status, 400);
  assert.equal(fetch.mock.callCount(), 1);
});

test("uses the configured backend for both monitoring and package map requests", async (context) => {
  const savedUrl = process.env.PROCINTEL_API_URL;
  const savedToken = process.env.PROCINTEL_MONITORING_TOKEN;
  context.after(() => {
    if (savedUrl === undefined) delete process.env.PROCINTEL_API_URL;
    else process.env.PROCINTEL_API_URL = savedUrl;
    if (savedToken === undefined) delete process.env.PROCINTEL_MONITORING_TOKEN;
    else process.env.PROCINTEL_MONITORING_TOKEN = savedToken;
  });
  process.env.PROCINTEL_API_URL = "http://127.0.0.1:8100/";
  process.env.PROCINTEL_MONITORING_TOKEN = "test-token";
  const fetch = context.mock.method(globalThis, "fetch", async () => Response.json({}));
  assert.equal((await requestSample("projects")).status, 200);
  assert.equal((await requestSample("map", "id=P176429%2FCWSIP%2FS14")).status, 200);
  assert.deepEqual(fetch.mock.calls.map(({ arguments: [url] }) => url), [
    "http://127.0.0.1:8100/v1/projects?limit=200&offset=0",
    "http://127.0.0.1:8100/v1/packages/P176429%2FCWSIP%2FS14/map",
  ]);
});
