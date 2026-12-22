import type { ComponentType } from "react";
import type { StepProps } from "./journey-data";
import { StepAward } from "./step-award";
import { StepBidding } from "./step-bidding";
import { StepBrief } from "./step-brief";
import { StepEvaluation } from "./step-evaluation";
import { StepEvidence } from "./step-evidence";
import { StepOutcome } from "./step-outcome";
import { StepPlan } from "./step-plan";
import { StepPpsd } from "./step-ppsd";

/** The panels, one per journey step. */
export const stepPanels: Partial<Record<number, ComponentType<StepProps>>> = { 1: StepEvidence, 2: StepPpsd, 3: StepPlan, 4: StepBidding, 5: StepEvaluation, 6: StepAward, 7: StepBrief, 8: StepOutcome };
