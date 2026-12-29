import { CircleCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { sectionIds, type Check } from "../../shared/contract";
import styles from "../../shared/spaces.module.css";
import { planUrl } from "../phases";
import own from "../plans.module.css";

/** What a check found. With `planId`, each problem links to the section it is in. */
export function Findings({ findings, planId }: { findings: Check["findings"]; planId?: string }) {
  return (
    <ul className={own.findings}>
      {findings.map(({ result, message, text_span: span, section_id: id }) => {
        const section = sectionIds.find((item) => item === id);
        return <li key={`${id}-${message}`} data-result={result}>
          {result === "pass" ? <CircleCheck size={18} aria-hidden="true" /> : <TriangleAlert size={18} aria-hidden="true" />}
          <div><span className="sr-only">{result === "pass" ? "Pass: " : "Check: "}</span>{span ? <><q>{span}</q> </> : null}{message}
            {planId && section && result === "check" ? <> <Link className={styles.link} href={planUrl(planId, "draft", section)}>Fix in draft</Link></> : null}</div>
        </li>;
      })}
    </ul>
  );
}
