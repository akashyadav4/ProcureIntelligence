import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

const questions = [
  ["Who is PRISM for?", "PRISM is a proposed tool for World Bank staff who plan and review procurement packages."],
  ["What sources does PRISM use?", "PRISM is designed to use procurement records and lessons from past projects. The Riverbend example uses fictional records."],
  ["How can I check the evidence?", "Open a citation in the planning brief to read the record or passage that supports it."],
  ["Who reviews the planning brief?", "A procurement specialist checks the evidence and decides what action to take."],
  ["How does PRISM work with STEP?", "PRISM helps staff prepare a brief. STEP remains the system of record."],
];

export function Faq() {
  return (
    <section className="landing-section faq" aria-labelledby="faq-title">
      <div className="wrap faq-grid">
        <h2 id="faq-title">Frequently asked questions</h2>
        <Accordion type="single" collapsible>
          {questions.map(([question, answer]) => (
            <AccordionItem key={question} value={question}>
              <AccordionTrigger>{question}</AccordionTrigger>
              <AccordionContent>{answer}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}
