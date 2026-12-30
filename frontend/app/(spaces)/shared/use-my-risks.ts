"use client";

import { useProjects } from "@/app/workspace/home/use-continue-working";
import { projectUrl } from "@/app/workspace/pixie/companion-navigation";
import { risksSchema, useContract } from "./contract";

/** The risks of the projects in the person's workspace, or of every project while the workspace has none. */
export function useMyRisks() {
  const { data, error, retry } = useContract("risk", risksSchema);
  const homes = new Map(useProjects().filter(({ archived }) => !archived).flatMap(({ reference, id }) => (reference ? [[reference, projectUrl(id)] as const] : [])));
  const mine = data?.items.filter(({ project_id }) => homes.has(project_id)) ?? [];
  return { projects: data && (mine.length ? mine : data.items), all: !mine.length, homes, error, retry };
}
