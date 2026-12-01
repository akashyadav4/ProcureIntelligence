"use client";

// A page picture with boxes drawn over it (a table's outline, a figure's place). Boxes come in PDF points with the
// origin at the top-left (pdfplumber's frame), and the page size in the same points, so each box is placed as a
// percentage of the page and stays right at any display width.
import { debugApi } from "@/lib/api/debug";

export interface PageBox {
  bbox: [number, number, number, number];   // x0, top, x1, bottom in PDF points
  label: string;
  tone: "table" | "figure";
}

const TONE = {
  table: "border-brand-2 bg-brand-2/10 text-brand",
  figure: "border-risk-medium bg-risk-medium/10 text-risk-medium",
};

export function PageImage({ runId, page, size, boxes = [] }: {
  runId: string;
  page: number;
  size?: { width: number; height: number } | null;
  boxes?: PageBox[];
}) {
  return (
    <div className="relative w-full overflow-hidden rounded border border-line bg-white">
      {/* eslint-disable-next-line @next/next/no-img-element -- a picture served by the backend for this run */}
      <img src={debugApi.pageImage(runId, page)} alt={`Page ${page}`} className="block w-full" loading="lazy" />
      {size && boxes.map((b, i) => {
        const [x0, top, x1, bottom] = b.bbox;
        return (
          <div key={i} title={b.label}
            className={`absolute border-2 ${TONE[b.tone]}`}
            style={{
              left: `${(x0 / size.width) * 100}%`, top: `${(top / size.height) * 100}%`,
              width: `${((x1 - x0) / size.width) * 100}%`, height: `${((bottom - top) / size.height) * 100}%`,
            }}>
            <span className="absolute -top-5 left-0 rounded bg-surface px-1 text-[10px] font-semibold">{b.label}</span>
          </div>
        );
      })}
    </div>
  );
}
