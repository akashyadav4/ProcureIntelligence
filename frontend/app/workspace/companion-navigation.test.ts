import assert from "node:assert/strict";
import { test } from "node:test";
import { readNavigationCommand, resolveNavigation } from "./companion-navigation";

const projects = [
  { id: "roads", name: "Rural roads", reference: "P123456", packages: [
    { id: "P123456/CW-01", name: "Road rehabilitation works" },
  ] },
  { id: "highways", name: "Regional highways", reference: "P654321", packages: [
    { id: "P654321/CW-01", name: "Road rehabilitation works" },
  ] },
];
const context = { projects, loadPackages: async ({ packages }: (typeof projects)[number]) => packages };

test("opens risks and lessons for the current package from a plain-language command", async () => {
  const intent = readNavigationCommand("Show me risks and lessons for this procurement.");
  assert.ok(intent);
  const result = await resolveNavigation(intent, {
    ...context, currentProjectId: "roads", currentPackageId: "P123456/CW-01",
  });
  assert.equal(result.href, "/workspace?project=roads&package=P123456%2FCW-01&tab=lessons");
});

test("opens the package plan and keeps project procurement plan commands", async () => {
  for (const command of ["Open the package plan", "Show me the procurement plan for this package"]) {
    const intent = readNavigationCommand(command);
    assert.deepEqual(intent, { target: "plan" });
    assert.ok(intent);
    const result = await resolveNavigation(intent, {
      ...context, currentProjectId: "roads", currentPackageId: "P123456/CW-01",
    });
    assert.equal(result.href, "/workspace?project=roads&package=P123456%2FCW-01&tab=plan");
  }
  assert.deepEqual(readNavigationCommand("Open the procurement plan for Rural roads"), {
    target: "packages", projectQuery: "Rural roads",
  });
});

test("opens Next Steps for the current package from a plain-language command", async () => {
  const intent = readNavigationCommand("Show me next steps for this package.");
  assert.ok(intent);
  const result = await resolveNavigation(intent, {
    ...context, currentProjectId: "roads", currentPackageId: "P123456/CW-01",
  });
  assert.equal(result.href, "/workspace?project=roads&package=P123456%2FCW-01&tab=next-steps");
});

test("asks for a package choice when names are ambiguous and opens an exact package ID", async () => {
  const ambiguous = await resolveNavigation({ target: "lessons", packageQuery: "Road rehabilitation works" }, context);
  assert.equal(ambiguous.href, undefined);
  assert.match(ambiguous.message, /Rural roads.*Regional highways/);

  const exact = await resolveNavigation({ target: "lessons", packageQuery: "P654321/CW-01" }, {
    ...context, currentProjectId: "roads",
  });
  assert.equal(exact.href, "/workspace?project=highways&package=P654321%2FCW-01&tab=lessons");
});

test("keeps report questions out of the local navigation path", () => {
  assert.equal(readNavigationCommand("How long does tender evaluation take?"), undefined);
  assert.deepEqual(readNavigationCommand("Open documents for Rural roads"), {
    target: "documents", projectQuery: "Rural roads",
  });
});
