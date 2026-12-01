import type { TrackedSchedule } from "../home/home-tender-data";

type TrackedProjectPackage = {
  item: { name: string };
  attentionCount: number;
  verifyCount: number;
  query: string | null;
  review?: object;
  schedule?: TrackedSchedule;
};

export function summarizeProjectWork(packages: TrackedProjectPackage[], today: string) {
  let attention = 0;
  let unchecked = 0;
  let next: { date: string; label: string; packageName: string } | undefined;
  for (const { item, attentionCount, verifyCount, query, review, schedule } of packages) {
    if (attentionCount || verifyCount) attention++;
    if (query && !review) unchecked++;
    if (schedule?.kind === "planned" && schedule.date >= today && (!next || schedule.date < next.date)) {
      next = { date: schedule.date, label: schedule.label, packageName: item.name };
    }
  }
  return { tracked: packages.length, attention, unchecked, next };
}

export type ProjectCardWork = ReturnType<typeof summarizeProjectWork>;

export function projectClosesSoon(closingDate: string, today: string) {
  const days = (Date.parse(closingDate.slice(0, 10)) - Date.parse(today)) / 86_400_000;
  return days >= 0 && days <= 90;
}
