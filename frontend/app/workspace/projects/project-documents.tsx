import { ArrowUpRight, FileText } from "lucide-react";
import { formatDate, sourceUrl, type ProjectDocument } from "../monitoring/monitoring-data";

export function ProjectDocuments({ documents }: { documents: ProjectDocument[] }) {
  return <ul className="project-document-list">
    {documents.map((document) => {
      const pdf = sourceUrl(document.pdfUrl);
      const text = sourceUrl(document.textUrl);
      const title = document.title || "Document " + document.docId;
      return <li key={document.docId}>
        <FileText size={20} aria-hidden="true" />
        <div className="project-document-info">
          <h3>{title}</h3>
          <p>{[document.type, document.date && formatDate(document.date)].filter(Boolean).join(" · ")}</p>
        </div>
        {pdf || text ? <div className="project-document-links">
          {pdf && <a href={pdf} target="_blank" rel="noreferrer" aria-label={`Open PDF for ${title}`}>Open PDF <ArrowUpRight size={14} aria-hidden="true" /></a>}
          {text && <a href={text} target="_blank" rel="noreferrer" aria-label={`Open text for ${title}`}>Open text <ArrowUpRight size={14} aria-hidden="true" /></a>}
        </div> : <p className="project-document-unavailable">Source links unavailable</p>}
      </li>;
    })}
  </ul>;
}
