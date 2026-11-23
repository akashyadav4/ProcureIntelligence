import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PackageDemo } from "./package-demo";
import "./workflow.css";

export function Workflow() {
  return (
    <>
      <PackageDemo />
      <div className="workflow-walkthrough">
        <Button asChild>
          <Link href="/hero/landscape-memory" aria-describedby="walkthrough-description">
            Understand PRISM <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
        <p id="walkthrough-description">See how records from past projects inform plans for a new bridge.</p>
      </div>
    </>
  );
}
