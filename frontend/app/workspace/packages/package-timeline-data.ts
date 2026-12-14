import { z } from "zod";

const date = z.iso.date().nullable();
const days = z.number().finite().nonnegative().nullable();
export const procurementTimelineSchema = z.object({
  packageId: z.string(), projectId: z.string(), asOf: z.iso.date(), status: z.string(), contractEnded: z.boolean(),
  plan: z.object({ docId: z.string(), date, url: z.string().nullable(), locatedBy: z.string().nullable() }).nullable(),
  stages: z.array(z.object({
    key: z.string(), label: z.string(), status: z.string(), plannedDays: days, actualDays: days,
    predictedDays: days, start: date, end: date, note: z.string().nullable(),
  })),
  milestones: z.array(z.object({ key: z.string(), label: z.string(), plannedDate: date, actualDate: date, predictedDate: date.optional() })),
  caveats: z.array(z.string()),
});

export const projectTimelinesSchema = z.object({
  projectId: z.string(),
  count: z.number().int().nonnegative(),
  packages: z.array(procurementTimelineSchema),
});

export type ProjectTimelines = z.infer<typeof projectTimelinesSchema>;
export type ProcurementTimeline = z.infer<typeof procurementTimelineSchema>;
export type TimelineStage = ProcurementTimeline["stages"][number];
export type TimelineMilestone = ProcurementTimeline["milestones"][number];

export function timelineStageName(label: string) {
  const destination = label.split(/\s+to\s+/i).at(-1)?.trim() || label;
  return destination.charAt(0).toUpperCase() + destination.slice(1);
}

export function dayDifference(start: string, end: string) {
  return Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000);
}

export function stageTiming(stage: TimelineStage, today: string, contractEnded = false) {
  const elapsed = stage.start ? dayDifference(stage.start, today) : null;
  const actualDays = stage.status === "in_progress" && !contractEnded
    ? elapsed !== null && elapsed >= 0 ? elapsed : null
    : stage.actualDays;
  const predictedDays = stage.status === "completed" || contractEnded ? null : stage.predictedDays;
  const delayBasis = stage.status === "completed" ? "planned" : stage.status === "in_progress" && !contractEnded ? "predicted" : null;
  const comparisonDays = delayBasis === "planned" ? stage.plannedDays : delayBasis === "predicted" ? predictedDays : null;
  const delayDays = actualDays !== null && comparisonDays !== null && actualDays > comparisonDays ? actualDays - comparisonDays : 0;
  return { ...stage, actualDays, predictedDays, delayDays, delayBasis, comparisonDays };
}

export function milestoneProgress(milestone: TimelineMilestone) {
  const { plannedDate, actualDate } = milestone;
  if (actualDate && plannedDate) {
    const days = dayDifference(plannedDate, actualDate);
    if (days > 0) return { label: `${days} ${days === 1 ? "day" : "days"} late`, tone: "attention" };
    if (days < 0) return { label: `${Math.abs(days)} ${days === -1 ? "day" : "days"} early`, tone: "complete" };
    return { label: "On planned date", tone: "complete" };
  }
  if (actualDate) return { label: "Recorded · plan date missing", tone: "complete" };
  return { label: plannedDate ? "Actual date not recorded" : "Dates not recorded", tone: "neutral" };
}

type PredictionStep = { start: string; days: number; end: string; stage: string };
type MilestonePrediction = { date: string; steps: PredictionStep[] };

export function milestonePredictions(timeline: Pick<ProcurementTimeline, "stages" | "milestones" | "contractEnded">) {
  const predictions: Record<string, MilestonePrediction> = {};
  if (timeline.contractEnded) return predictions;
  for (const { key, actualDate, predictedDate } of timeline.milestones) {
    if (!actualDate && predictedDate) predictions[key] = { date: predictedDate, steps: [] };
  }
  const milestone = (key: string) => timeline.milestones.find((item) => item.key === key);
  const derive = (key: string, stageKey: string, start: string | null | undefined, steps: PredictionStep[] = []) => {
    const target = milestone(key);
    const stage = timeline.stages.find((item) => item.key === stageKey);
    if (target?.actualDate || target?.predictedDate !== undefined || !start || !stage || stage.status === "completed" || stage.predictedDays === null) return;
    const end = new Date(Date.parse(start) + stage.predictedDays * 86_400_000);
    if (!Number.isFinite(end.getTime())) return;
    const date = end.toISOString().slice(0, 10);
    predictions[key] = { date, steps: [...steps, { start, days: stage.predictedDays, end: date, stage: stage.label }] };
  };
  derive("signing", "tender_to_signing", milestone("notice")?.actualDate);
  derive("completion", "signing_to_completion", milestone("signing")?.actualDate || predictions.signing?.date, predictions.signing?.steps);
  return predictions;
}

export function summarizeSchedule(timeline: ProcurementTimeline) {
  const { milestones, contractEnded, asOf } = timeline;
  const nextMilestone = contractEnded ? undefined : milestones[milestones.findLastIndex(({ actualDate }) => !!actualDate) + 1];
  const predictions = milestonePredictions(timeline);
  let canCheckDelays = false;
  const delays = milestones.flatMap(({ key, label, plannedDate, actualDate }) => {
    if (!plannedDate) return [];
    const prediction = predictions[key]?.date;
    const date = actualDate ?? prediction ?? (contractEnded ? null : asOf);
    if (!date) return [];
    canCheckDelays ||= !!(actualDate || prediction);
    const days = dayDifference(plannedDate, date);
    if (days <= 0) return [];
    const kind = actualDate ? "recorded" as const : prediction ? "forecast" as const : "unconfirmed" as const;
    return [{ key, label, plannedDate, days, kind }];
  });
  return { nextMilestone, delays, canCheckDelays };
}

export function milestoneDateScale(dates: string[]) {
  const values = dates.map(Date.parse).filter(Number.isFinite);
  if (!values.length) return null;
  const first = Math.min(...values);
  const last = Math.max(...values);
  const padding = Math.max(7 * 86_400_000, (last - first) * .05);
  const start = first - padding;
  const end = last + padding;
  return { start, end, ticks: Array.from({ length: 5 }, (_, index) => start + (end - start) * index / 4) };
}
