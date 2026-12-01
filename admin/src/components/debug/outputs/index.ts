// Which viewer shows a stage's outputs. A stage without one here shows its summary only (Source and Search index,
// whose output is their summary). Viewers live in document/ (stages 1 to 9) and question/ (10 to 15); the shared
// pieces (page strip, passage card, model calls, the items hook) stay here. To add one: write it in its part's folder
// and list it below.
import type { ComponentType } from "react";
import { ChunkingOutput } from "./document/chunking-output";
import { EmbeddingOutput } from "./document/embedding-output";
import { ExtractOutput } from "./document/extract-output";
import { FiguresOutput } from "./document/figures-output";
import { IdentifyOutput } from "./document/identify-output";
import { TablesOutput } from "./document/tables-output";
import { TaggingOutput } from "./document/tagging-output";
import { AnswerOutput } from "./question/answer-output";
import { CallsOutput } from "./question/calls-output";
import { EvidenceOutput } from "./question/evidence-output";
import { PromptOutput } from "./question/prompt-output";
import { RetrievalOutput } from "./question/retrieval-output";
import type { OutputProps } from "./types";

export const OUTPUTS: Record<string, ComponentType<OutputProps>> = {
  identify: IdentifyOutput,
  extract: ExtractOutput,
  tables: TablesOutput,
  figures: FiguresOutput,
  chunking: ChunkingOutput,
  embedding: EmbeddingOutput,
  tagging: TaggingOutput,
  question: CallsOutput,
  retrieval: RetrievalOutput,
  evidence: EvidenceOutput,
  prompt: PromptOutput,
  model: CallsOutput,
  answer: AnswerOutput,
};
