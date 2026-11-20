// Which viewer shows a stage's outputs. A stage without one here shows its summary only (e.g. Source, whose output
// is its summary). To add a stage's viewer: write it in this folder and list it below.
import type { ComponentType } from "react";
import { ChunkingOutput } from "./chunking-output";
import { ExtractOutput } from "./extract-output";
import { FiguresOutput } from "./figures-output";
import { IdentifyOutput } from "./identify-output";
import { TablesOutput } from "./tables-output";
import type { OutputProps } from "./types";

export const OUTPUTS: Record<string, ComponentType<OutputProps>> = {
  identify: IdentifyOutput,
  extract: ExtractOutput,
  tables: TablesOutput,
  figures: FiguresOutput,
  chunking: ChunkingOutput,
};
