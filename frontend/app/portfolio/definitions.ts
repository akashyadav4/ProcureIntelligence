import type { Entity, FilterKey, View, Widget } from "./types"

export const VIEWS = {
  ttl: {
    path: "/portfolio/ttl",
    label: "Task Team Leader (TTL)",
    assignment: "My assigned projects",
    description: "Review project readiness, procurement milestones, and delivery dependencies.",
    question: "Will my projects deliver on time?",
    entity: "activities",
  },
  contract_manager: {
    path: "/portfolio/contract-manager",
    label: "Contract / Implementation Manager",
    assignment: "My assigned contracts",
    description: "Review contract delivery, obligations, and amendments.",
    question: "Are contractual commitments on track?",
    entity: "contracts",
  },
} as const satisfies Record<View, {
  path: string
  label: string
  assignment: string
  description: string
  question: string
  entity: Entity
}>

export const FILTER_LABELS = {
  region: "Region",
  country: "Country",
  sector: "Sector",
  practice: "Practice",
  theme: "Theme",
  lead: "Project lead",
  method: "Procurement method",
  stage: "Procurement stage",
  severity: "Risk severity",
} satisfies Record<FilterKey, string>

export const PROJECT_FILTERS = ["region", "country", "sector", "practice", "theme", "lead"] as const

export const RISK_DIMENSIONS: readonly string[] = [
  "Schedule",
  "Cost",
  "Market",
  "Supplier",
  "Implementation",
  "External",
  "Institutional",
  "Integrity & compliance",
]

export function riskDimensionKey(value: string) {
  return value.trim().toLowerCase().replace(" and ", " & ")
}

export const DEFAULT_WIDGETS: Record<View, Widget[]> = {
  ttl: [
    { id: "upcoming-by-project", title: "Upcoming procurement milestones by project", indicator: "upcoming-milestones", group: "project", visualization: "bar", order: 0, size: "half", scope: "follow" },
    { id: "delayed-by-project", title: "Delayed procurement activities by project", indicator: "delayed-activities", group: "project", visualization: "bar", order: 1, size: "half", scope: "follow" },
  ],
  contract_manager: [
    { id: "contract-value-by-project", title: "Contract value by project", indicator: "contract-value", group: "project", visualization: "bar", order: 0, size: "half", scope: "follow" },
    { id: "delayed-by-country", title: "Delayed contracts by country", indicator: "delayed-contracts", group: "country", visualization: "bar", order: 1, size: "half", scope: "follow" },
  ],
}
