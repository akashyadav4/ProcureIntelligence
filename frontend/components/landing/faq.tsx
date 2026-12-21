import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";

const questions = [
  ["Who is Prism for?", "Prism is designed for World Bank staff who plan and review procurement packages."],
  ["What sources does Prism use?", "Prism is designed to use procurement records and lessons from past projects, drawn from World Bank open data."],
  ["How can I check the evidence?", "Open a citation in the planning brief to read the record or passage that supports it."],
  ["Who reviews the planning brief?", "A named procurement specialist checks the evidence and decides what action to take."],
  ["Does Prism send anything for me?", "No. Prism suggests and drafts. It does not send messages, submit forms, or change records."],
  ["How does Prism work with STEP?", "Prism helps staff prepare a brief. STEP remains the system of record."],
  ["Is Prism a World Bank product?", "No. Prism is an independent demo built on World Bank open data. The World Bank has not reviewed or endorsed it."],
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
