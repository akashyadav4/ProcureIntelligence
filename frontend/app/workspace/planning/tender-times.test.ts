import assert from "node:assert/strict";
import test from "node:test";
import { addDays, daysBetween, signedWithin, timesByMethod } from "./tender-times";

const record = (id: number, method: string | null, notice: string | null, signed: string | null, category = "Works") =>
  ({ package_id: `P1/${id}`, project_id: "P1", description: null, category, method_code: method, first_notice_on: notice, signed_on: signed });

test("only finished tenders count, and the method with the most comes first", () => {
  const times = timesByMethod([
    record(1, "RFQ", "2020-01-01", "2020-01-11", "Goods"),
    record(2, "RFB", "2020-01-01", "2020-03-01"), record(3, "RFB", "2020-01-01", "2020-01-31", "Goods"),
    record(4, "RFB", "2020-01-01", null), record(5, "RFB", "2020-02-01", "2020-01-01"), record(6, null, "2020-01-01", "2020-02-01"),
  ]);
  assert.deepEqual(times.map(({ method, tenders, categories }) => [method, tenders.map(({ days }) => days), categories]),
    [["RFB", [30, 60], ["Goods", "Works"]], ["RFQ", [10], ["Goods"]]]);
  assert.equal(signedWithin(times[0].tenders, 30), 1);
  assert.equal(signedWithin(times[0].tenders, -1), 0);
});

test("a range needs 20 tenders", () => {
  const many = Array.from({ length: 20 }, (_, index) => record(index, "RFB", "2020-01-01", addDays("2020-01-01", index * 10)));
  assert.deepEqual(timesByMethod(many)[0].middle, { low: 50, high: 150 });
  assert.equal(timesByMethod(many.slice(1))[0].middle, undefined);
});

test("days are counted across a leap day and a month's end", () => {
  assert.equal(daysBetween("2028-02-28", "2028-03-01"), 2);
  assert.equal(addDays("2027-01-31", 1), "2027-02-01");
});
