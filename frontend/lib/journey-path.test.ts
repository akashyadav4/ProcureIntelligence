import assert from "node:assert/strict";
import { test } from "node:test";
import { journeyBackendPath, takesFile } from "./journey-path";

const q = (params: Record<string, string>) => new URLSearchParams(params);

test("a package id becomes a safe backend path, each segment encoded", () => {
  assert.equal(journeyBackendPath(["packages", "state"], q({ id: "P181295/SB-HCC-458890-CS-CDS" })), "/v1/journey/packages/P181295/SB-HCC-458890-CS-CDS/state");
  assert.equal(journeyBackendPath(["packages", "state", "3"], q({ id: "P181295/SB 1" })), "/v1/journey/packages/P181295/SB%201/state/3");
});

test("an id that could leave the journey path is refused", () => {
  for (const id of ["P123456/../../../auth/users", "P123456/./x", "P123456/x?y=1", "P123456/x#frag", "P123456/%2e%2e/x", "P123456/a\\b", "P123456//x", "P123456/", "P123456/x\u0000", "../P123456/x"]) {
    assert.equal(journeyBackendPath(["packages", "state"], q({ id })), undefined, id);
  }
});

test("only the listed endpoints are reachable", () => {
  assert.equal(journeyBackendPath(["packages", "award"], q({ id: "P123456/X-1" })), "/v1/journey/packages/P123456/X-1/award");
  assert.equal(journeyBackendPath(["packages", "../../auth"], q({ id: "P123456/X-1" })), undefined);
  assert.equal(journeyBackendPath(["packages", "state", "9"], q({ id: "P123456/X-1" })), undefined);
  assert.equal(journeyBackendPath(["projects", "ppsd"], q({ id: "P123456" })), "/v1/journey/projects/P123456/ppsd");
  assert.equal(journeyBackendPath(["projects", "ppsd"], q({ id: "P12345" })), undefined);
  assert.equal(journeyBackendPath(["projects", "ppsd-reading"], q({ id: "P123456" })), "/v1/journey/projects/P123456/ppsd-reading");
  assert.equal(journeyBackendPath(["rule-pack"], q({})), "/v1/journey/rule-pack");
  assert.equal(journeyBackendPath(["findings", "0123456789ab"], q({})), "/v1/journey/findings/0123456789ab");
  assert.equal(journeyBackendPath(["findings", "../x"], q({})), undefined);
  assert.equal(journeyBackendPath(["admin"], q({})), undefined);
  assert.equal(journeyBackendPath(["packages", "plan-row"], q({ id: "P123456/X-1" })), "/v1/journey/packages/P123456/X-1/plan-row");
});

test("the findings list needs a project or package scope with a valid id", () => {
  assert.equal(journeyBackendPath(["findings"], q({ scope: "project", id: "P123456" })), "/v1/journey/findings");
  assert.equal(journeyBackendPath(["findings"], q({ scope: "package", id: "P123456/X-1" })), "/v1/journey/findings");
  assert.equal(journeyBackendPath(["findings"], q({ scope: "package", id: "P123456/../x" })), undefined);
  assert.equal(journeyBackendPath(["findings"], q({ scope: "galaxy", id: "P123456" })), undefined);
});

test("real package ids with accents and punctuation are accepted, and encoded", () => {
  for (const id of ["P157043/SDP N° 004-2024-VMCS-PNSU", "P158522/03/TNIAMP/AGRI/TNJ/PI,IV/GOODS/24-25", "P145482/IFB No.: 001/017182", "P147854/QC3C9A'", "P123456/A&B-Ñ"]) {
    const path = journeyBackendPath(["packages", "state"], q({ id }));
    assert.equal(path, "/v1/journey/packages/" + id.split("/").map(encodeURIComponent).join("/") + "/state");
    assert.equal(new URL("http://x" + path).pathname, path);
  }
});

test("the saved entries of steps 3 and 4 are reachable, no other step", () => {
  assert.equal(journeyBackendPath(["packages", "entries", "3"], q({ id: "P123456/X-1" })), "/v1/journey/packages/P123456/X-1/entries/3");
  assert.equal(journeyBackendPath(["packages", "entries", "5"], q({ id: "P123456/X-1" })), undefined);
});

test("the rule lookup of a package is reachable", () => {
  assert.equal(journeyBackendPath(["packages", "rules"], q({ id: "P123456/X-1" })), "/v1/journey/packages/P123456/X-1/rules");
});

test("the suggested dates of an outcome are reachable", () => {
  assert.equal(journeyBackendPath(["packages", "outcome", "suggestion"], q({ id: "P123456/X-1" })), "/v1/journey/packages/P123456/X-1/outcome/suggestion");
});

test("only the three document readings take a file", () => {
  assert.equal(journeyBackendPath(["packages", "bidding-reading"], q({ id: "P123456/X-1" })), "/v1/journey/packages/P123456/X-1/bidding-reading");
  assert.equal(takesFile("/v1/journey/packages/P123456/X-1/bidding-reading", "POST", "multipart/form-data; boundary=x"), true);
  assert.equal(journeyBackendPath(["packages", "evaluation-reading"], q({ id: "P123456/X-1" })), "/v1/journey/packages/P123456/X-1/evaluation-reading");
  assert.equal(takesFile("/v1/journey/packages/P123456/X-1/evaluation-reading", "POST", "multipart/form-data; boundary=x"), true);
  assert.equal(takesFile("/v1/journey/packages/P123456/X-1/evaluation-checks", "POST", "multipart/form-data; boundary=x"), false);
  assert.equal(takesFile("/v1/journey/packages/P123456/X-1/bidding-checks", "POST", "multipart/form-data; boundary=x"), false);
  assert.equal(takesFile("/v1/journey/projects/P123456/ppsd-reading", "POST", "multipart/form-data; boundary=x"), true);
  assert.equal(takesFile("/v1/journey/projects/P123456/ppsd", "PUT", "multipart/form-data; boundary=x"), false);
  assert.equal(takesFile("/v1/journey/projects/P123456/ppsd-reading", "POST", "application/json"), false);
});
