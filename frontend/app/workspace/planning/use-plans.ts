"use client";

import type { z } from "zod";
import { callApi, sending, useApi } from "@/lib/api-client";
import { planSchema, type Plan, type PlanStep } from "./plan-data";

const base = "/api/workspace";
const at = (id: string) => encodeURIComponent(id);

export type NewPlan = { project_id: string; name: string; country: string; sector: string; user_role: string };
export async function createPlan(plan: NewPlan) {
  return (await callApi(`${base}/plans`, planSchema, sending("POST", plan))).data;
}

export type PlanChange = { country?: string; sector?: string; target_date?: string; method?: string; step?: PlanStep };
export function updatePlan(id: string, change: PlanChange, etag?: string) {
  return callApi(`${base}/plans/${at(id)}`, planSchema, sending("PATCH", change, etag));
}

/** Loads one plan resource. */
export function usePlanData<T>(path: string, schema: z.ZodType<T>, version = "") {
  return useApi(base + path, schema, version);
}

export type SavePlan = (change: PlanChange) => Promise<Plan>;
export const planPath = (id: string, part = "") => `/plans/${at(id)}${part && `/${part}`}`;
