"use client";

import "./journey.css";
import { useMemo, useState } from "react";
import { useJourney } from "./journey-client";
import { JourneyNav } from "./journey-context";
import { railSteps, readJourneyState, stepTitles } from "./journey-data";
import { stepPanels } from "./journey-steps";
import { JourneyRail } from "./journey-rail";
import { RuleLookup } from "./rule-lookup";

function initialStep(): number {
  if (typeof window === "undefined") return 1;
  const n = Number(new URLSearchParams(window.location.search).get("step"));
  return Number.isInteger(n) && n >= 1 && n <= 8 ? n : 1;
}

export function JourneyTab({ packageId, method, name }: { packageId: string; method?: string; name?: string }) {
  const live = /^P\d{6}\/.+/.test(packageId);
  const [reviewType, setReviewType] = useState<"" | "prior" | "post">("");
  const [step, setStep] = useState(initialStep);
  const [version, setVersion] = useState(0);
  const loaded = useJourney<unknown>(live ? "packages/state" : null, packageId, { reviewType: reviewType || undefined, method });
  const pack = useJourney<{ notChecked: Record<string, string[]> }>(live ? "rule-pack" : null, "");
  const parsed = useMemo(() => {
    if (!loaded.data) return undefined;
    try { return readJourneyState(loaded.data); } catch { return null; }
  }, [loaded.data]);

  function select(next: number) {
    setStep(next);
    const url = new URL(window.location.href);
    url.searchParams.set("step", String(next));
    window.history.replaceState(null, "", url);
  }

  if (!live) return <div className="journey"><h2>Specialist journey</h2><p>The journey is available for packages from the monitored catalog. This sample package has no journey record.</p></div>;
  if (loaded.error) return <div className="journey"><h2>Specialist journey</h2><p role="alert">{loaded.error}</p><button type="button" onClick={loaded.reload}>Try again</button></div>;
  if (parsed === null) return <div className="journey"><h2>Specialist journey</h2><p role="alert">Could not read the journey state.</p></div>;
  if (!parsed) return <div className="journey"><h2>Specialist journey</h2><p role="status">Loading the journey…</p></div>;

  const Panel = stepPanels[step];
  const route = reviewType || (parsed.reviewType === "prior" || parsed.reviewType === "post" ? parsed.reviewType : "");
  return <div className="journey">
    <div className="journey-heading">
      <div><h2>Specialist journey</h2><p>The eight steps from the PPSD to the outcome. Each step says what it checked and what it did not.</p></div>
      <label className="journey-route">Review route
        <select value={route} onChange={(event) => setReviewType(event.target.value as "" | "prior" | "post")}>
          <option value="">Not set</option><option value="prior">Prior review</option><option value="post">Post review</option>
        </select>
      </label>
    </div>
    <JourneyRail steps={railSteps(parsed)} current={step} onSelect={select} />
    <RuleLookup packageId={packageId} step={step} method={method} reviewType={route || undefined} version={version} />
    <JourneyNav.Provider value={{ goTo: select }}>
    {Panel ? <Panel key={step} packageId={packageId} projectId={parsed.projectId} name={name} method={method} reviewType={route || undefined}
      notChecked={pack.data?.notChecked?.[String(step)] ?? []} onChanged={() => { loaded.reload(); setVersion((n) => n + 1); }} />
      : <p role="status">The {stepTitles[step - 1]} panel is not available yet.</p>}
    </JourneyNav.Provider>
  </div>;
}
