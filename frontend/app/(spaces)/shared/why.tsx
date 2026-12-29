"use client";

import { readEvidence } from "@/app/assistant/chat/chat-service";
import { WhyDialog } from "@/app/assistant/chat/why-dialog";

const service = { evidence: readEvidence };

/** The chat page's "Why this?" window. */
export function Why({ claimId, subject }: { claimId: string; subject: string }) {
  return <WhyDialog service={service} claimId={claimId} subject={subject} />;
}
