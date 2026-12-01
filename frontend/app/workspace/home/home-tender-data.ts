import type { ProcurementTimeline, TimelineMilestone } from "../packages/package-timeline-data";

const day = 86_400_000;
const dateLabel = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export type TrackedPlan = Pick<ProcurementTimeline, "contractEnded" | "milestones"> & { hasPlan: boolean };

export type TrackedSchedule =
  | { kind: "planned"; date: string; label: string }
  | { kind: "missing" | "unavailable" | "none" };

export function trackedPlan(timeline: Pick<ProcurementTimeline, "contractEnded" | "milestones" | "plan">): TrackedPlan {
  return { contractEnded: timeline.contractEnded, milestones: timeline.milestones, hasPlan: !!timeline.plan };
}

export function nextPlannedMilestone(plan: TrackedPlan, today: string): TrackedSchedule {
  if (plan.contractEnded) return { kind: "none" };
  const recorded = plan.milestones.findLastIndex(({ actualDate }) => !!actualDate);
  const open = plan.milestones.slice(recorded + 1);
  const dated = open.filter((milestone): milestone is TimelineMilestone & { plannedDate: string } => milestone.plannedDate !== null);
  const next = dated.filter(({ plannedDate }) => plannedDate >= today)
    .reduce<(typeof dated)[number] | undefined>((first, milestone) =>
      !first || milestone.plannedDate < first.plannedDate ? milestone : first, undefined);
  if (next) return { kind: "planned", date: next.plannedDate, label: next.label };
  if (dated.length || (recorded >= 0 && !open.length)) return { kind: "none" };
  return { kind: plan.hasPlan ? "missing" : "unavailable" };
}

export function milestoneWeeks<T extends { date: string; needsReview: boolean; tracked: boolean }>(upcoming: T[], today: number) {
  const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * day;
  return Array.from({ length: 4 }, (_, week) => {
    const start = Math.max(today, monday + week * 7 * day);
    const end = monday + (week + 1) * 7 * day;
    const rows = upcoming.filter(({ date, tracked }) => {
      const time = Date.parse(date);
      return tracked && time >= start && time < end;
    });
    return {
      start, label: dateLabel.formatRange(start, end - day),
      rows, open: rows.filter(({ needsReview }) => needsReview).length,
    };
  });
}
