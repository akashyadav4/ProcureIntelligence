import { askQuestion, type AskAnswer } from "./ask-stream";
import { isNavigationRequest, readNavigationCommand, type NavigationIntent, type NavigationResult } from "./companion-navigation";
import type { TenderContext, TenderTurn } from "./tender-conversation";

/** What the chat is about, and what was said before. */
export type PixieContext = {
  projectId?: string;
  packageId?: string;
  draft?: TenderContext;
  hasProject: boolean;
  hasPackage: boolean;
  turns: TenderTurn[];
  /** The page command that still needs a name or an ID. */
  previous?: string;
};
export type FindNavigation = (intent: NavigationIntent, signal: AbortSignal) => Promise<NavigationResult>;
/** `navigation` is set when the message was a page command, not a question for the reports. */
export type PixieReply = AskAnswer & { navigation?: NavigationResult };

/** Asks Pixie: opens a workspace page when the message asks for one, or else searches the reports. */
export async function askPixie(question: string, { projectId, packageId, draft, hasProject, hasPackage, turns, previous }: PixieContext, {
  findNavigation, signal, onProgress,
}: {
  findNavigation?: FindNavigation;
  signal: AbortSignal;
  onProgress: (event: { type: "stage" | "sentence"; text: string }) => void;
}): Promise<PixieReply> {
  const context = [
    projectId && `World Bank project ${projectId}`,
    packageId && `procurement package ${packageId}`,
    draft?.category && `draft category ${draft.category}`,
    draft?.method && `draft method ${draft.method}`,
    draft?.tenderDate && `planned tender date ${draft.tenderDate}`,
  ].filter(Boolean).join("; ");

  let navigation: NavigationResult | undefined;
  if (findNavigation) {
    const command = readNavigationCommand(question);
    if (command) navigation = await findNavigation(command, signal);
    const reportQuestion = /^(?:why|how long|what could|explain|summarize|draft|build|check)\b/i.test(question);
    if (!navigation?.href && (!command || command.packageQuery || command.projectQuery) && !reportQuestion) {
      try {
        const response = await fetch("/api/pixie/navigation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question, previous, hasProject, hasPackage }),
          signal,
        });
        const result: { intent?: NavigationIntent; message?: string } = await response.json();
        if (!response.ok) throw new Error(result.message);
        if (result.intent) navigation = await findNavigation(result.intent, signal);
        else if (!navigation && isNavigationRequest(question)) {
          navigation = { message: "Which workspace view should I open? You can name a project, package, or tab." };
        }
      } catch (error) {
        if (signal.aborted || (!navigation && isNavigationRequest(question))) throw error;
      }
    }
  }
  if (navigation) return { answer: navigation.message, sources: [], navigation };

  onProgress({ type: "stage", text: "Searching the reports…" });
  const recent = turns.slice(-2).map((turn) => `User: ${turn.question.slice(0, 250)}\nPixie: ${turn.answer.slice(0, 450)}`).join("\n");
  const reportQuestion = [question, context && `Context: ${context}.`, recent && `Previous turns:\n${recent}`].filter(Boolean).join("\n\n");
  return askQuestion(reportQuestion, signal, onProgress);
}

/** The page command to remember for the next message: the one that still needs a name or an ID. */
export function unfinishedCommand(question: string, previous: string | undefined, navigation: NavigationResult | undefined) {
  return navigation && !navigation.href ? previous ?? question : undefined;
}

export function pixieErrorMessage(error: unknown) {
  return error instanceof Error && !(error instanceof TypeError) && !(error instanceof SyntaxError)
    ? error.message
    : "Could not load the answer. Try again.";
}
