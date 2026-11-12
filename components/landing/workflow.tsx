"use client";

import * as Tabs from "@radix-ui/react-tabs";
import { ArrowUpRight, ChartNoAxesColumn, Check, Search } from "lucide-react";

const steps = [
  {
    icon: Search,
    title: "Set the package scope",
    description: "Start with a procurement package and a question about the plan.",
    example: "Riverbend water supply works",
    detail: "Works · Request for bids · US$8 million",
  },
  {
    icon: ChartNoAxesColumn,
    title: "Compare past packages",
    description: "See how long similar procurements took and what teams learned.",
    example: "How long did similar packages take?",
    detail: "24 sample packages · 7–11 months · 9-month median",
  },
  {
    icon: Check,
    title: "Review the brief",
    description: "Check the cited evidence and decide what to carry into STEP.",
    example: "Confirm design readiness before tender.",
    detail: "A procurement specialist checks the cited source before deciding what to do.",
  },
];

export function Workflow() {
  return (
    <section id="how-it-works" className="landing-section workflow" aria-labelledby="workflow-title">
      <div className="wrap">
        <h2 id="workflow-title">From question to planning brief</h2>
        <p className="section-copy">Follow one fictional works package through the proposed PRISM workflow.</p>
        <Tabs.Root defaultValue={steps[0].title}>
          <Tabs.List className="workflow-grid" aria-label="Procurement workflow">
            {steps.map(({ icon: Icon, title, description }) => (
              <Tabs.Trigger className="workflow-step" key={title} value={title}>
                <span className="workflow-icon"><Icon aria-hidden="true" /></span>
                <ArrowUpRight className="workflow-arrow" aria-hidden="true" />
                <span className="workflow-step-title">{title}</span>
                <span className="workflow-step-copy">{description}</span>
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          {steps.map(({ title, example, detail }) => (
            <Tabs.Content className="workflow-example" value={title} key={title}>
              <strong>{example}</strong>
              <p>{detail}</p>
            </Tabs.Content>
          ))}
        </Tabs.Root>
      </div>
    </section>
  );
}
