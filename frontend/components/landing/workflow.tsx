import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PackageDemo } from "./package-demo";
import "./workflow.css";

export function Workflow() {
  return (
    <>
      <PackageDemo />
      <section className="workflow-walkthrough" aria-labelledby="walkthrough-title">
        <div className="wrap walkthrough-inner">
          <div>
            <h2 id="walkthrough-title">From past projects to a new bridge</h2>
            <p>Follow the evidence from project records to the plan for Riverbend crossing.</p>
          </div>
          <Button asChild>
            <Link href="/hero/landscape-memory">View the walkthrough <ArrowUpRight aria-hidden="true" /></Link>
          </Button>
        </div>
      </section>
    </>
  );
}
