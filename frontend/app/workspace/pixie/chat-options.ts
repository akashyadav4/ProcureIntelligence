import { BookOpen, CalendarClock, CalendarDays, FolderOpen, ListChecks, Route, ShieldAlert } from "lucide-react";
import { useState } from "react";

/* What a message to Pixie can hold and the prompts offered with it, shared by Ask PRISM and the chat page. */

export const starters = [
  { label: "Build a tender timeline", icon: CalendarDays },
  { label: "Check what’s missing", icon: ListChecks },
  { label: "Draft the next steps", icon: Route },
];

// Documents people attach on the chat page. Pixie's answer service does not read them yet,
// so they stay in this browser tab and the box says so.
export const documentTypes = ".pdf,.doc,.docx,.txt,.md,.csv,.xls,.xlsx,.ppt,.pptx";
const maxDocuments = 5;
const maxDocumentBytes = 25 * 1024 * 1024;

export function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export const maxMessageLength = 1500;
// The answer model's name as the chat page shows it. The model itself is set on the
// server (PROCINTEL_LLM_MODEL); change this label to match it.
export const answerModel = "GPT-4o";

/** The prompts of a new chat. Ask PRISM reads the reports and opens pages; the backend's chat answers from the records. */
export const promptsFor = (reports: boolean) => reports ? [
  { label: "Find lessons", prompt: "Find lessons from similar procurements.", icon: BookOpen },
  { label: "Review risks", prompt: "What risks should I check before issuing a tender?", icon: ShieldAlert },
  { label: "Open projects", prompt: "Open projects", icon: FolderOpen },
] : [
  { label: "Review risks", prompt: "What are the high risks, and what causes them?", icon: ShieldAlert },
  { label: "See late steps", prompt: "Which procurement steps are late?", icon: CalendarClock },
  { label: "List projects", prompt: "Which projects can you answer about?", icon: FolderOpen },
];

/** The documents attached to a message. */
export function useChatDocuments() {
  const [documents, setDocuments] = useState<File[]>([]);
  const [notice, setNotice] = useState("");

  function attach(files: FileList | File[]) {
    const accepted = documentTypes.split(",");
    const added: File[] = [];
    const skipped: string[] = [];
    for (const file of Array.from(files)) {
      const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
      if (!accepted.includes(extension)) skipped.push(`${file.name} is not a supported document type`);
      else if (file.size > maxDocumentBytes) skipped.push(`${file.name} is larger than 25 MB`);
      else added.push(file);
    }
    const next = [...documents];
    for (const file of added) {
      if (next.some((item) => item.name === file.name && item.size === file.size)) continue;
      if (next.length >= maxDocuments) { skipped.push(`Only ${maxDocuments} documents can be attached`); break; }
      next.push(file);
    }
    setDocuments(next);
    setNotice(skipped.length ? [...new Set(skipped)].join(". ") + "." : "");
  }

  return {
    documents, notice, attach,
    remove: (index: number) => setDocuments((current) => current.filter((_, position) => position !== index)),
    dismiss: () => setNotice(""),
    clear: () => { setDocuments([]); setNotice(""); },
  };
}
