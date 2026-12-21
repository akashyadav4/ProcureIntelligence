import { AdminOnly } from "@/components/auth";
import { EvaluationView } from "@/components/evaluation/evaluation-view";

export default function EvaluationPage() {
  return (
    <div className="w-full">
      <h1 className="text-2xl font-semibold tracking-tight">Quality</h1>
      <p className="mt-2 mb-8 max-w-prose text-ink-muted">
        System quality on 80 planner questions and past award times. Updates after each refresh.
      </p>
      <AdminOnly>
        <EvaluationView />
      </AdminOnly>
    </div>
  );
}
