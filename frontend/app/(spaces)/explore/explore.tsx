"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useCallback, useMemo, useRef, useState, type FormEvent } from "react";
import { ChevronsUpDown, Layers, Map as MapIcon, MapPin, PanelLeftClose, PanelLeftOpen, RotateCcw, Search, Sparkles, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatUsd, projectMatches } from "@/app/workspace/monitoring/monitoring-data";
import { codeLabel } from "@/app/workspace/planning/plan-data";
import { messageOf } from "@/lib/api-client";
import { send, useContract } from "../shared/contract";
import styles from "../shared/spaces.module.css";
import { DataTable, PageHead, Pending, Tag } from "../shared/ui";
import { answerSchema, hasCoordinates, mapSchema, packageName, packagesByLocation, subjects, type MapRule, type MapSource, type MapSubject } from "./explore-data";
import { AgentPanel, DataPanel, ProjectDetails, type Exchange } from "./explore-panel";
import type { Place } from "./project-map";

const ProjectMap = dynamic(() => import("./project-map"), {
  ssr: false,
  loading: () => <div role="status" className="exploreMapLoading">Loading map…</div>,
});

const colorOptions = { default: "Location precision", implementationStatus: "Implementation status", stage: "Package status" };
const markerColors: Record<string, string> = {
  awarded: "#176d51", open: "#0071bc", planned: "#805517", cancelled: "#a43642",
  completed: "#176d51", some_work_completed: "#176d51", in_progress: "#0071bc",
  planned_or_preparatory: "#805517", unknown: "#6d7e91",
};

type MapView = {
  query: string;
  country: string;
  sector: string;
  subject: MapSubject;
  color: keyof typeof colorOptions;
  size: "uniform" | "valueUsd";
  reported: boolean;
  approximate: boolean;
  rules: MapRule[];
};

const initialView: MapView = {
  query: "", country: "", sector: "", subject: "projects", color: "default", size: "uniform",
  reported: true, approximate: true, rules: [],
};

type ContextTab = "details" | "data" | "agent";

export function Explore() {
  const projectParam = useSearchParams().get("project");
  const projectId = projectParam?.toUpperCase() ?? "";
  const [view, setView] = useState(initialView);
  const [history, setHistory] = useState<{ view: MapView; projectId: string }[]>([]);
  const [search, setSearch] = useState("");
  const [controls, setControls] = useState(true);
  const [results, setResults] = useState(false);
  const [visibleRows, setVisibleRows] = useState(12);
  const [tab, setTab] = useState<ContextTab | "">(projectId ? "details" : "");
  const [locationId, setLocationId] = useState("");
  const [packageId, setPackageId] = useState("");
  const [question, setQuestion] = useState("");
  const [attached, setAttached] = useState<MapSource[]>([]);
  const [messages, setMessages] = useState<Exchange[]>([]);
  const [asking, setAsking] = useState(false);
  const revision = useRef(0);

  const query = new URLSearchParams();
  if (/^P\d{6}$/.test(projectId)) query.set("projectId", projectId);
  if (view.rules.length) query.set("rules", JSON.stringify(view.rules));
  const { data, error, retry } = useContract(projectParam && !query.has("projectId")
    ? null : "geospatial" + (query.size ? `?${query}` : ""), mapSchema);

  const updateProject = useCallback((next: string) => {
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("project", next);
    else url.searchParams.delete("project");
    window.history.replaceState(null, "", url);
  }, []);

  function recordChange() {
    revision.current++;
    setHistory((previous) => [...previous, { view, projectId }]);
    setVisibleRows(12);
  }

  function change(update: Partial<MapView>) {
    recordChange();
    setView({ ...view, ...update });
  }

  const openContext = useCallback((next: ContextTab) => {
    setTab(next);
    if (window.matchMedia("(max-width: 62rem)").matches) {
      requestAnimationFrame(() => document.getElementById("explore-context")?.scrollIntoView({ block: "start" }));
    }
  }, []);

  function selectProject(id: string) {
    if (id !== projectId) {
      recordChange();
      updateProject(id);
    }
    setLocationId("");
    setPackageId("");
    setTab(id ? "details" : "");
  }

  function restore(next: MapView, id: string) {
    setView(next);
    setSearch(next.query);
    if (id !== projectId) {
      updateProject(id);
      setTab(id ? "details" : "");
    }
    setVisibleRows(12);
    setLocationId("");
    setPackageId("");
  }

  function undo() {
    const previous = history.at(-1);
    if (!previous) return;
    revision.current++;
    setHistory(history.slice(0, -1));
    restore(previous.view, previous.projectId);
  }

  function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = search.trim();
    recordChange();
    const scopedProject = data?.projects.find((item) => item.projectId === projectId);
    if (projectId && (!scopedProject || !projectMatches(scopedProject, value))) {
      updateProject("");
      setView({ ...view, query: value, rules: [] });
      setTab("");
      setLocationId("");
      setPackageId("");
    } else {
      setView({ ...view, query: value });
    }
    setResults(true);
  }

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (asking || question.trim().length < 2) return;
    const asked = question.trim();
    const askedAt = revision.current;
    const conditions = (["country", "sector"] as const).flatMap((field) =>
      view[field] ? [{ field, op: "is", value: view[field] }] : []);
    const scopeRule = { name: "Map controls", conditions };
    setQuestion("");
    setAsking(true);
    try {
      const { data: reply } = await send("POST", "geospatial/ask", answerSchema, {
        question: asked, map: { subject: view.subject, projectId: projectId || null,
          rules: conditions.length ? [...view.rules, scopeRule] : view.rules },
        sourceIds: attached.map(({ sourceId }) => sourceId),
      });
      const updates = reply.mapChanges;
      let note: string | undefined;
      if (updates && askedAt !== revision.current) {
        note = "The map changed while the agent was working. Its answer uses the earlier selection.";
      } else if (updates) {
        const subject = updates.subject;
        const supported = subject === "projects" || subject === "locations" || subject === "packages";
        const nextColor = updates.colourBy;
        const color = nextColor === "implementationStatus" || nextColor === "stage" ? nextColor : view.color;
        if ((updates.subject && !supported) || (nextColor && nextColor !== color)) {
          note = "This explorer supports project, location, and package views. You can color markers by implementation or package status.";
        }
        const rules = updates.rules?.filter(({ name }) => name !== scopeRule.name);
        const clearControls = conditions.length && updates.rules?.length === 0;
        recordChange();
        if (clearControls) setSearch("");
        setView({
          ...view, subject: supported ? subject : view.subject, color,
          size: updates.sizeBy === "valueUsd" ? "valueUsd" : view.size, rules: rules ?? view.rules,
          ...(clearControls ? { country: "", sector: "", query: "" } : {}),
        });
        if (updates.projectId && updates.projectId !== projectId) updateProject(updates.projectId);
        setLocationId(updates.selectedLocationIds?.[0] ?? "");
        setPackageId("");
      }
      setMessages((previous) => [...previous, { question: asked, reply, note }]);
    } catch (error) {
      setMessages((previous) => [...previous, { question: asked, error: messageOf(error) }]);
      setQuestion(asked);
    } finally {
      setAsking(false);
    }
  }

  const shown = useMemo(() => {
    const projects = data?.projects.filter((project) =>
      (!view.country || view.country === project.country.code)
      && (!view.sector || view.sector === project.sector)
      && projectMatches(project, view.query)) ?? [];
    const ids = new Set(projects.map((project) => project.projectId));
    const locations = data?.locations.filter((item) => ids.has(item.project_id)) ?? [];
    const packages = data?.packages.filter((item) => ids.has(item.project_id)) ?? [];
    return { projects, locations, packages };
  }, [data, view.country, view.sector, view.query]);

  const project = shown.projects.find((item) => item.projectId === projectId);
  const location = shown.locations.find((item) => item.location_id === locationId);
  const item = shown.packages.find((item) => item.package_id === packageId);
  const projectLocations = shown.locations.filter(({ project_id }) => project_id === projectId);
  const byLocation = useMemo(() => packagesByLocation(shown.packages, shown.locations), [shown.packages, shown.locations]);
  const projectPackages = location ? byLocation.get(location.location_id) ?? [] : shown.packages.filter(({ project_id }) => project_id === projectId);
  const packageResults = location ? projectPackages : shown.packages;

  const places = useMemo(() => {
    const names = new Map(shown.projects.map(({ projectId, name }) => [projectId, name]));
    return shown.locations.filter(hasCoordinates).flatMap((item): Place[] => {
      const linked = byLocation.get(item.location_id);
      const approximate = !!item.is_approximate;
      if (view.subject === "packages" && !linked?.length || !(approximate ? view.approximate : view.reported)) return [];
      const statuses = new Set(linked?.map(({ status }) => status ?? "unknown"));
      const code = view.color === "implementationStatus" ? item.implementation_status
        : view.color === "stage" && statuses.size === 1 ? statuses.values().next().value : null;
      const total = view.size === "valueUsd" ? linked?.reduce((sum, entry) => sum + (entry.contract_value_usd ?? entry.estimated_usd ?? 0), 0) ?? 0 : 0;
      const title = item.name || names.get(item.project_id) || item.project_id;
      return [{ id: item.location_id, projectId: item.project_id, title: view.subject === "packages" ? `${title} · ${linked?.length} packages` : title,
        at: [item.latitude, item.longitude], approximate, color: view.color !== "default" ? markerColors[code ?? "unknown"] ?? markerColors.unknown : undefined,
        radius: total > 0 ? Math.min(17, 7 + Math.sqrt(total / 500_000)) : 7 }];
    });
  }, [shown, byLocation, view.subject, view.approximate, view.reported, view.color, view.size]);

  const onPlace = useCallback((place: Place) => {
    revision.current++;
    if (projectId !== place.projectId) {
      setHistory((previous) => [...previous, { view, projectId }]);
      updateProject(place.projectId);
    }
    setLocationId(place.id);
    setPackageId("");
    openContext("details");
  }, [openContext, projectId, updateProject, view]);

  const countries = [...new Map(data?.projects.map(({ country }) => [country.code, country.name])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const sectors = [...new Set(data?.projects.flatMap(({ sector }) => sector ? [sector] : []))].sort();
  const count = view.subject === "projects" ? shown.projects.length : view.subject === "locations" ? shown.locations.length : packageResults.length;

  function inspectLocation(id: string, owner: string) {
    selectProject(owner);
    setLocationId(id);
    openContext("details");
  }

  function inspectPackage(id: string, owner: string) {
    const priorLocation = owner === projectId ? locationId : "";
    selectProject(owner);
    setPackageId(id);
    setLocationId(priorLocation);
    openContext("details");
  }

  function browse(subject: MapSubject) {
    change({ subject });
    setResults(true);
  }

  return <div className="explorePage">
    <PageHead title="Explore" intro="Select a map pin to see the contracts linked to that place." />
    <div className="exploreToolbar">
      <form className="exploreSearch" onSubmit={find}>
        <Search aria-hidden size={18} />
        <Input type="search" aria-label="Search projects" placeholder="Project, ID, or country" value={search} onChange={(event) => setSearch(event.target.value)} />
        <Button type="submit" variant="outline" size="sm">Search</Button>
      </form>
      <div className="exploreActions">
        <Button asChild variant="outline" size="sm" className="exploreMobileFilters"><a href="#explore-map-controls" onClick={() => setControls(true)}>Filters</a></Button>
        <Button type="button" variant="outline" size="sm" disabled={!history.length} onClick={undo}><Undo2 aria-hidden /> Undo</Button>
        <Button type="button" variant="outline" size="sm" onClick={() => { recordChange(); restore(initialView, ""); }}><RotateCcw aria-hidden /> Reset</Button>
        <Button type="button" size="sm" onClick={() => openContext("agent")}><Sparkles aria-hidden /> Map agent</Button>
      </div>
    </div>
    <div className="exploreWorkspace" data-controls={controls} data-context={!!tab} data-location={!!location}>
      <aside id="explore-map-controls" className={`${styles.panel} exploreControls`} aria-label="Map controls">
        <header className="exploreSideHead">
          {controls && <h2>Map controls</h2>}
          <Button type="button" variant="ghost" size="icon-sm" aria-label={controls ? "Hide map controls" : "Show map controls"}
            aria-controls="explore-controls" aria-expanded={controls} onClick={() => setControls(!controls)}>
            {controls ? <PanelLeftClose aria-hidden /> : <PanelLeftOpen aria-hidden />}
          </Button>
        </header>
        <div id="explore-controls" className="exploreControlBody" hidden={!controls}>
          <div className="exploreControlGroup">
            <label className={styles.field}><span>What to map</span><select value={view.subject}
              onChange={(event) => change({ subject: event.target.value as MapSubject })}>
              {Object.entries(subjects).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
          </div>
          <div className="exploreControlGroup">
            <div className="exploreGroupHead"><h3>Filters</h3><Button type="button" variant="ghost" size="sm"
              disabled={!view.country && !view.sector && !view.query && !view.rules.length}
              onClick={() => { change({ country: "", sector: "", query: "", rules: [] }); setSearch(""); }}>Clear</Button></div>
            <label className={styles.field}><span>Country</span><select value={view.country} onChange={(event) => change({ country: event.target.value })}>
              <option value="">Any country</option>
              {countries.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </select></label>
            <label className={styles.field}><span>Sector</span><select value={view.sector} onChange={(event) => change({ sector: event.target.value })}>
              <option value="">Any sector</option>
              {sectors.map((sector) => <option key={sector} value={sector}>{codeLabel(sector)}</option>)}
            </select></label>
            {view.rules.map((rule, index) => <div className="exploreRule" key={index}>
              <span>{rule.conditions.map(({ field, op, value }) => `${codeLabel(field)} ${codeLabel(op).toLowerCase()} ${Array.isArray(value) ? value.join(", ") : String(value)}`).join(" · ")}</span>
              <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove agent filter"
                onClick={() => change({ rules: view.rules.filter((_, i) => i !== index) })}><X aria-hidden /></Button>
            </div>)}
          </div>
          <div className="exploreControlGroup">
            <h3>Layers</h3>
            <label className={styles.check}><input type="checkbox" checked={view.reported}
              onChange={(event) => change({ reported: event.target.checked })} /><i className="exploreDot" aria-hidden /> Reported locations</label>
            <label className={styles.check}><input type="checkbox" checked={view.approximate}
              onChange={(event) => change({ approximate: event.target.checked })} /><i className="exploreDot" data-approximate aria-hidden /> Approximate locations</label>
            <Button type="button" variant="outline" size="sm" onClick={() => openContext("data")}><Layers aria-hidden /> Find data sources</Button>
          </div>
          <div className="exploreControlGroup">
            <h3>Appearance</h3>
            <label className={styles.field}><span>Color by</span><select value={view.color}
              onChange={(event) => change({ color: event.target.value as MapView["color"] })}>
              {Object.entries(colorOptions).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select></label>
            <label className={styles.field}><span>Marker size</span><select value={view.size}
              onChange={(event) => change({ size: event.target.value as MapView["size"] })}>
              <option value="uniform">Uniform</option><option value="valueUsd">Linked package value</option>
            </select></label>
          </div>
        </div>
      </aside>

      <section className={`${styles.panel} exploreMapPanel`} aria-label="Project map">
        <header className="exploreMapHead">
          <div className="exploreMapHeading">
            <MapIcon size={22} aria-hidden />
            <div>
              <h2>{project?.country.name ?? (projectId ? "Project map" : "Global portfolio")}</h2>
              <div className="exploreScope">
                {projectId && <Tag>{projectId}</Tag>}{view.query && <Tag>{view.query}</Tag>}
                {location?.name && <span className="explorePlaceTag"><MapPin size={14} aria-hidden />{location.name}</span>}
              </div>
            </div>
          </div>
          <div className="exploreMapActions">
            {projectId && <Button type="button" variant="ghost" size="sm" onClick={() => selectProject("")}>Show all projects</Button>}
            {!tab && <Button type="button" variant="outline" size="sm" onClick={() => openContext(projectId ? "details" : "data")}>
              {projectId ? "Details" : "Data"}
            </Button>}
          </div>
        </header>
        <div className="exploreStage">
          {projectParam && !query.has("projectId") ? <div className="exploreMapLoading" role="status">The project ID is invalid.</div>
            : !data ? <div className="exploreMapLoading"><Pending what="the map" error={error} retry={retry} /></div>
            : <>
              <ProjectMap places={places} selected={locationId} onSelect={onPlace} />
              {places.length ? <aside className="exploreLegend" aria-label="Map legend">
                <strong>{colorOptions[view.color]}</strong>
                {view.color === "default" ? <>
                  {places.some((point) => !point.approximate) && <span><i className="exploreDot" aria-hidden /> Reported</span>}
                  {places.some((point) => point.approximate) && <span><i className="exploreDot" data-approximate aria-hidden /> Approximate</span>}
                </> : <>
                  <span><i className="exploreDot" data-color="green" aria-hidden /> {view.color === "stage" ? "Awarded" : "Work completed"}</span>
                  <span><i className="exploreDot" aria-hidden /> {view.color === "stage" ? "Open" : "In progress"}</span>
                  <span><i className="exploreDot" data-color="amber" aria-hidden /> Planned</span>
                  {view.color === "stage" && <span><i className="exploreDot" data-color="red" aria-hidden /> Cancelled</span>}
                  <span><i className="exploreDot" data-color="grey" aria-hidden /> {view.color === "stage" ? "Mixed or unknown" : "Unknown"}</span>
                  {places.some((point) => point.approximate) && <span><i className="exploreDot" data-approximate aria-hidden /> Approximate</span>}
                </>}
              </aside> : <p className="exploreMapNotice" role="status">{projectId && !data.projects.length && !view.rules.length
                ? `No project records found for ${projectId}.` : "No locations match the current map settings."}</p>}
            </>}
        </div>
        <div className="exploreSummary">
          <div role="status">
            <strong>{count.toLocaleString()}</strong> {count === 1 ? subjects[view.subject].slice(0, -1).toLowerCase() : view.subject}
            <span><MapPin aria-hidden size={15} /> {places.length.toLocaleString()} {places.length === 1 ? "map location" : "map locations"}</span>
          </div>
          <Button type="button" variant="outline" size="sm" aria-expanded={results} aria-controls="explore-results"
            onClick={() => setResults(!results)}>{results ? "Hide results" : "View results"} <ChevronsUpDown aria-hidden /></Button>
        </div>
        <section id="explore-results" className="exploreResults" hidden={!results} aria-label="Map results">
          <div className="exploreGroupHead">
            <h3>{subjects[view.subject]}</h3>
            {location && view.subject === "packages" && <Button type="button" variant="ghost" size="sm" onClick={() => setLocationId("")}>Clear location</Button>}
          </div>
          {!count ? <p className={styles.muted}>No {view.subject} match the current selection.</p> : view.subject === "projects" ? (
            <DataTable caption="Project results" rows={shown.projects.slice(0, visibleRows)} rowKey={(row) => row.projectId} columns={[
              { label: "Project", cell: (row) => <button className="exploreResultLink" onClick={() => selectProject(row.projectId)}>{row.name}<small>{row.projectId}</small></button> },
              { label: "Country", cell: (row) => row.country.name },
              { label: "Status", cell: (row) => row.status },
            ]} />
          ) : view.subject === "locations" ? (
            <DataTable caption="Location results" rows={shown.locations.slice(0, visibleRows)} rowKey={(row) => row.location_id} columns={[
              { label: "Location", cell: (row) => <button className="exploreResultLink" onClick={() => inspectLocation(row.location_id, row.project_id)}>{row.name || "Unnamed location"}</button> },
              { label: "Map precision", cell: (row) => hasCoordinates(row) ? row.is_approximate ? "Approximate" : "Reported" : "Not mapped" },
              { label: "Packages", number: true, cell: (row) => byLocation.get(row.location_id)?.length ?? 0 },
            ]} />
          ) : (
            <DataTable caption="Package results" rows={packageResults.slice(0, visibleRows)} rowKey={(row) => row.package_id} columns={[
              { label: "Package", cell: (row) => <button className="exploreResultLink" onClick={() => inspectPackage(row.package_id, row.project_id)}>{packageName(row)}<small>{[row.reference, row.category].filter(Boolean).join(" · ")}</small></button> },
              { label: "Status", cell: (row) => codeLabel(row.status ?? "unknown") },
              { label: "Awarded value", number: true, cell: (row) => formatUsd(row.contract_value_usd ?? null) },
            ]} />
          )}
          {count > visibleRows && <Button type="button" variant="outline" size="sm" onClick={() => setVisibleRows(visibleRows + 12)}>Show more results</Button>}
        </section>
      </section>

      {tab && <aside id="explore-context" className={`${styles.panel} exploreContext`} aria-label="Map context">
        <Tabs value={tab} onValueChange={(value) => setTab(value as ContextTab)}>
          <header className="exploreSideHead">
            <TabsList aria-label="Map context tabs">
              <TabsTrigger value="details">Details</TabsTrigger>
              <TabsTrigger value="data">Data</TabsTrigger>
              <TabsTrigger value="agent">Agent</TabsTrigger>
            </TabsList>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="Close map context" onClick={() => setTab("")}><X aria-hidden /></Button>
          </header>
          <TabsContent value="details" key={`${projectId}/${locationId}/${packageId}`}>
            <ProjectDetails project={project} location={location} item={item} locations={projectLocations} packages={projectPackages}
              documents={data?.documents ?? []} onProject={() => { setLocationId(""); setPackageId(""); }}
              onBackToLocation={() => setPackageId("")} onPackage={setPackageId}
              onLocations={() => browse("locations")} onPackages={() => browse("packages")}
              onAsk={() => { setQuestion(`What is the progress of ${projectId}?`); setTab("agent"); }} />
          </TabsContent>
          <TabsContent value="data">
            <DataPanel attached={attached} onAttach={(source) => { setAttached([...attached, source].slice(0, 10)); setTab("agent"); }} />
          </TabsContent>
          <TabsContent value="agent">
            <AgentPanel messages={messages} question={question} attached={attached} busy={asking} onQuestion={setQuestion}
              onRemove={(id) => setAttached(attached.filter(({ sourceId }) => id !== sourceId))} onSubmit={ask} />
          </TabsContent>
        </Tabs>
      </aside>}
    </div>
  </div>;
}
