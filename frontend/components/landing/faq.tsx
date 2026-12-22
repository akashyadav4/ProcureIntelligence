import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

const questions = [
  ["Who is PRISM for?", "PRISM is designed for World Bank staff who plan and review procurement packages."],
  ["What sources does PRISM use?", "PRISM is designed to use procurement records and lessons from past projects, drawn from World Bank open data."],
  ["How can I check the evidence?", "Open a citation in the planning brief to read the record or passage that supports it."],
  ["Who reviews the planning brief?", "A named procurement specialist checks the evidence and decides what action to take."],
  ["Does PRISM send anything for me?", "No. PRISM suggests and drafts. It does not send messages, submit forms, or change records."],
  ["How does PRISM work with STEP?", "PRISM helps staff prepare a brief. STEP remains the system of record."],
  ["Is PRISM a World Bank product?", "No. PRISM is an independent demo built on World Bank open data. The World Bank has not reviewed or endorsed it."],
];

export function Faq() {
  return (
    <section className="landing-section faq" id="faq" aria-labelledby="faq-title">
      <div className="wrap faq-grid">
        <div>
          <p className="faq-eyebrow">FAQ</p>
          <h2 id="faq-title">Frequently asked questions</h2>
        </div>
        <Accordion type="single" collapsible defaultValue={questions[0][0]}>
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
