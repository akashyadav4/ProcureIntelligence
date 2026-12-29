import { messageOf } from "@/lib/api-client";
import { queryResultSchema, send, type Dataset } from "../shared/contract";

/* What the dashboard asks for. The contract leaves the names of measures, groups and periods open, so the ones here
   ("period", "month", "quarter" and the measures below) still have to be agreed with the backend. */

export const periods = { last_6_months: { label: "Last 6 months", months: 6 }, last_12_months: { label: "Last 12 months", months: 12 }, last_24_months: { label: "Last 24 months", months: 24 } };
export type Period = keyof typeof periods;
export const steps = { month: "Monthly", quarter: "Quarterly" };
export type Step = keyof typeof steps;

/** `better` says which way is good news. Without it a change is only a change. */
export type Figure = { id: string; label: string; dataset: Dataset; measure: string; unit?: "usd" | "months" | "percent"; better?: "up" | "down" };
export const figures: Figure[] = [
  { id: "contracts", label: "Contracts signed", dataset: "contracts", measure: "contract_count" },
  { id: "value", label: "Contract value", dataset: "contracts", measure: "contract_value", unit: "usd" },
  { id: "duration", label: "Average time to sign", dataset: "contracts", measure: "duration_months", unit: "months", better: "down" },
  { id: "bidders", label: "Average bidders", dataset: "contracts", measure: "bidders", better: "up" },
  { id: "late", label: "Signed late", dataset: "contracts", measure: "late_percent", unit: "percent", better: "down" },
  { id: "repeat", label: "Repeat tenders", dataset: "contracts", measure: "repeat_tender_count", better: "down" },
  { id: "suppliers", label: "Suppliers with contracts", dataset: "suppliers", measure: "supplier_count" },
  { id: "plans", label: "Plans started", dataset: "plans", measure: "plan_count" },
];

export type Pair = { now: number; before: number | null };
export type Point = { key: string; actual: number | null; predicted: number | null };
export type Supplier = { name: string; value: number; contracts: number | null };
export type DashboardData = { figures: Record<string, Pair | null>; durations: Point[] | null; suppliers: Supplier[] | null };

/** One measure for each value of a group, in the order the backend gives. */
async function ask(dataset: Dataset, measure: string, group: string, period: Period) {
  const { data } = await send("POST", "data-queries", queryResultSchema, { dataset, measure, group_by: group, period });
  return data.rows.map((row) => ({ key: String(row[group] ?? ""), value: typeof row[measure] === "number" ? row[measure] : null }));
}
const orNull = <T,>(work: Promise<T>) => work.catch(() => null);

export async function loadDashboard(period: Period, step: Step): Promise<DashboardData> {
  let problem: unknown;
  const pairs = figures.map(async ({ id, dataset, measure }) => {
    try {
      // Two rows: the period before, then this one.
      const rows = await ask(dataset, measure, "period", period);
      const now = rows.at(-1)?.value;
      return [id, now == null ? null : { now, before: rows.length > 1 ? rows[0].value : null }] as const;
    } catch (error) {
      problem = error;
      return [id, null] as const;
    }
  });
  const [values, actual, predicted, worth, won] = await Promise.all([
    Promise.all(pairs),
    orNull(ask("contracts", "duration_months", step, period)), orNull(ask("contracts", "predicted_duration_months", step, period)),
    orNull(ask("suppliers", "contract_value", "supplier", period)), orNull(ask("suppliers", "contract_count", "supplier", period)),
  ]);
  if (problem && !actual && !worth && values.every(([, pair]) => !pair)) throw new Error(messageOf(problem));
  return {
    figures: Object.fromEntries(values),
    durations: actual?.map(({ key, value }) => ({ key, actual: value, predicted: predicted?.find((row) => row.key === key)?.value ?? null })) ?? null,
    suppliers: worth?.flatMap(({ key, value }) => (value === null ? [] : [{ name: key, value, contracts: won?.find((row) => row.key === key)?.value ?? null }])).sort((a, b) => b.value - a.value).slice(0, 5) ?? null,
  };
}

const plain = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });
const money = new Intl.NumberFormat("en", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });

export function show(value: number, unit?: Figure["unit"]) {
  if (unit === "usd") return money.format(value);
  if (unit === "percent") return `${plain.format(value)}%`;
  return unit === "months" ? `${plain.format(value)} ${value === 1 ? "month" : "months"}` : plain.format(value);
}

/** How a figure changed: the short text for the badge, the longer one under the number, and whether it is good news. */
export function changeOf({ unit, better }: Pick<Figure, "unit" | "better">, { now, before }: Pair) {
  if (before === null) return null;
  // Compared as the page shows them, so two figures that look the same count as the same.
  const by = Math.round((now - before) * 10) / 10;
  if (!by) return { way: "same" as const, badge: "0%", text: "No change" };
  const way = by > 0 ? "up" as const : "down" as const;
  const size = Math.abs(by);
  const sign = by > 0 ? "+" : "−";
  // A change between two percentages is counted in points. Without a figure to divide by there is no percentage.
  const badge = unit === "percent" ? `${sign}${plain.format(size)} pts` : before ? `${sign}${plain.format(Math.round((size / before) * 100))}%` : "New";
  const amount = unit === "percent" ? `${plain.format(size)} ${size === 1 ? "point" : "points"}` : show(size, unit);
  const good = better && better === way;
  return { way, badge, tone: better ? (good ? "good" as const : "bad" as const) : undefined, text: `${better ? (good ? "Better: " : "Worse: ") : ""}${amount} ${way === "up" ? "more" : "less"}` };
}

const monthName = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" });
/** "2026-03" as Mar and Mar 2026, "2026-Q1" as Q1 and Q1 2026. */
export function nameOf(key: string) {
  const [year, part] = key.split("-");
  const short = /^\d\d$/.test(part ?? "") ? monthName.format(Date.UTC(Number(year), Number(part) - 1)) : part ?? key;
  return { short, long: part ? `${short} ${year}` : key };
}

/** Round numbers from 0 up to at least `highest`. */
export function ticksTo(highest: number) {
  const rough = (highest || 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 3, 4, 5, 10].map((times) => times * power).find((size) => size >= rough)!;
  return Array.from({ length: Math.ceil((highest || 1) / step) + 1 }, (_, index) => Math.round(index * step * 100) / 100);
}
