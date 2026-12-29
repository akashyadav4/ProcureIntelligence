/** How much of a project's time has passed, from approval to closing, in percent. Undefined when a date is missing or wrong. */
export function timeUsed(approvedOn: string | null, closingDate: string | null, now: number) {
  const start = Date.parse(approvedOn ?? ""), end = Date.parse(closingDate ?? "");
  if (!(end > start)) return undefined;
  return Math.round(Math.min(1, Math.max(0, (now - start) / (end - start))) * 100);
}
