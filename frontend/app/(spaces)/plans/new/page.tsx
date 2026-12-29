import type { Metadata } from "next";
import { NewPlan } from "./new-plan";

export const metadata: Metadata = { title: "Start a plan | PRISM" };

export default function NewPlanPage() {
  return <NewPlan />;
}
