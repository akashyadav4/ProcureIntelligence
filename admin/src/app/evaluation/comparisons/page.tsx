import { AdminOnly } from "@/components/auth";
import { EvaluationView } from "@/components/evaluation/evaluation-view";

export default function ComparisonsPage() {
  return (
    <div className="w-full">
      <h1 className="text-2xl font-semibold tracking-tight">Comparisons</h1>
      <p className="mt-2 mb-6 max-w-prose text-ink-muted">A candidate change (a new search index, a prompt version, another model) is measured against what is live before it replaces it. Evaluate, then promote or discard.</p>
      <AdminOnly>
        <EvaluationView part="comparisons" />
      </AdminOnly>
    </div>
  );
}
