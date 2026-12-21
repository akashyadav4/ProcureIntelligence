import { AdminOnly } from "@/components/auth";
import { EvaluationView } from "@/components/evaluation/evaluation-view";

export default function PredictionModelPage() {
  return (
    <div className="w-full">
      <h1 className="text-2xl font-semibold tracking-tight">Prediction model</h1>
      <p className="mt-2 mb-6 max-w-prose text-ink-muted">Forecast error against the baseline, where the model is used, and drift checks.</p>
      <AdminOnly>
        <EvaluationView part="model" />
      </AdminOnly>
    </div>
  );
}
