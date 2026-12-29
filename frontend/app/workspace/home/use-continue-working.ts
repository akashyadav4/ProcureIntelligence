import { useSyncExternalStore } from "react";
import { chatUrl } from "../navigation/workspace-navigation";
import { packageTabLabels, packageTabUrl, projectUrl } from "../pixie/companion-navigation";
import { useWorkspaceChats } from "../pixie/workspace-chats";
import { readProjects, readStorage, subscribe, type Project } from "../workspace-projects";
import { useRecentWork } from "./recent-work";

/** The projects saved in this workspace. */
export function useProjects(): Project[] {
  const saved = useSyncExternalStore(subscribe, readStorage, () => "[]");
  try {
    return readProjects(saved);
  } catch {
    return [];
  }
}

/** The packages and chats opened last, newest first. */
export function useContinueWorking(limit: number) {
  const projects = useProjects();
  const chats = useWorkspaceChats();
  const work = useRecentWork();
  const chatRows = new Map([
    ...chats.map(({ id, title }) => [id, title] as const),
    ...projects.flatMap(({ id, packages }) => packages.flatMap((draft) => (draft.conversation?.length ? [[`draft:${id}/${draft.id}`, draft.name] as const] : []))),
  ].map(([id, title]) => [id, { title, detail: "Chat", href: chatUrl(id) }]));
  const recent = work.flatMap((item) => {
    if (item.kind === "chat") {
      const row = chatRows.get(item.id);
      chatRows.delete(item.id);
      return row ? [row] : [];
    }
    const project = projects.find(({ id, archived }) => id === item.projectId && !archived);
    if (!project) return [];
    const draft = project.packages.find(({ id }) => id === item.packageId);
    if (!draft && !(project.monitoring && item.packageId.startsWith(project.reference + "/"))) return [];
    return [{
      title: draft?.name ?? item.title,
      detail: `${packageTabLabels[item.tab]} · ${project.name}`,
      href: packageTabUrl(`${projectUrl(project.id)}&package=${encodeURIComponent(item.packageId)}`, item.tab),
    }];
  });
  return [...recent, ...chatRows.values()].slice(0, limit);
}
