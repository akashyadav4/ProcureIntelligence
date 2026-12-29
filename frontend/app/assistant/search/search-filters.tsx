"use client";

import { SlidersHorizontal } from "lucide-react";
import { useRef, useState, type RefObject } from "react";
import { countryName } from "@/app/workspace/monitoring/monitoring-data";
import { codeLabel } from "@/app/workspace/planning/plan-data";
import { dimensionsSchema, useContract } from "@/app/(spaces)/shared/contract";
import { filterFields, type FilterField, type Filters } from "./filters";
import own from "./search.module.css";

type Choice = { code: string; label: string };
const languages = new Intl.DisplayNames(["en"], { type: "language" });
const languageChoices = ["ar", "zh", "en", "fr", "pt", "ru", "es"].map((code) => ({ code, label: languages.of(code) ?? code }));
const thisYear = new Date().getFullYear();
const yearChoices = Array.from({ length: 10 }, (_, index) => String(thisYear - index)).map((code) => ({ code, label: code }));

/** The filters in one row, with the less common ones behind a button. A choice counts at once. */
export function SearchFilters({ filters, onChange, status }: { filters: Filters; onChange: (next: Filters) => void; status?: string }) {
  const [more, setMore] = useState(filterFields.some((field) => "advanced" in field && filters[field.name]));
  const first = useRef<HTMLSelectElement>(null);
  const pick = (name: keyof Filters, value: string) => {
    const next = { ...filters, [name]: value };
    if (!value) delete next[name];
    onChange(next);
  };
  const shown = filterFields.filter((field) => more || !("advanced" in field));
  return (
    <div className={own.filters} role="group" aria-label="Filters">
      {shown.map((field, index) => {
        const shared = { label: field.label, value: filters[field.name], onPick: (value: string) => pick(field.name, value), selectRef: index ? undefined : first };
        return "list" in field ? <ListedFilter key={field.name} list={field.list} {...shared} /> : <Filter key={field.name} choices={field.name === "year" ? yearChoices : languageChoices} {...shared} />;
      })}
      <button type="button" aria-expanded={more} onClick={() => setMore(!more)}><SlidersHorizontal size={16} aria-hidden="true" />{more ? "Fewer filters" : "Advanced search"}</button>
      {/* The button goes away once pressed, so the keyboard moves to the first filter. */}
      {Object.keys(filters).length ? <button type="button" onClick={() => { onChange({}); first.current?.focus(); }}>Clear filters</button> : null}
      {status === undefined ? null : <p role="status">{status}</p>}
    </div>
  );
}

type FilterProps = { label: FilterField["label"]; value?: string; onPick: (value: string) => void; selectRef?: RefObject<HTMLSelectElement | null> };

function ListedFilter({ list, ...props }: FilterProps & { list: string }) {
  const { data, error } = useContract(`dimensions/${list}?limit=100`, dimensionsSchema);
  return <Filter choices={data?.items ?? []} failed={!!error} {...props} />;
}

function Filter({ label, value = "", choices, failed, onPick, selectRef }: FilterProps & { choices: Choice[]; failed?: boolean }) {
  // A value from the address stays on show while the list loads, or when it is not in the list.
  const all = value && !choices.some(({ code }) => code === value) ? [...choices, { code: value, label: countryName(value) || codeLabel(value.replaceAll("-", " ")) }] : choices;
  return (
    <select ref={selectRef} aria-label={label} data-on={!!value} value={value} onChange={(event) => onPick(event.target.value)}>
      <option value="">{label}</option>
      {all.map((choice) => <option key={choice.code} value={choice.code}>{choice.label}</option>)}
      {failed ? <option disabled>The choices could not be loaded</option> : null}
    </select>
  );
}
