import assert from "node:assert/strict";
import { test } from "node:test";
import { packagesByLocation, type MapPackage } from "./explore-data";

test("a package appears once at each linked location and never at an unlinked location", () => {
  const first: MapPackage = { package_id: "1", project_id: "P156634", locationIds: ["a", "a", "b"] };
  const second: MapPackage = { package_id: "2", project_id: "P156634", locationIds: ["b"] };
  const unmapped: MapPackage = { package_id: "3", project_id: "P156634", locationIds: [] };
  const index = packagesByLocation([first, second, unmapped]);
  assert.deepEqual([...index.entries()], [["a", [first]], ["b", [first, second]]]);
});
