import { rememberWork } from "@/app/workspace/home/recent-work";
import { askPixie, pixieErrorMessage, unfinishedCommand } from "@/app/workspace/pixie/ask-pixie";
import { maxMessageLength } from "@/app/workspace/pixie/chat-options";
import { isNavigationRequest, resolveNavigation, type NavigationIntent } from "@/app/workspace/pixie/companion-navigation";
import type { TenderTurn } from "@/app/workspace/pixie/tender-conversation";
import { readSavedChats, saveChatTurn } from "@/app/workspace/pixie/workspace-chats";
import { chatIdentity, isProjectReference, loadProjectPackages, readProjects, readStorage, savePackageTurn, type Project } from "@/app/workspace/workspace-projects";
import { ChatError, type ChatService, type Conversation, type Message } from "./chat-types";

/* Ask PRISM on the chat page, for as long as the PRISM API has no chat: the same answers from the reports, the same
   page commands and the same saved chats as in the workspace. */

const NEVER = "";

function savedProjects(): Project[] {
  try {
    return readProjects(readStorage());
  } catch {
    return [];
  }
}

/** The chats about a draft package are saved with that package. */
function findPackageChat(id: string, projects: Project[]) {
  for (const project of projects) {
    const draft = project.packages.find((item) => id === `draft:${project.id}/${item.id}`);
    if (draft) return { project, draft };
  }
}

/** What a chat is about, as Ask PRISM reads it. */
function chatScope(id: string) {
  const projects = savedProjects();
  const packageChat = findPackageChat(id, projects);
  const saved = readSavedChats().find((chat) => chat.id === id);
  const project = packageChat?.project ?? projects.find((item) => item.id === saved?.workspaceProjectId || (!!saved?.projectId && item.reference === saved.projectId));
  const draft = packageChat?.draft ?? project?.packages.find((item) => item.id === saved?.workspacePackageId);
  return {
    projects, packageChat, project, draft,
    projectId: isProjectReference(project?.reference) ? project?.reference : undefined,
    packageId: saved?.packageId,
    turns: packageChat?.draft.conversation ?? saved?.turns,
  };
}

/** Turns of Ask PRISM as messages of the chat page. An earlier version saved made-up answers with no list of sources, so those keep a "Sample" mark. */
export function messagesOf(id: string, turns: TenderTurn[]): Message[] {
  return turns.flatMap((turn, index): Message[] => {
    const at = turn.at ?? NEVER;
    return [
      { id: `${id}/${index}/question`, role: "user", text: turn.question, created_at: at },
      {
        id: `${id}/${index}/answer`, role: "assistant", text: turn.answer, created_at: at, sample: turn.sources === undefined,
        answer: {
          id: `${id}/${index}`, status: "answered", text: turn.answer, language: "en", blocks: [],
          citations: (turn.sources ?? []).map(({ title, url }, position) => ({ number: position + 1, source_type: "document", title, url })),
        },
      },
    ];
  });
}

/** Whether a message may open a page. Here only a request to open one does ("Open the documents for P156634"), or the
    reply to "Which project?" after such a request. Asking about a project never leaves the chat. */
export const mayOpenPage = (question: string, previous?: string) => previous !== undefined || isNavigationRequest(question);

const notBuilt = async () => { throw new ChatError("not_available", "The backend does not have this part yet."); };

export function prismService(): ChatService {
  const unfinished = new Map<string, string>();
  // Answers that could not be saved stay until the page is closed.
  const unsaved = new Map<string, TenderTurn[]>();
  const turnsOf = (id: string, saved: TenderTurn[] | undefined) => [...(saved ?? []), ...(unsaved.get(id) ?? [])];

  return {
    reports: true,
    maxLength: maxMessageLength,
    async list() {
      const projects = savedProjects();
      const chats = readSavedChats().map(({ id, title, updatedAt }): Conversation => ({
        id, title, updated_at: updatedAt ?? NEVER, planning: !!chatScope(id).draft,
      }));
      const packageChats = projects.flatMap((project) => project.packages.flatMap((draft): Conversation[] => draft.conversation?.length ? [{
        id: `draft:${project.id}/${draft.id}`, title: draft.name, updated_at: draft.conversation.at(-1)?.at ?? NEVER, planning: true, packageChat: true,
      }] : []));
      return [...chats, ...packageChats];
    },
    create: async () => ({ id: crypto.randomUUID(), title: "New chat", updated_at: new Date().toISOString() }),
    async messages(id) {
      const turns = turnsOf(id, chatScope(id).turns);
      if (!turns.length) throw new ChatError("not_found", "This conversation could not be found.");
      return messagesOf(id, turns);
    },
    async send(id, question, progress, signal) {
      const { projects, packageChat, project, draft, projectId, packageId, turns: saved } = chatScope(id);
      const turns = turnsOf(id, saved);
      const previous = unfinished.get(id);
      progress.stage("Reading your request");
      try {
        const { navigation, answer, sources } = await askPixie(question.text, {
          projectId, packageId, draft, turns, previous, hasProject: !!project, hasPackage: !!(draft || packageId),
        }, {
          signal,
          findNavigation: mayOpenPage(question.text, previous) ? (intent: NavigationIntent, stop: AbortSignal) => resolveNavigation(intent, {
            projects, currentProjectId: project?.id, currentPackageId: draft?.id ?? packageId,
            loadPackages: async (item) => {
              const entry = projects.find((candidate) => candidate.id === item.id);
              return entry ? loadProjectPackages(entry, stop) : item.packages;
            },
          }) : undefined,
          onProgress: ({ type, text }) => (type === "stage" ? progress.stage(text) : progress.text?.(text)),
        });
        signal.throwIfAborted();
        const command = unfinishedCommand(question.text, previous, navigation);
        if (command) unfinished.set(id, command);
        else unfinished.delete(id);

        const turn: TenderTurn = { question: question.text, answer, sources, at: new Date().toISOString() };
        try {
          if (packageChat) savePackageTurn(packageChat.project.id, packageChat.draft.id, turn);
          else saveChatTurn(chatIdentity(id, projects, {
            projectId, packageId, workspaceProjectId: project?.id, workspacePackageId: draft?.id,
          }, navigation?.href), turn);
          rememberWork({ kind: "chat", id });
        } catch {
          unsaved.set(id, [...(unsaved.get(id) ?? []), turn]);
          progress.notice?.("The answer stays in this tab because PRISM could not save it.");
        }
        if (navigation?.href) progress.open?.(navigation.href);
        return messagesOf(id, [...turns, turn]).at(-1)!;
      } catch (error) {
        if (signal.aborted) throw error;
        throw new ChatError("error", pixieErrorMessage(error));
      }
    },
    feedback: notBuilt,
    evidence: notBuilt,
  };
}
