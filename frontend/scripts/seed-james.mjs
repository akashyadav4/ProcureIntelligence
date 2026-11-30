import { demoDatabasePath, demoProfileId, openDemoDatabase } from "../app/api/demo-profile/database.mjs";

const selection = {
  P176429: ["CWSIP/S14", "CWSIP/S11", "CWSIP/S8(R)"],
  P171422: ["PK-PIU KWSSIP 2-548153-CS-INDV", "PK-PIU KWSSIP 2-553593-CS-CQS", "PK-PIU KWSSIP 2-556343-CS-CQS"],
  P181428: ["2.2.BÜGEM.GO.10", "2.2.BÜGEM.GO.11", "2.2.BÜGEM.NCS.08"],
  P506611: ["PIC-TDFP-CS-3", "TDFP-CS-CQS-2", "TDFP-CS-IC-5"],
  P180965: ["TO-MOH-533821-CS-INDV", "TO-MOH-533823-CS-INDV", "TO-MFNP-537653-CS-INDV"],
  P181166: ["HN-SIT-551833-CS-QCBS", "HN-SIT-525946-CS-QCBS", "HN-SIT-528714-CS-QCBS"],
};

const endpoint = "http://127.0.0.1:3000/api/monitoring";
const workspaceKey = "prism-workspace-v1";
const categories = { CS: "Consulting services", CW: "Works", GO: "Goods", NC: "Non-consulting services" };
const countryNames = new Intl.DisplayNames("en", { type: "region", fallback: "none" });
const date = (value) => value === null || (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)));

async function read(path, timeout = 25_000) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetch(endpoint + path, { signal: AbortSignal.timeout(timeout) });
    if (response.ok) return response.json();
    if (response.status !== 502 || attempt === 1) throw new Error(`Monitoring returned ${response.status} for ${path}.`);
  }
}

function mergeProjects(existing, imported) {
  const projects = [...existing];
  for (const incoming of imported) {
    const index = projects.findIndex(({ reference }) => reference === incoming.reference);
    if (index < 0) {
      projects.push(incoming);
      continue;
    }
    const saved = projects[index];
    const followed = new Map((saved.followedPackages ?? []).map((item) => [item.id, item]));
    for (const item of incoming.followedPackages) {
      followed.set(item.id, { ...followed.get(item.id), ...item });
    }
    projects[index] = { ...incoming, ...saved, catalog: incoming.catalog, monitoring: true, followedPackages: [...followed.values()] };
  }
  return projects;
}

const database = openDemoDatabase();
try {
  const getWorkspace = database.prepare("SELECT value FROM demo_workspace WHERE profile_id = ? AND store = ?");
  if (getWorkspace.get(demoProfileId, workspaceKey) && !process.argv.includes("--refresh")) {
    console.log("James’s saved workspace already exists. Use --refresh to add the demo selection and refresh its plans.");
  } else {
    const catalog = await read("/projects");
    if (!Array.isArray(catalog.projects)) throw new Error("The project catalog did not return projects.");
    const workspace = await Promise.all(Object.entries(selection).map(async ([reference, packageIds]) => {
      const card = catalog.projects.find(({ projectId }) => projectId === reference);
      if (!card?.name || !card.country) throw new Error(`Project ${reference} is missing from the catalog.`);
      const [project, timelines] = await Promise.all([
        read(`/projects/${reference}?include=packages`),
        read(`/projects/${reference}/package-timelines?planned=true`, 92_000),
      ]);
      if (project.projectId !== reference || !Array.isArray(project.packageList)
        || timelines.projectId !== reference || !Array.isArray(timelines.packages)) throw new Error(`Could not validate project ${reference}.`);
      const followedPackages = packageIds.map((packageId) => {
        const id = `${reference}/${packageId}`;
        const item = project.packageList.find((record) => record.packageId === id && record.projectId === reference);
        if (!item || item.status !== "active") throw new Error(`Could not validate active package ${id}.`);
        const timeline = timelines.packages.find((record) => record.packageId === id && record.projectId === reference);
        if (typeof timeline?.contractEnded !== "boolean" || !Array.isArray(timeline.milestones)
          || !timeline.milestones.every((item) => typeof item.key === "string" && typeof item.label === "string" && date(item.plannedDate) && date(item.actualDate))) {
          throw new Error(`Could not validate the timeline for ${id}.`);
        }
        const plan = {
          contractEnded: timeline.contractEnded, hasPlan: !!timeline.plan,
          milestones: timeline.milestones.map(({ key, label, plannedDate, actualDate }) => ({ key, label, plannedDate, actualDate })),
        };
        return { id, name: item.description?.trim() || id, category: categories[item.procGroup] ?? "", plan };
      });
      const code = card.country.code;
      const country = (/^[A-Z]{2}$/.test(code ?? "") ? countryNames.of(code) : undefined) ?? card.country.name ?? "";
      return { id: `james-${reference}`, name: card.name.trim(), reference, country, catalog: card, monitoring: true, packages: [], followedPackages };
    }));

    database.exec("BEGIN IMMEDIATE");
    database.prepare("INSERT INTO demo_profiles (id, name, role, avatar) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET avatar = excluded.avatar")
      .run(demoProfileId, "James", "Procurement specialist", "J");
    const previous = getWorkspace.get(demoProfileId, workspaceKey);
    const projects = mergeProjects(previous ? JSON.parse(previous.value) : [], workspace);
    database.prepare(`INSERT INTO demo_workspace (profile_id, store, value) VALUES (?, ?, ?)
      ON CONFLICT(profile_id, store) DO UPDATE SET value = excluded.value, revision = revision + 1
      WHERE value <> excluded.value`).run(demoProfileId, workspaceKey, JSON.stringify(projects));
    const insertStore = database.prepare("INSERT OR IGNORE INTO demo_workspace (profile_id, store, value) VALUES (?, ?, ?)");
    insertStore.run(demoProfileId, "prism-chats-v1", "[]");
    insertStore.run(demoProfileId, "prism-pixie-v1", "{}");
    insertStore.run(demoProfileId, "prism-recent-work-v1", "[]");
    database.exec("COMMIT");
    console.log(`Saved ${projects.length} projects and ${projects.reduce((count, project) => count + (project.followedPackages?.length ?? 0), 0)} tracked packages for James.`);
  }
  console.log(demoDatabasePath);
} finally {
  database.close();
}
