import assert from "node:assert/strict"
import test from "node:test"
import { getPortfolioModel } from "./model"
import type { PortfolioRequest, PortfolioResponse, Warning } from "./types"

const initial: PortfolioRequest = { view: "ttl", scope: "assigned", period: 7, filters: {} }

function sample(view: PortfolioRequest["view"]): PortfolioResponse {
  return {
    context: {
      view, portfolio: view, defaultAssignment: "assigned", selectedScope: "assigned",
      scopes: [{ id: "assigned", label: "Assigned", projectIds: [], activityIds: [], contractIds: [] }],
      comparisonPeriod: 7, reportingDate: null, upcomingPeriod: { from: null, to: null, days: 30 },
    },
    coverage: { status: "missing", limitations: [] },
    projects: [], activities: [], contracts: [], milestones: [], warnings: [],
    amendments: [], dependencies: [], history: [], evidenceSources: [],
    personalWidgets: { indicators: [], preferences: null },
  }
}

test("missing data stays unavailable and default widgets remain visible", () => {
  const model = getPortfolioModel(sample("ttl"), initial)
  assert.equal(model.available, false)
  assert.equal(model.widgets.length, 2)
})

test("both roles include every open signal in the all-records scope regardless of its date or record links", () => {
  for (const view of ["ttl", "contract_manager"] as const) {
    const response = sample(view)
    response.context.scopes.push({ id: "all", label: "All accessible records", projectIds: [], activityIds: [], contractIds: [] })
    response.context.reportingDate = "2026-02-01"
    const warning: Warning = { id: "old", title: "Old warning", type: "Delay", dimension: "Schedule", severity: "High", status: "active", raisedDate: "2021-01-01" }
    response.warnings = [warning, { ...warning, id: "undated", raisedDate: null }, { ...warning, id: "resolved", status: "resolved" }]
    const model = getPortfolioModel(response, { ...initial, view, scope: "all" })
    assert.deepEqual(model.activeWarnings.map(({ id }) => id), ["old", "undated"])
  }
})

test("scope, milestone dates and warning dates remain independent with partial coverage", () => {
  const request = { ...initial, view: "contract_manager" as const }
  const response = sample(request.view)
  const assignment = response.context.scopes[0]
  const baseWarning: Warning = {
    id: "amendment-warning", title: "Amendment review", type: "contract review",
    dimension: "Cost", severity: "High", status: "active", raisedDate: "2026-01-28",
  }
  Object.assign(assignment, { projectIds: ["p"], activityIds: ["a"], contractIds: ["c"] })
  Object.assign(response.context, {
    reportingDate: "2026-02-01",
    upcomingPeriod: { from: "2026-02-01", to: "2026-03-02", days: 30 },
  })
  response.coverage = { status: "partial", limitations: [] }
  response.projects = [{ id: "p", name: "Project", status: "active", region: "East" }]
  response.activities = [{ id: "a", projectId: "p", name: "Package", method: "RFB" }]
  response.contracts = [
    { id: "c", name: "Assigned", activityId: "a" },
    { id: "other", name: "Outside scope", activityId: "a" },
  ]
  response.milestones = [
    { id: "overdue", name: "Overdue", type: "delivery", contractId: "c", plannedDate: "2026-01-31", expectedDate: "2026-02-10" },
    { id: "due-since-plan", name: "Needs confirmation", type: "delivery", contractId: "c", plannedDate: "2026-01-31", status: "due_since_plan" },
    { id: "upcoming", name: "Upcoming", type: "obligation", contractId: "c", plannedDate: "2026-03-01" },
    { id: "completed", name: "Complete", type: "obligation", contractId: "c", plannedDate: "2026-02-03", actualDate: "2026-01-30" },
    { id: "closed", name: "Closed", type: "obligation", contractId: "c", plannedDate: "2026-02-05", status: "closed" },
    { id: "other-scope", name: "Outside scope", type: "delivery", contractId: "other", plannedDate: "2026-02-03" },
  ]
  response.amendments = [{ id: "amendment", contractId: "c", type: "scope", warningIds: [baseWarning.id] }]
  response.warnings = [
    baseWarning,
    { ...baseWarning, id: "resolved", status: "resolved", contractId: "c", raisedDate: "2025-12-15", resolutionDate: "2026-01-31" },
    { ...baseWarning, id: "unassigned", contractId: "other" },
    { ...baseWarning, id: "outside-period", contractId: "c", raisedDate: "2026-01-15" },
  ]

  const model = getPortfolioModel(response, request)
  assert.equal(model.available, true)
  assert.deepEqual(model.contracts.map(({ id }) => id), ["c"])
  assert.deepEqual(model.overdueMilestones.map(({ id }) => id), ["overdue"])
  assert.deepEqual(model.upcomingMilestones.map(({ id }) => id), ["upcoming"])
  assert.deepEqual(model.newWarnings.map(({ id }) => id), ["amendment-warning"])
  assert.deepEqual(model.resolvedWarnings.map(({ id }) => id), ["resolved"])
  assert.equal(model.warningRefs(baseWarning).amendment, "amendment")
  assert.equal(model.warningRefs(baseWarning).project, "p")
  assert.deepEqual(getPortfolioModel(response, { ...request, filters: { method: "RFP" } }).contracts, [])
})
