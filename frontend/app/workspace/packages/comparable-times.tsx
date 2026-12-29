import { Bars } from "@/app/(spaces)/shared/charts";
import type { PackageRecord } from "../monitoring/monitoring-data";
import { summarizeComparables } from "./package-comparables";

const DAY = 86_400_000;
const MOST = 10;
const words = (days: number) => `${days} ${days === 1 ? "day" : "days"}`;

/** How long this package and similar ones took from tender to award. Nothing shows when too few have both dates. */
export function ComparableTimes({ record }: { record: PackageRecord }) {
  const timed = (summarizeComparables(record.comparables) ? record.comparables : []).flatMap(({ packageId, projectId, description, tenderToAwardDays: days }) => (days != null && days >= 0
    ? [{ id: packageId, name: description?.trim() || packageId, days, href: `/workspace?source=${encodeURIComponent(projectId)}&package=${encodeURIComponent(packageId)}` }] : []));
  if (timed.length < 2) return null;
  const sorted = timed.map(({ days }) => days).sort((a, b) => a - b);
  const median = Math.round((sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2);
  const own = record.tenderStart && record.awardDate ? Math.round((Date.parse(record.awardDate) - Date.parse(record.tenderStart)) / DAY) : NaN;
  const rows = [...timed.slice(0, MOST), ...(own >= 0 ? [{ id: record.packageId, name: "This package", days: own, href: undefined }] : [])].sort((a, b) => b.days - a.days);
  const most = Math.max(median, ...rows.map(({ days }) => days)) || 1;
  return <section className="package-card mb-4" aria-labelledby="comparable-times">
    <h3 id="comparable-times" className="text-base font-semibold">Days from tender to award</h3>
    <Bars label="Days from tender to award" line={{ size: median / most, text: `Middle value of ${timed.length} similar packages: ${words(median)}` }}
      rows={rows.map(({ id, name, href, days }) => ({ id, name, href, marked: id === record.packageId, bar: { size: days / most, text: words(days) } }))} />
    {timed.length > MOST ? <p className="mt-4 text-sm">The first {MOST} of {timed.length} similar packages with both dates.</p> : null}
  </section>;
}
