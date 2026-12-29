"use client";

import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { nextPlannedMilestone, trackedPlan, type TrackedPlan, type TrackedSchedule } from "../home/home-tender-data";
import { useMonitoring } from "../monitoring/use-monitoring";
import { save, type Project } from "../workspace-projects";
import { draftMissingFields, packageNextStepCounts, readPackageActions, type PackageActions } from "./package-review-data";
import { projectTimelinesSchema, type ProjectTimelines } from "./package-timeline-data";

export function packageActionsQuery(project: Project, packageId: string) {
  return project.monitoring && packageId.startsWith(project.reference + "/")
    ? new URLSearchParams({ id: packageId }).toString()
    : null;
}

export function usePackageReview(query: string | null, followedProjectId: string | undefined, packageId: string | null, onError: (message: string) => void) {
  const request = useMonitoring<PackageActions>(query ? "/actions?" + query : null, 95_000);
  const data = request.data;
  useEffect(() => {
    if (!followedProjectId || !packageId || !query || !data) return;
    const checked = readPackageActions(packageId, data);
    if (!checked) return;
    const review = { query, ...checked.summary };

    try {
      save((current) => {
        const project = current.find(({ id }) => id === followedProjectId);
        const followed = project?.followedPackages;
        const item = followed?.find(({ id }) => id === packageId);
        if (!project || !followed || !item || packageActionsQuery(project, packageId) !== query
          || JSON.stringify(item.review) === JSON.stringify(review)) return current;
        const updated = followed.map((entry) => entry.id === packageId ? { ...entry, review } : entry);
        return current.map((entry) => entry.id === project.id ? { ...entry, followedPackages: updated } : entry);
      });
    } catch {
      onError("Could not save the Next Steps counts. Check your browser storage.");
    }
  }, [query, followedProjectId, packageId, data, onError]);

  return request;
}

function PendingPackageReview({ projectId, packageId, query, reviewKey, onFailure }: {
  projectId: string;
  packageId: string;
  query: string;
  reviewKey: string;
  onFailure: (key: string) => void;
}) {
  const fail = useCallback(() => onFailure(reviewKey), [onFailure, reviewKey]);
  const { error, data } = usePackageReview(query, projectId, packageId, fail);

  useEffect(() => {
    if (error || (data && !readPackageActions(packageId, data))) fail();
  }, [data, error, fail, packageId]);

  return null;
}

type ProjectTrackedPlans = Map<string, Map<string, TrackedPlan> | null>;

function projectTimelinesPath(reference: string) {
  return "/projects/" + encodeURIComponent(reference) + "/package-timelines?planned=true";
}

function LoadTrackedPlans({ reference, setPlans }: {
  reference: string;
  setPlans: Dispatch<SetStateAction<ProjectTrackedPlans>>;
}) {
  const { data, error } = useMonitoring<ProjectTimelines>(projectTimelinesPath(reference), 95_000);
  useEffect(() => {
    if (!data && !error) return;
    const { data: record } = projectTimelinesSchema.safeParse(data);
    const plans = record?.projectId === reference
      ? new Map(record.packages.filter(({ projectId }) => projectId === reference)
        .map((timeline) => [timeline.packageId, trackedPlan(timeline)]))
      : null;
    setPlans((current) => new Map(current).set(reference, plans));
  }, [data, error, reference, setPlans]);
  return null;
}

/** The packages a person tracks, with their open actions and next dates. The caller draws `loaders`, which fetch what is missing. */
export function useTrackedPackages(projects: Project[], dateKey: string) {
  const [projectPlans, setProjectPlans] = useState<ProjectTrackedPlans>(() => new Map());
  const [failedReviews, setFailedReviews] = useState<Set<string>>(() => new Set());
  const markReviewFailed = useCallback((key: string) => {
    setFailedReviews((current) => current.has(key) ? current : new Set(current).add(key));
  }, []);
  const followed = projects.flatMap((project) => (project.followedPackages ?? []).map((entry) => {
    const draft = project.packages.find(({ id }) => id === entry.id);
    const query = packageActionsQuery(project, entry.id);
    const review = entry.review?.query === query ? entry.review : undefined;
    const counts = packageNextStepCounts(draft ? draftMissingFields(draft) : [], review);
    const linked = !draft && project.monitoring && entry.id.startsWith(project.reference + "/");
    const plan = entry.plan ?? projectPlans.get(project.reference)?.get(entry.id);
    const needsPlan = linked && !entry.plan;
    const schedule: TrackedSchedule | undefined = draft
      ? draft.tenderDate ? { kind: "planned", date: draft.tenderDate, label: "Tender notice" } : { kind: "missing" }
      : plan ? nextPlannedMilestone(plan, dateKey)
        : needsPlan && !projectPlans.has(project.reference) ? undefined : { kind: "unavailable" };
    return { project, item: draft ?? entry, linked, needsPlan, schedule, query, review, actionCount: review?.actionCount ?? 0, ...counts };
  }));
  const unchecked = followed.flatMap(({ project, item, query, review }) => query && !review
    ? [{ project, item, query, key: JSON.stringify([project.id, item.id, query]) }] : []);
  const pending = unchecked.filter(({ key }) => !failedReviews.has(key));
  const failedCount = unchecked.length - pending.length;
  const loaders = <>
    {pending.slice(0, 6).map(({ project, item, query, key }) => <PendingPackageReview key={key}
      projectId={project.id} packageId={item.id} query={query} reviewKey={key} onFailure={markReviewFailed} />)}
    {[...new Set(followed.filter(({ needsPlan }) => needsPlan).map(({ project }) => project.reference))]
      .map((reference) => <LoadTrackedPlans key={reference} reference={reference} setPlans={setProjectPlans} />)}
  </>;
  return { followed, uncheckedCount: unchecked.length, pendingCount: pending.length, failedCount, loaders, retry: () => setFailedReviews(new Set()) };
}
