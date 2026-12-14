"use client";

import * as Tabs from "@radix-ui/react-tabs";
import { ArrowRight, BookOpen, CalendarDays, Check, ClipboardList, FileText, Layers3, ListChecks, Map as MapIcon, Plus, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { MonitoringState, PackageMonitoringTimeline, SourceValue } from "../monitoring/monitoring-detail";
import { PackageRisksAndLessons, type PackageEvidence } from "./package-risks-and-lessons";
import { ProcurementTimelineView } from "./package-timeline";
import { summarizeSchedule, type ProcurementTimeline } from "./package-timeline-data";
import { PackageNextSteps } from "./package-next-steps";
import { PackagePlan } from "./package-plan";
import { PackageMap } from "./package-map";
import { PackageComparables, summarizeComparables } from "./package-comparables";
import { formatDate, stageLabel, type PackageRecord, type ProjectDocument } from "../monitoring/monitoring-data";
import { packageTabs, packageTabLabels, type PackageTab } from "../pixie/companion-navigation";

import { draftMissingFields, packageNextStepCounts, packageTimelineSchema, readPackageActions, type PackageActions, type PackageComparablesData, type PackageTimeline } from "./package-review-data";
import type { useMonitoring } from "../monitoring/use-monitoring";

type RequestData<T extends object> = ReturnType<typeof useMonitoring<T>>;

const tabIcons = {
  overview: ClipboardList,
  plan: FileText,
  "next-steps": ListChecks,
  timeline: CalendarDays,
  map: MapIcon,
  comparables: Layers3,
  lessons: BookOpen,
};

const exampleComparables = ["Regional roads improvement", "District roads renewal"];

function OverviewRow({ label, link, onOpen, children }: {
  label: string;
  link: string;
  onOpen: () => void;
  children: ReactNode;
}) {
  return <div>
    <dt>{label}</dt>
    <dd>
      <div>{children}</div>
      <button type="button" className="package-overview-link" onClick={onOpen}>{link} <ArrowRight size={15} aria-hidden="true" /></button>
    </dd>
  </div>;
}

export function PackageDetail({ details, isSample, monitoring, view, onViewChange, onEdit, editor, timelineRequest, actionsRequest, comparablesRequest, evidenceRequest, procurementTimelineRequest, documents, followed, onToggleFollow, onRefresh }: {
  details: { id: string; name: string; category: string; method: string; tenderDate: string };
  isSample: boolean;
  monitoring?: PackageRecord;
  view: PackageTab;
  onViewChange: (view: PackageTab) => void;
  followed: boolean;
  onToggleFollow: () => void;
  onRefresh: () => void;
  onEdit?: () => void;
  editor?: ReactNode;
  timelineRequest?: RequestData<PackageTimeline>;
  procurementTimelineRequest?: RequestData<ProcurementTimeline>;
  documents?: ProjectDocument[];
  actionsRequest?: RequestData<PackageActions>;
  comparablesRequest?: RequestData<PackageComparablesData>;
  evidenceRequest?: RequestData<PackageEvidence>;
}) {
  const tabRefs = useRef<Partial<Record<PackageTab, HTMLButtonElement>>>({});
  const editorWasOpen = useRef(false);
  const editorOpen = !!editor;
  const [refreshRequested, setRefreshRequested] = useState(false);
  const checked = readPackageActions(details.id, actionsRequest?.data);
  const checking = !!actionsRequest && !actionsRequest.data && !actionsRequest.error;
  const refreshFailed = !!actionsRequest && !checking && !checked;
  const refreshMessage = checking ? "Refreshing Next Steps…" : refreshFailed ? "Could not refresh Next Steps. Try again." : "Next Steps refreshed.";
  useEffect(() => {
    if (editorWasOpen.current && !editorOpen && view === "next-steps") tabRefs.current[view]?.focus();
    editorWasOpen.current = editorOpen;
  }, [editorOpen, view]);
  function openTab(tab: PackageTab) {
    onViewChange(tab);
    tabRefs.current[tab]?.focus();
  }
  const date = details.tenderDate ? <time dateTime={details.tenderDate}>{formatDate(details.tenderDate)}</time> : "Not scheduled";
  const missingFields = monitoring ? [] : draftMissingFields(details);
  const timeline = packageTimelineSchema.safeParse(timelineRequest?.data);
  const timelineMilestones = timeline.data?.packageId === details.id ? timeline.data.milestones : undefined;
  const procurementTimeline = procurementTimelineRequest?.data;
  const schedule = view === "overview" && procurementTimeline ? summarizeSchedule(procurementTimeline) : undefined;
  const nextMilestone = schedule?.nextMilestone ?? timelineMilestones?.[0] ?? (!monitoring && !timelineRequest
    ? { label: "Publish tender", plannedDate: details.tenderDate || null } : undefined);
  const timelineLoading = [procurementTimelineRequest, timelineRequest].some((request) => request && !request.data && !request.error);
  const { gaps, verifyCount } = packageNextStepCounts(missingFields, checked?.summary);
  const actionCount = checked?.summary.actionCount ?? 0;
  const unavailableFields = checked?.review.unavailable_fields.length ?? 0;
  const reviewStatus = checking ? "Checking the procurement plan…" : "Plan review unavailable";
  const comparables = summarizeComparables(comparablesRequest
    ? comparablesRequest.data?.packageId === details.id ? comparablesRequest.data.comparables : undefined
    : monitoring?.comparables);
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
        <div className="package-detail-actions">
          <Button type="button" variant="outline" aria-label="Refresh Next Steps" title="Refresh Next Steps"
            aria-disabled={checking} onClick={() => {
              if (checking) return;
              setRefreshRequested(true);
              onRefresh();
            }}>
            <RefreshCw aria-hidden="true" />
          </Button>
          <Button type="button" variant="outline" aria-label="Track package for attention" aria-pressed={followed}
            title={followed ? "Stop tracking package for attention" : "Track package for attention"} onClick={onToggleFollow}>
            {followed ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />}
          </Button>
        </div>
        {refreshRequested && <p className="package-refresh-status" role="status">{refreshMessage}</p>}
      </div>
      <Tabs.Root value={view} onValueChange={(value) => {
        const tab = packageTabs.find((tab) => tab === value);
        if (tab) onViewChange(tab);
      }} className="package-detail-main">
        <Tabs.List aria-label="Package views" className="package-detail-tabs">
          {packageTabs.map((tab) => {
            const Icon = tabIcons[tab];
            return <Tabs.Trigger key={tab} value={tab} ref={(element) => { if (element) tabRefs.current[tab] = element; else delete tabRefs.current[tab]; }}><Icon size={16} aria-hidden="true" />{packageTabLabels[tab]}</Tabs.Trigger>;
          })}
        </Tabs.List>
        <Tabs.Content value="overview" className="package-view">
          <section className="package-overview" aria-labelledby="package-review-summary">
            <h2 id="package-review-summary">Review summary</h2>
            {isSample && <p>Illustrative data for this sample package.</p>}
            <dl>
              <OverviewRow label="Next milestone" link="View timeline" onOpen={() => openTab("timeline")}>
                {nextMilestone ? <>
                  <strong>{nextMilestone.label}</strong>
                  <p>{nextMilestone.plannedDate ? <time dateTime={nextMilestone.plannedDate}>{formatDate(nextMilestone.plannedDate)}</time> : "Date not scheduled"}</p>
                </> : <p>{timelineLoading ? "Loading milestones…" : procurementTimeline ? "No upcoming milestone reported" : "Milestone not available"}</p>}
              </OverviewRow>
              <OverviewRow label="Missing fields" link="Review fields" onOpen={() => openTab("next-steps")}>
                {gaps.length ? <><strong>{gaps.length} missing</strong><p>{gaps.join(", ")}</p></>
                  : <p>{unavailableFields > 0 ? "Some plan fields could not be checked." : checked || (!actionsRequest && !monitoring) ? "No missing fields found" : reviewStatus}</p>}
              </OverviewRow>
              <OverviewRow label="Actions" link="View Next Steps" onOpen={() => openTab("next-steps")}>
                {checked ? <>
                  <strong>{actionCount} suggested {actionCount === 1 ? "action" : "actions"}{verifyCount > 0 ? ` · ${verifyCount} to verify` : ""}</strong>
                  {checked.actions[0] && <p>{checked.actions[0].title}</p>}
                </> : <p>{reviewStatus}</p>}
              </OverviewRow>
              <OverviewRow label="Delays" link="Review timing" onOpen={() => openTab("timeline")}>
                {schedule?.delays.length ? <ul>
                  {schedule.delays.map(({ key, label, plannedDate, days, kind }) => <li key={key}>
                    <strong>{label}</strong> · Planned <time dateTime={plannedDate}>{formatDate(plannedDate)}</time>
                    {kind === "forecast" ? " · Forecast risk: " : " · "}{days} {days === 1 ? "day" : "days"} {kind === "unconfirmed" ? "past plan. Actual date not recorded." : "late"}
                  </li>)}
                </ul> : <p>{timelineLoading ? "Checking milestone dates…" : schedule?.canCheckDelays ? "No delays in the available dates" : "Insufficient dates to check delays"}</p>}
              </OverviewRow>
              <OverviewRow label="Comparable packages" link="View comparable packages" onOpen={() => openTab("comparables")}>
                {comparables ? <><strong>{comparables.total} found</strong><p>{comparables.durations.length} with usable tender-to-award dates</p></>
                  : isSample && !comparablesRequest ? <><strong>{exampleComparables.length} examples</strong><p>0 with usable tender-to-award dates</p></>
                    : <p>{comparablesRequest && !comparablesRequest.data && !comparablesRequest.error ? "Loading comparable packages…" : "Comparable packages unavailable"}</p>}
              </OverviewRow>
            </dl>
          </section>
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
          {monitoring?.isr != null && <details className="monitoring-response">
            <summary>Implementation status report</summary><SourceValue value={monitoring.isr} />
          </details>}
        </Tabs.Content>
        <Tabs.Content value="plan" className="package-view">
          <PackagePlan
            plan={procurementTimeline?.plan}
            documents={documents}
            request={procurementTimelineRequest}
          />
        </Tabs.Content>
        <Tabs.Content value="next-steps" className="package-view">
          <PackageNextSteps packageId={details.id} draft={!monitoring} missingFields={missingFields}
            request={actionsRequest} isSample={isSample}
            onEdit={onEdit} editor={editor} onViewLessons={() => openTab("lessons")} />
        </Tabs.Content>
        <Tabs.Content value="timeline" className="package-view">
          {procurementTimelineRequest ? (
            procurementTimeline ? <ProcurementTimelineView timeline={procurementTimeline} />
              : <MonitoringState resource="timeline" retry={procurementTimelineRequest.retry} error={procurementTimelineRequest.error} />
          ) : timelineRequest ? <>
            <h2>Planned milestones</h2>
            {timelineMilestones ? <>
              {isSample && <p>Illustrative schedule for this sample package.</p>}
              {timelineMilestones.length ? <ol className="package-milestones">
                {timelineMilestones.map(({ label, plannedDate }) => <li key={label} data-scheduled={!!plannedDate}>
                  <span>{label}</span><span>{plannedDate ? <time dateTime={plannedDate}>{formatDate(plannedDate)}</time> : "Not scheduled"}</span>
                </li>)}
              </ol> : <p>No milestones available for this package.</p>}
            </> : <MonitoringState resource="timeline" retry={timelineRequest.retry}
              error={timelineRequest.error ?? (timelineRequest.data ? "Could not read the timeline for this package." : undefined)} />}
          </> : monitoring ? <PackageMonitoringTimeline record={monitoring} /> : <>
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
        <Tabs.Content value="map" className="package-view">
          {view === "map" && <PackageMap packageId={details.id} />}
        </Tabs.Content>
        <Tabs.Content value="comparables" className="package-view">
          <h2>Comparable packages</h2>
          {comparablesRequest ? comparablesRequest.data?.packageId === details.id ? <>
            {isSample && <p>Illustrative records. These examples do not support a timeline estimate.</p>}
            <PackageComparables comparables={comparablesRequest.data.comparables} />
          </> : <MonitoringState resource="comparable packages" retry={comparablesRequest.retry}
            error={comparablesRequest.error ?? (comparablesRequest.data ? "Could not read the comparable packages." : undefined)} />
            : monitoring ? <PackageComparables comparables={monitoring.comparables} /> : isSample ? <>
            <p>Illustrative records. These examples do not support a timeline estimate.</p>
            <ul className="package-evidence-list">
              {exampleComparables.map((name) => <li key={name}><strong>{name}</strong><span>{details.category} · Example package</span></li>)}
            </ul>
          </> : <p>No comparable packages are linked to this package.</p>}
        </Tabs.Content>
        <Tabs.Content value="lessons" className="package-view">
          {evidenceRequest ? <PackageRisksAndLessons packageId={details.id} request={evidenceRequest} isSample={isSample} /> : isSample ? <>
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
