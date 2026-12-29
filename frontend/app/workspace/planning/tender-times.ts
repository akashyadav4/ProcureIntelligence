import { z } from "zod";
import { minimumForRange } from "./plan-data";

/* How long past tenders took, from the first notice to the signed contract. It comes from the records of the backend's map. */
const DAY = 86_400_000;
export const DAYS_IN_MONTH = 30.44;

export const tenderRecordsSchema = z.object({
  packages: z.array(z.object({
    package_id: z.string(), project_id: z.string(), description: z.string().nullish(), category: z.string().nullish(),
    method_code: z.string().nullish(), first_notice_on: z.string().nullish(), signed_on: z.string().nullish(),
  })),
});
type TenderRecord = z.infer<typeof tenderRecordsSchema>["packages"][number];
export type PastTender = { id: string; name: string; days: number };
/** The past tenders of one method, the quickest first. `middle` holds the days of the middle half, when there are enough. */
export type MethodTimes = { method: string; categories: string[]; projects: number; tenders: PastTender[]; middle?: { low: number; high: number } };

export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / DAY);
export const addDays = (date: string, days: number) => new Date(Date.parse(date.slice(0, 10)) + days * DAY).toISOString().slice(0, 10);
export const monthsOf = (days: number) => Math.round(days / DAYS_IN_MONTH);
export const signedWithin = (tenders: PastTender[], days: number) => tenders.filter((tender) => tender.days <= days).length;

/** The finished tenders by method, the method with the most first. */
export function timesByMethod(records: TenderRecord[]): MethodTimes[] {
  const groups = new Map<string, TenderRecord[]>();
  for (const record of records) {
    const { method_code: method, first_notice_on: notice, signed_on: signed } = record;
    if (method && notice && signed && daysBetween(notice, signed) >= 0) groups.set(method, [...(groups.get(method) ?? []), record]);
  }
  return [...groups].map(([method, found]) => {
    const tenders = found.map((record) => ({ id: record.package_id, name: record.description || record.package_id, days: daysBetween(record.first_notice_on!, record.signed_on!) }))
      .sort((a, b) => a.days - b.days);
    // The same cut as the backend's timeline, so the two never disagree.
    const at = (share: number) => tenders[Math.floor(tenders.length * share)].days;
    return {
      method, tenders,
      categories: [...new Set(found.flatMap(({ category }) => category ?? []))].sort(),
      projects: new Set(found.map(({ project_id }) => project_id)).size,
      ...(tenders.length >= minimumForRange && { middle: { low: at(0.25), high: at(0.75) } }),
    };
  }).sort((a, b) => b.tenders.length - a.tenders.length);
}
