import { Info } from "lucide-react";
import { riskLabels } from "@/app/workspace/planning/plan-data";
import { formatDate } from "@/app/workspace/monitoring/monitoring-data";
import type { Level, ProjectRisk } from "./contract";
import { causeGrid, highestRated, levels, ratings, ratingStep, type RiskItem } from "./risk-causes";
import own from "./risk-visuals.module.css";
import styles from "./spaces.module.css";

const CENTRE = { x: 150, y: 128 };
/** A point on the half circle: 0 is the left end and 180 the right end. */
const point = (angle: number, radius: number) => {
  const turn = ((180 - angle) * Math.PI) / 180;
  return { x: +(CENTRE.x + radius * Math.cos(turn)).toFixed(2), y: +(CENTRE.y - radius * Math.sin(turn)).toFixed(2) };
};
function arc(from: number, to: number, radius: number) {
  const start = point(from, radius), end = point(to, radius);
  return `M${start.x} ${start.y}A${radius} ${radius} 0 0 1 ${end.x} ${end.y}`;
}

const onScale = (step: number) => (step < 0 ? "No rating on the scale" : `${ratings[step]}, step ${step + 1} of ${ratings.length} on a scale from ${ratings[0]} to ${ratings.at(-1)}`);

/** The dial runs past the half circle: 30 degrees below the left end to 30 below the right end. */
const DIAL = { from: -30, step: 240 / ratings.length, ticks: 10 };

/** The World Bank's rating of a project on its own four-step scale, as a digital speedometer: the ring and the ticks
    light up to the end of its step, and the middle names it. There is no number, because the World Bank gives a step
    and not a score. */
export function RatingDial({ rating }: { rating: ProjectRisk["rating"] }) {
  const step = rating ? ratingStep(rating.value) : -1;
  return (
    <figure className={own.dial}>
      <svg viewBox="0 30 300 160" role="img" aria-label={onScale(step)}>
        {ratings.map((name, index) => {
          const from = DIAL.from + index * DIAL.step, label = point(from + DIAL.step / 2, 100);
          return <g key={name} data-lit={index <= step} data-on={index === step} style={{ animationDelay: `${index * 150}ms` }}>
            <path d={arc(from + (index ? 1 : 0), from + DIAL.step - (index < ratings.length - 1 ? 1 : 0), 86)} />
            <text x={label.x} y={label.y} textAnchor={label.x < CENTRE.x ? "end" : "start"}>{name}</text>
          </g>;
        })}
        {Array.from({ length: ratings.length * DIAL.ticks + 1 }, (_, tick) => {
          const angle = DIAL.from + (tick * DIAL.step) / DIAL.ticks, outer = point(angle, 76), inner = point(angle, tick % DIAL.ticks ? 70 : 65);
          return <line key={tick} data-lit={step >= 0 && tick <= (step + 1) * DIAL.ticks} style={{ animationDelay: `${tick * 15}ms` }} x1={outer.x} y1={outer.y} x2={inner.x} y2={inner.y} />;
        })}
        <circle cx={CENTRE.x} cy={CENTRE.y} r="57" />
        <text className={own.reading} x={CENTRE.x} y={CENTRE.y - (step < 0 ? 0 : 7)}>{rating?.value ?? "No rating"}</text>
        {step < 0 ? null : <g className={own.pill}><rect x={CENTRE.x - 36} y={CENTRE.y + 9} width="72" height="19" rx="9.5" /><text x={CENTRE.x} y={CENTRE.y + 19}>Step {step + 1} of {ratings.length}</text></g>}
      </svg>
      <figcaption>{rating ? `World Bank rating, ${formatDate(rating.reported_on)}` : "No progress report gives a rating."}</figcaption>
    </figure>
  );
}

/** How many risks each cause has at each level. A cell opens the causes of its level. */
function CauseMap({ items, onLevel }: { items: RiskItem[]; onLevel: (level: Level) => void }) {
  const rows = causeGrid(items);
  const most = Object.fromEntries(levels.map((level) => [level, Math.max(...rows.map(({ counts }) => counts[level]))]));
  return (
    <table className={own.map}>
      <caption className="sr-only">Risks by cause and level</caption>
      <thead><tr><th scope="col">Cause</th>{levels.map((level) => <th key={level} scope="col">{riskLabels[level]}</th>)}</tr></thead>
      <tbody>{rows.map(({ rule, label, counts }) => <tr key={rule}>
        <th scope="row">{label}</th>
        {levels.map((level) => <td key={level}>{counts[level]
          ? <button type="button" data-level={level} data-main={counts[level] === most[level]} aria-label={`${counts[level]} ${level}: ${label}. Show the ${level} risks`} onClick={() => onLevel(level)}>{counts[level]}</button>
          : <span>0</span>}</td>)}
      </tr>)}</tbody>
    </table>
  );
}

/** The two pictures at the top of a risk page: how the project is rated, and where its risks come from. */
export function RiskSummary({ projects, items, onLevel }: { projects: ProjectRisk[]; items: RiskItem[]; onLevel: (level: Level) => void }) {
  const project = highestRated(projects);
  return (
    <div className={own.frame}><div className={own.summary}>
      <section className={`${styles.card} ${own.rating}`} aria-labelledby="risk-rating">
        <h2 id="risk-rating">Project rating</h2>
        <p>{projects.length > 1 && project ? `The highest among your ${projects.length} projects: ${project.name}.` : "The World Bank's own view of the whole project."}</p>
        <RatingDial rating={project?.rating ?? null} />
        {items.length ? <p className={own.note}><Info size={16} aria-hidden="true" /><span>PRISM&apos;s own checks are separate from this rating.</span></p> : null}
      </section>
      {items.length ? <section className={styles.card} aria-labelledby="risk-map">
        <h2 id="risk-map">Where the risks come from</h2>
        <p>A filled cell is the main cause at that level. Choose a number to see its risks.</p>
        <CauseMap items={items} onLevel={onLevel} />
      </section> : null}
    </div></div>
  );
}
