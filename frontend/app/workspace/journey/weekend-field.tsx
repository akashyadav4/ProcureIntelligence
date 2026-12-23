import { WEEKENDS } from "./journey-data";

/** The Borrower's weekend. Left alone, PRISM takes it from the borrower country. */
export function WeekendField({ value, onChange }: { value: string; onChange: (weekend: string) => void }) {
  return <label>Borrower&apos;s weekend<select value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">From the borrower country</option>
    {Object.entries(WEEKENDS).map(([code, { days }]) => <option key={code} value={code}>{days}</option>)}
  </select></label>;
}
