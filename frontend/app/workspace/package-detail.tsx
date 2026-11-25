"use client";

import * as Tabs from "@radix-ui/react-tabs";
import { ArrowRight, BookOpen, CalendarDays, ClipboardList, Layers3 } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { ApiResponse, PackageMonitoringTimeline, SourceValue } from "./monitoring-detail";
import { PackageRisksAndLessons } from "./package-risks-and-lessons";
import { PackageComparables } from "./package-comparables";
import { formatDate, lifecycle, packageStage, stageLabel, type PackageRecord } from "./monitoring-data";
import { packageTabs, packageTabLabels, type PackageTab } from "./companion-navigation";

const tabIcons = {
  overview: ClipboardList,
  timeline: CalendarDays,
  comparables: Layers3,
  lessons: BookOpen,
};

export function PackageDetail({ details, isSample, monitoring, view, onViewChange }: {
  details: { name: string; category: string; method: string; tenderDate: string };
  isSample: boolean;
  monitoring?: PackageRecord;
  view: PackageTab;
  onViewChange: (view: PackageTab) => void;
}) {
  const timelineTab = useRef<HTMLButtonElement>(null);
  const date = details.tenderDate ? <time dateTime={details.tenderDate}>{formatDate(details.tenderDate)}</time> : "Not scheduled";
  const stage = monitoring ? packageStage(monitoring) : undefined;
  const review = stage ? lifecycle[stage] : undefined;
  const gaps = [!details.method && "Choose a procurement method", !details.tenderDate && "Set a planned tender date"].filter(Boolean);
  const milestones = details.category === "Consulting services"
    ? ["Prepare the terms of reference", "Issue the request for proposals", "Evaluate proposals", "Award the contract"]
    : ["Prepare the tender documents", "Publish the tender", "Close submissions", "Complete evaluation", "Award the contract"];

  return (
    <div className="package-detail">
      <div className="package-detail-heading">
        <div>
          <h1>{details.name}</h1>
          <p>{[details.category, monitoring && stageLabel(monitoring), isSample && "Sample package"].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      <Tabs.Root value={view} onValueChange={(value) => {
        const tab = packageTabs.find((tab) => tab === value);
        if (tab) onViewChange(tab);
      }} className="package-detail-main">
        <Tabs.List aria-label="Package views" className="package-detail-tabs">
          {packageTabs.map((tab) => {
            const Icon = tabIcons[tab];
            return <Tabs.Trigger key={tab} value={tab} ref={tab === "timeline" ? timelineTab : undefined}><Icon size={16} aria-hidden="true" />{packageTabLabels[tab]}</Tabs.Trigger>;
          })}
        </Tabs.List>
        <Tabs.Content value="overview" className="package-view">
          <h2>Package details</h2>
          <dl className="package-facts">
            <div><dt>Category</dt><dd>{details.category || "Not reported"}</dd></div>
            <div><dt>Procurement method</dt><dd>{details.method || (monitoring ? "Not reported" : "Method needed")}</dd></div>
            {monitoring ? <>
              <div><dt>Source status</dt><dd>{monitoring.status ?? "Not reported"}</dd></div>
              <div><dt>Source phase</dt><dd>{monitoring.phase ?? "Not reported"}</dd></div>
              <div><dt>Package ID</dt><dd>{monitoring.packageId}</dd></div>
              <div><dt>Age in days</dt><dd>{monitoring.ageDays ?? "Not reported"}</dd></div>
              <div><dt>Project ID</dt><dd>{monitoring.projectId}</dd></div>
              <div><dt>Project closing date</dt><dd>{formatDate(monitoring.closingDate)}</dd></div>
            </> : <div><dt>Planned tender date</dt><dd>{date}</dd></div>}
          </dl>
          <section className="package-next">
            {monitoring ? <>
              <h3>{review?.action ?? "Check the source record"}</h3>
              <p>{review?.guidance ?? "Check the source records for the current stage."}</p>
              {monitoring.reason && <p><strong>Source explanation</strong> · {monitoring.reason}</p>}
              {stage === "completion" && monitoring.status === "finished" && !monitoring.phase &&
                <p>The API estimates completion from the available records. Check the acceptance record.</p>}
            </> : <>
              <h3>{gaps.length ? "Details to complete" : "Review the schedule"}</h3>
              {gaps.length ? <><ul>{gaps.map((gap) => <li key={String(gap)}>{gap}</li>)}</ul><p>Edit these details in the project’s procurement plan.</p></> : <p>Check the remaining milestones before you confirm the plan.</p>}
            </>}
            <Button type="button" variant="outline" onClick={() => { onViewChange("timeline"); timelineTab.current?.focus(); }}>View timeline <ArrowRight aria-hidden="true" /></Button>
          </section>
          {monitoring && <>
            <section className="package-monitoring-section">
              <h3>Warnings</h3>
              {monitoring.warnings.length ? <SourceValue value={monitoring.warnings} /> : <p>No warnings reported.</p>}
            </section>
            {monitoring.isr != null && <details className="monitoring-response">
              <summary>Implementation status report</summary><SourceValue value={monitoring.isr} />
            </details>}
            <ApiResponse data={monitoring} />
          </>}
        </Tabs.Content>
        <Tabs.Content value="timeline" className="package-view">
          {monitoring ? <PackageMonitoringTimeline record={monitoring} /> : <>
          <h2>Planned milestones</h2>
          <p>{details.category === "Consulting services" ? "The saved tender date is shown above the suggested milestones." : "The publication date comes from the package. The other milestones are suggested."}</p>
          {details.category === "Consulting services" && <p className="package-timeline-date"><strong>Planned tender date</strong> · {date}</p>}
          <ol className="package-milestones">
            {milestones.map((milestone, index) => <li key={milestone} data-scheduled={index === 1 && details.category !== "Consulting services" && !!details.tenderDate}>
              <span>{milestone}</span><span>{index === 1 && details.category !== "Consulting services" ? date : "Not scheduled"}</span>
            </li>)}
          </ol>
          </>}
        </Tabs.Content>
        <Tabs.Content value="comparables" className="package-view">
          <h2>Comparable packages</h2>
          {monitoring ? <PackageComparables comparables={monitoring.comparables} /> : isSample ? <>
            <p>Illustrative records. These examples do not support a timeline estimate.</p>
            <ul className="package-evidence-list">
              {["Regional roads improvement", "District roads renewal"].map((name) => <li key={name}><strong>{name}</strong><span>{details.category} · Example package</span></li>)}
            </ul>
          </> : <p>No comparable packages are linked to this package.</p>}
        </Tabs.Content>
        <Tabs.Content value="lessons" className="package-view">
          {monitoring ? <PackageRisksAndLessons packageId={monitoring.packageId} /> : isSample ? <>
            <h2>Sample lessons</h2>
            <p>Illustrative lessons for this sample project.</p>
            <ul className="package-evidence-list">
              <li><strong>Allow time for document review</strong><span>Set a review date and agree who will clear the tender documents before publication.</span></li>
              <li><strong>Confirm the scope early</strong><span>Resolve open questions on specifications or terms of reference before setting the tender date.</span></li>
            </ul>
          </> : <>
            <h2>Risks and lessons</h2>
            <p>Evidence is available for packages linked to the project catalog.</p>
          </>}
        </Tabs.Content>
      </Tabs.Root>
    </div>
  );
}
