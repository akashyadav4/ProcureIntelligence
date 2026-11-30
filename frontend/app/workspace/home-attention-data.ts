export const attentionTypes = {
  details: "Missing details",
  actions: "Recommended actions",
  lessons: "Lessons to verify",
};

export type AttentionFilters = {
  projectId: string;
  type: keyof typeof attentionTypes | "";
  page: number;
};

export type AttentionPackage = {
  project: { id: string; name: string };
  item: { id: string; name: string; category: string };
  gaps: string[];
  actionCount: number;
  attentionCount: number;
  verifyCount: number;
};

export function readAttentionFilters(params: Pick<URLSearchParams, "get">): AttentionFilters {
  const type = params.get("attentionType");
  const page = Number(params.get("attentionPage"));
  return {
    projectId: params.get("attentionProject") ?? "",
    type: type && Object.hasOwn(attentionTypes, type) ? type as keyof typeof attentionTypes : "",
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
  };
}

export function attentionQuery(filters?: AttentionFilters) {
  const params = new URLSearchParams({ attention: "all" });
  if (filters?.projectId) params.set("attentionProject", filters.projectId);
  if (filters?.type) params.set("attentionType", filters.type);
  if (filters && filters.page > 1) params.set("attentionPage", String(filters.page));
  return params;
}

export function attentionUrl(filters?: AttentionFilters) {
  return `/workspace?view=home&${attentionQuery(filters)}`;
}

export function rankAttentionPackages<T extends AttentionPackage>(tracked: T[]) {
  return tracked.filter(({ attentionCount, verifyCount }) => attentionCount || verifyCount)
    .sort((a, b) => b.attentionCount - a.attentionCount || b.verifyCount - a.verifyCount);
}

const pageSize = 10;

export function attentionPage(rows: AttentionPackage[], filters: AttentionFilters) {
  const matches = rows.filter(({ project, gaps, actionCount, verifyCount }) => {
    if (filters.projectId && project.id !== filters.projectId) return false;
    switch (filters.type) {
      case "details": return gaps.length > 0;
      case "actions": return actionCount > 0;
      case "lessons": return verifyCount > 0;
      default: return true;
    }
  });
  const lastPage = Math.max(1, Math.ceil(matches.length / pageSize));
  const page = Math.min(filters.page, lastPage);
  const start = (page - 1) * pageSize;
  const end = Math.min(start + pageSize, matches.length);
  return { rows: matches.slice(start, end), total: matches.length, page, lastPage, start, end };
}
