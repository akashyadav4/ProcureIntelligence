import { AdminOnly } from "@/components/auth";
import { EvaluationView } from "@/components/evaluation/evaluation-view";

export default function PredictionModelPage() {
  return (
    <div className="w-full">
      <h1 className="text-2xl font-semibold tracking-tight">Prediction model</h1>
      <p className="mt-2 mb-6 max-w-prose text-ink-muted">The model that forecasts award times at each retrain: its error against the baseline (the median of comparable packages), where it is used, and the latest drift checks.</p>
      <AdminOnly>
        <EvaluationView part="model" />
      </AdminOnly>
    </div>
  );
}
