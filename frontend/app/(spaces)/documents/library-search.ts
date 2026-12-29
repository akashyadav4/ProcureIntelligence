import type { Evidence, LibraryDocument } from "../shared/contract";

export type Filters = { topic: string; type: string; code: string; from: string; to: string; evidence: string };
/** The names the filters have in the address. */
export const filterNames = ["topic", "type", "code", "from", "to", "evidence"] as const;
/** Stands for the documents whose type the records do not give. */
export const NO_TYPE = "none";
export const typeOf = ({ type }: LibraryDocument) => type ?? NO_TYPE;

/** `relevant` is the evidence that is about the topic, or all of it when the document itself is or no topic is given. */
export type Match = { document: LibraryDocument; relevant: Evidence[] | null };

export function searchDocuments(documents: LibraryDocument[], { topic, type, code, from, to, evidence }: Filters): Match[] {
  const words = topic.toLowerCase().split(/\s+/).filter(Boolean);
  const about = (text: string) => words.every((word) => text.toLowerCase().includes(word));
  return documents.flatMap((document) => {
    const { name, id, published_on: date, project_id } = document;
    if ((type && typeOf(document) !== type) || (code && !project_id.toLowerCase().includes(code.trim().toLowerCase()))) return [];
    if ((from && date < from) || (to && date > to) || (evidence && !document.evidence?.length)) return [];
    if (about(`${name} ${document.type ?? ""} ${id}`)) return [{ document, relevant: document.evidence }];
    const relevant = document.evidence?.filter(({ text, detail }) => about(`${text} ${detail ?? ""}`)) ?? [];
    return relevant.length ? [{ document, relevant }] : [];
  });
}

/** How many documents each type has, the largest first. */
export function countTypes(documents: LibraryDocument[]) {
  const counts = new Map<string, number>();
  for (const document of documents) counts.set(typeOf(document), (counts.get(typeOf(document)) ?? 0) + 1);
  return [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
}
