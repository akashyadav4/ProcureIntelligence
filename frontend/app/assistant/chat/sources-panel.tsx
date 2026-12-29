"use client";

import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { formatDay } from "./answer-blocks";
import type { Citation } from "./chat-types";

const plain = (value: string) => value.replaceAll("_", " ");

export function SourceItem({ source }: { source: Citation }) {
  const { query } = source;
  return (
    <>
      <p className="font-semibold break-words">
        [{source.number}] {source.url
          ? <a href={source.url} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2">{source.title}<span className="sr-only"> (opens in a new tab)</span></a>
          : source.title}
      </p>
      <p className="mt-0.5 text-sm text-muted-foreground">
        {source.source_type === "dataset"
          ? ["Dataset", query ? `${plain(query.measure)} by ${plain(query.group_by)}` : "", query?.period ? plain(query.period) : "", source.as_of ? `data from ${formatDay(source.as_of)}` : ""].filter(Boolean).join(", ")
          : [source.document_id, source.locator].filter(Boolean).join(", ")}
      </p>
      {source.passage ? <blockquote className="mt-2 border-s-4 border-primary bg-accent px-3 py-2 text-sm break-words">{source.passage}</blockquote> : null}
    </>
  );
}

/** The sources of one answer, beside the conversation. `focus` is the source a marker in the text points to. */
export function SourcesPanel({ citations, focus, onClose }: { citations: Citation[]; focus: number | null; onClose: () => void }) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (focus !== null) list.current?.querySelector<HTMLElement>(`[data-source="${focus}"]`)?.focus();
  }, [focus]);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-1">
        <h2 className="text-base">Sources</h2>
        <button type="button" aria-label="Close sources" onClick={onClose} className="grid size-9 cursor-pointer place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground pointer-coarse:size-11">
          <X aria-hidden className="size-4" />
        </button>
      </div>
      <ul ref={list} className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2">
        {citations.map((source) => (
          <li key={source.number} data-source={source.number} tabIndex={-1} className={`rounded-lg p-2 ${focus === source.number ? "bg-accent" : ""}`}>
            <SourceItem source={source} />
          </li>
        ))}
      </ul>
    </div>
  );
}
