export const workspaceKey = "prism-workspace-v1";
export const chatsKey = "prism-chats-v1";
export const preferencesKey = "prism-pixie-v1";
export const recentWorkKey = "prism-recent-work-v1";
export const demoStoreKeys = [workspaceKey, chatsKey, preferencesKey, recentWorkKey] as const;

export type DemoStoreKey = (typeof demoStoreKeys)[number];
export type DemoStores = Partial<Record<DemoStoreKey, { value: string; revision: number }>>;
export type DemoProfile = { id: string; name: string; role: string; avatar: string };
export type DemoSession = { profile: DemoProfile | null; stores: DemoStores | null };
