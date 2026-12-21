/** What each admin page is called and what it is for: one place for the page heading and the breadcrumb in the top bar. */
export type PageMeta = { group: string; title: string; description: string; note?: string };

const SETTING = "Changes apply to the next request and persist after restart.";

export const PAGES: Record<string, PageMeta> = {
  "/data": { group: "Data layer", title: "Data flow", description: "Live status of every layer, from source to serving." },
  "/data/model": { group: "Data layer", title: "Data model", description: "Every table the backend serves, measured on live data." },
  "/data/target": { group: "Data layer", title: "Target architecture", description: "Target architecture: what is built, partial or missing." },
  "/data/sources": { group: "Data layer", title: "Sources and contract", description: "Data sources and the contract they are checked against." },
  "/data/activity": { group: "Data layer", title: "Activity", description: "Background work and recent syncs." },
  "/data/coverage": { group: "Data layer", title: "Coverage", description: "What the stored documents cover, and known gaps." },
  "/data/api": { group: "Data layer", title: "API", description: "Every backend endpoint, with interactive documentation." },
  "/pipeline": { group: "Pipeline", title: "Connectors", description: "Each source is read on its interval; only changes are processed." },
  "/pipeline/events": { group: "Pipeline", title: "Event log", description: "What changed in the data, and what the rules did." },
  "/pipeline/rules": { group: "Pipeline", title: "Rules", description: "Actions that run when a data event arrives." },
  "/pipeline/debug": { group: "Pipeline", title: "Debugging", description: "Run one document through the pipeline in a sandbox. Nothing is saved." },
  "/pipeline/status": { group: "Pipeline", title: "Package status", description: "Thresholds that set a package's status." },
  "/evaluation": { group: "Quality", title: "Overview", description: "System quality, measured on a fixed set of planner questions." },
  "/evaluation/comparisons": { group: "Quality", title: "Comparisons", description: "A candidate change measured against what is live." },
  "/evaluation/model": { group: "Quality", title: "Prediction model", description: "The model that forecasts award times." },
  "/config": { group: "Settings", title: "Accounts", description: "Who can sign in to this portal.", note: SETTING },
  "/config/models": { group: "Settings", title: "Models", description: "Models that answer, check, embed and describe. Keys are write-only.", note: SETTING },
  "/config/background-work": { group: "Settings", title: "Background work", description: "Scheduled jobs and their timing.", note: SETTING },
  "/config/search": { group: "Settings", title: "Search", description: "How search selects passages for an answer.", note: SETTING },
  "/config/answer-checks": { group: "Settings", title: "Answer checks", description: "How each answer sentence is checked against sources.", note: SETTING },
  "/config/assessment": { group: "Settings", title: "Assessment", description: "How a planned package is assessed.", note: SETTING },
  "/config/data-scope": { group: "Settings", title: "Data scope", description: "Dev mode: limit the data to chosen projects, per role.", note: SETTING },
  "/config/passages": { group: "Settings", title: "Passages", description: "How documents are cut into passages.", note: SETTING },
};

export const pageFor = (path: string): PageMeta | undefined => PAGES[path.length > 1 ? path.replace(/\/$/, "") : path];
