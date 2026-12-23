"use client";

import { Button } from "@/components/ui/button";
import { blankContract, type Category, type ContractForm, type Passage, type PpsdForm, type PpsdReading } from "./journey-data";

const categories: [Category, string][] = [["works", "Works"], ["goods", "Goods"], ["non_consulting", "Non-consulting services"], ["consulting_firm", "Consulting firm"],
  ["consulting_individual", "Individual consultant"], ["un_agency", "UN agency"]];
const risks: [string, string][] = [["low", "Low"], ["moderate", "Moderate"], ["substantial", "Substantial"], ["high", "High"]];

function Select({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (value: string) => void }) {
  return <label>{label}<select value={value} onChange={(event) => onChange(event.target.value)}><option value="">Not stated</option>{options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select></label>;
}

function Text({ label, value, onChange, type = "text" }: { label: string; value: string; onChange: (value: string) => void; type?: string }) {
  return <label>{label}<input type={type} value={value} onChange={(event) => onChange(event.target.value)} /></label>;
}

function Sourced({ label, value, sourceText, options, passages, onValue, onSource }: { label: string; passages?: Passage[]; value: string; sourceText: string; options: [string, string][]; onValue: (v: string) => void; onSource: (v: string) => void }) {
  return <fieldset className="journey-fields"><legend>{label}</legend>
    <Select label="Value" value={value} options={options} onChange={onValue} />
    <label>Words from the PPSD{value ? " (required)" : ""}<textarea rows={2} value={sourceText} onChange={(event) => onSource(event.target.value)} /></label>
    {!!passages?.length && <div className="journey-passages">
      <strong>The document says</strong>
      <ul>{passages.map((p) => <li key={p.text}><q>{p.text}</q>{p.page ? ` (page ${p.page})` : ""} <button type="button" onClick={() => onSource(p.text)}>Use these words</button></li>)}</ul>
    </div>}
  </fieldset>;
}

export function PpsdFormFields({ form, passages = {}, onChange }: { form: PpsdForm; passages?: PpsdReading["passages"]; onChange: (form: PpsdForm) => void }) {
  const set = (patch: Partial<PpsdForm>) => onChange({ ...form, ...patch });
  const setContract = (index: number, patch: Partial<ContractForm>) => set({ contracts: form.contracts.map((c, i) => (i === index ? { ...c, ...patch } : c)) });
  return <div className="journey-form">
    <div className="journey-fields">
      <Select label="Form" value={form.form} options={[["short", "Short form"], ["long", "Long form"]]} onChange={(v) => set({ form: v === "long" ? "long" : "short" })} />
      <Text label="Date of the PPSD" type="date" value={form.documentDate} onChange={(v) => set({ documentDate: v })} />
    </div>
    <Sourced label="Procurement risk rating (not a risk register score)" passages={passages.overallRiskRating} value={form.rating.value} sourceText={form.rating.sourceText} options={risks}
      onValue={(v) => set({ rating: { ...form.rating, value: v as PpsdForm["rating"]["value"] } })} onSource={(v) => set({ rating: { ...form.rating, sourceText: v } })} />
    <Sourced label="Early Market Engagement" passages={passages.earlyMarketEngagement} value={form.emm.value} sourceText={form.emm.sourceText} options={[["planned", "Planned"], ["not_planned", "Not planned"], ["not_stated", "Not stated in the PPSD"]]}
      onValue={(v) => set({ emm: { ...form.emm, value: v as PpsdForm["emm"]["value"] } })} onSource={(v) => set({ emm: { ...form.emm, sourceText: v } })} />
    <Sourced label="Local labour market assessment (international works)" passages={passages.localLabourAssessment} value={form.labour.value} sourceText={form.labour.sourceText}
      options={[["present", "Present"], ["absent", "Absent"], ["not_applicable", "Not applicable"], ["not_stated", "Not stated in the PPSD"]]}
      onValue={(v) => set({ labour: { ...form.labour, value: v as PpsdForm["labour"]["value"] } })} onSource={(v) => set({ labour: { ...form.labour, sourceText: v } })} />
    <Sourced label="Rated Criteria described" passages={passages.ratedCriteriaDescribed} value={form.ratedCriteria.value} sourceText={form.ratedCriteria.sourceText} options={[["yes", "Yes"], ["no", "No"]]}
      onValue={(v) => set({ ratedCriteria: { ...form.ratedCriteria, value: v as PpsdForm["ratedCriteria"]["value"] } })} onSource={(v) => set({ ratedCriteria: { ...form.ratedCriteria, sourceText: v } })} />
    <h3>Contracts (the PPSD&apos;s summary table)</h3>
    {form.contracts.map((c, i) => <fieldset key={i} className="journey-fields"><legend>Contract {i + 1}</legend>
      <Text label="Title" value={c.title} onChange={(v) => setContract(i, { title: v })} />
      <Select label="Category" value={c.category} options={categories} onChange={(v) => setContract(i, { category: v as ContractForm["category"] })} />
      <Text label="Estimated cost (US$)" value={c.estimatedCostUsd} onChange={(v) => setContract(i, { estimatedCostUsd: v })} />
      <Select label="Contract risk rating" value={c.riskRating} options={risks} onChange={(v) => setContract(i, { riskRating: v as ContractForm["riskRating"] })} />
      <Select label="Bank oversight" value={c.bankOversight} options={[["prior", "Prior"], ["post", "Post"]]} onChange={(v) => setContract(i, { bankOversight: v as ContractForm["bankOversight"] })} />
      <Select label="Competition" value={c.competition} options={[["international", "International"], ["national", "National"], ["open", "Open"], ["limited", "Limited"], ["direct", "Direct"]]}
        onChange={(v) => setContract(i, { competition: v as ContractForm["competition"] })} />
      <Text label="Selection method (RFB, RFP, RFQ, QCBS…)" value={c.selectionMethod} onChange={(v) => setContract(i, { selectionMethod: v })} />
      <Text label="Evaluation method" value={c.evaluationMethod} onChange={(v) => setContract(i, { evaluationMethod: v })} />
      <Select label="Envelopes" value={c.envelopes} options={[["single", "Single"], ["two", "Two"]]} onChange={(v) => setContract(i, { envelopes: v as ContractForm["envelopes"] })} />
      <Text label="Rated Criteria weighting (%)" value={c.ratedCriteriaWeightPercent} onChange={(v) => setContract(i, { ratedCriteriaWeightPercent: v })} />
      <Select label="Rated Criteria do not apply to" value={c.exemption} options={[["pharmaceutical", "Pharmaceuticals"], ["vaccine", "Vaccines"], ["commodity", "Commodities"]]} onChange={(v) => setContract(i, { exemption: v as ContractForm["exemption"] })} />
      <label>Why this method (the PPSD&apos;s reason)<textarea rows={2} value={c.justification} onChange={(event) => setContract(i, { justification: event.target.value })} /></label>
      <label><input type="checkbox" checked={c.lowValueLowRisk} onChange={(event) => setContract(i, { lowValueLowRisk: event.target.checked })} /> Low value, low risk activity</label>
      <label>Words from the PPSD (this row, required)<textarea rows={2} value={c.sourceText} onChange={(event) => setContract(i, { sourceText: event.target.value })} /></label>
      <Button type="button" variant="outline" onClick={() => set({ contracts: form.contracts.filter((_, n) => n !== i) })}>Remove this contract</Button>
    </fieldset>)}
    <Button type="button" variant="outline" onClick={() => set({ contracts: [...form.contracts, blankContract()] })}>Add a contract</Button>
  </div>;
}
