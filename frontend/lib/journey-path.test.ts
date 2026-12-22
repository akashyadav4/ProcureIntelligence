import assert from "node:assert/strict";
import { test } from "node:test";
import { journeyBackendPath } from "./journey-path";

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
  assert.equal(journeyBackendPath(["rule-pack"], q({})), "/v1/journey/rule-pack");
  assert.equal(journeyBackendPath(["findings", "0123456789ab"], q({})), "/v1/journey/findings/0123456789ab");
  assert.equal(journeyBackendPath(["findings", "../x"], q({})), undefined);
  assert.equal(journeyBackendPath(["admin"], q({})), undefined);
});

test("the findings list needs a project or package scope with a valid id", () => {
  assert.equal(journeyBackendPath(["findings"], q({ scope: "project", id: "P123456" })), "/v1/journey/findings");
  assert.equal(journeyBackendPath(["findings"], q({ scope: "package", id: "P123456/X-1" })), "/v1/journey/findings");
  assert.equal(journeyBackendPath(["findings"], q({ scope: "package", id: "P123456/../x" })), undefined);
  assert.equal(journeyBackendPath(["findings"], q({ scope: "galaxy", id: "P123456" })), undefined);
});
