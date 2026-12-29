"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import type { ChatService, Evidence } from "./chat-types";
import { SourceItem } from "./sources-panel";

type EvidenceSource = Pick<ChatService, "evidence">;

function Reasons({ service, claimId }: { service: EvidenceSource; claimId: string }) {
  const [state, setState] = useState<{ evidence?: Evidence; error?: string }>({});
  useEffect(() => {
    let current = true;
    service.evidence(claimId).then(
      (evidence) => current && setState({ evidence }),
      (error: Error) => current && setState({ error: error.message }),
    );
    return () => { current = false; };
  }, [service, claimId]);
  if (state.error) return <p role="alert">{state.error}</p>;
  if (!state.evidence) return <p role="status">Loading…</p>;
  const { reason, checks, citations } = state.evidence;
  return (
    <div className="flex flex-col gap-4 text-sm">
      <p className="m-0!">{reason}</p>
      {checks.length ? <div><h3 className="mb-1">Checks</h3><ul className="list-disc ps-5">{checks.map((check) => <li key={check}>{check}</li>)}</ul></div> : null}
      {citations.length ? <div><h3 className="mb-2">Sources</h3><ul className="flex flex-col gap-3">{citations.map((source) => <li key={source.number} className="[&_p]:m-0">{<SourceItem source={source} />}</li>)}</ul></div> : null}
    </div>
  );
}

/** Why PRISM says something. `subject` names what it explains, for screen readers and the title. */
export function WhyDialog({ service, claimId, subject = "answer" }: { service: EvidenceSource; claimId: string; subject?: string }) {
  return (
    <Dialog.Root>
      <Dialog.Trigger className="min-h-8 cursor-pointer rounded-sm px-2 text-sm font-semibold text-primary hover:underline pointer-coarse:min-h-11">Why this?</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="ui-dialog-overlay z-50!" />
        <Dialog.Content className="ui-dialog z-50! max-h-[80dvh] overflow-y-auto">
          <Dialog.Title>Why this {subject}?</Dialog.Title>
          <Dialog.Description>What the {subject} is based on, and how it was checked.</Dialog.Description>
          <Reasons service={service} claimId={claimId} />
          <Dialog.Close className="ui-dialog-close" aria-label="Close"><X aria-hidden className="size-4" /></Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
