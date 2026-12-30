import assert from "node:assert/strict";
import { test } from "node:test";
import { locationContractsPath, packagesByLocation, type MapLocation, type MapPackage } from "./explore-data";

const pin: MapLocation = { location_id: "a", project_id: "P156634", name: "Taita Taveta & coast", latitude: -3, longitude: 39 };

test("a package appears once at each linked location and never at an unlinked location", () => {
  const first: MapPackage = { package_id: "1", project_id: "P156634", locationIds: ["a", "a", "b"] };
  const second: MapPackage = { package_id: "2", project_id: "P156634", locationIds: ["b"] };
  const unmapped: MapPackage = { package_id: "3", project_id: "P156634", locationIds: [] };
  const index = packagesByLocation([first, second, unmapped], [{ ...pin, packageIds: ["1", "2", "2", "missing"] }]);
  assert.deepEqual([...index.entries()], [["a", [first, second]], ["b", [first, second]]]);
});

test("requests contracts for the selected pin name and project, with paging", () => {
  const path = locationContractsPath(pin, 200);
  assert.ok(path);
  const url = new URL(path, "http://local/");
  assert.equal(url.pathname, "/geospatial/records");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    type: "contracts", projectId: "P156634", place: "Taita Taveta & coast", limit: "200", offset: "200",
  });
  assert.equal(locationContractsPath({ ...pin, name: " " }), null);
});
