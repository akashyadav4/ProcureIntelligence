import { Check } from "lucide-react";
import Link from "next/link";
import type { Plan } from "@/app/workspace/planning/plan-data";
import { phases, phaseState, phaseWords, planUrl } from "./phases";
import styles from "./plans.module.css";

/* The four phases as circles on one ribbon that runs over, under, over and under them. The drawing is 1160 by 330. */
const WIDTH = 1160, MIDDLE = 165, RIBBON = 140, ARROW = 127;
const point = (cx: number, radius: number, degrees: number) => {
  const angle = (degrees * Math.PI) / 180;
  return [cx + radius * Math.cos(angle), MIDDLE + radius * Math.sin(angle)].map((value) => Math.round(value * 10) / 10);
};

function drawing(index: number) {
  const cx = 160 + index * 280;
  const over = index % 2 === 0;
  // The first arc starts below its circle and the last one ends above it, so the ribbon has two open ends.
  const start = index === 0 ? point(cx, RIBBON, 135) : [cx - RIBBON, MIDDLE];
  const end = index === phases.length - 1 ? point(cx, RIBBON, -45) : [cx + RIBBON, MIDDLE];
  const long = index === 0 || index === phases.length - 1 ? 1 : 0;
  const [from, to] = over ? [130, 50] : [230, 310];
  const tip = point(cx, ARROW, to);
  // The arrow head: two strokes back from the tip, 35 degrees off the direction the arrow moves in.
  const heading = over ? to - 90 : to + 90;
  const back = (turn: number) => {
    const angle = ((heading + 180 + turn) * Math.PI) / 180;
    return `${Math.round(tip[0] + 17 * Math.cos(angle))} ${Math.round(tip[1] + 17 * Math.sin(angle))}`;
  };
  return {
    left: `${((cx - 104) / WIDTH) * 100}%`,
    ribbon: `M${start.join(" ")}A${RIBBON} ${RIBBON} 0 ${long} ${over ? 1 : 0} ${end.join(" ")}`,
    arrow: `M${point(cx, ARROW, from).join(" ")}A${ARROW} ${ARROW} 0 0 ${over ? 0 : 1} ${tip.join(" ")}M${back(35)}L${tip.join(" ")}L${back(-35)}`,
    joint: cx + RIBBON,
  };
}
const drawings = phases.map((_, index) => drawing(index));

export function PhaseRibbon({ plan }: { plan: Plan }) {
  return (
    <nav aria-label="Plan phases" className={styles.ribbonBox}>
      <div className={styles.ribbon}>
        <svg viewBox={`0 0 ${WIDTH} ${MIDDLE * 2}`} aria-hidden="true">
          {phases.map(({ id }, index) => (
            <g key={id} data-phase={id} data-state={phaseState(plan, id)}>
              <path className={styles.arc} d={drawings[index].ribbon} pathLength={1} />
              <path className={styles.arrow} d={drawings[index].arrow} />
            </g>
          ))}
          {phases.slice(0, -1).map(({ id }, index) => <circle key={id} data-phase={id} data-state={phaseState(plan, id)} className={styles.joint} cx={drawings[index].joint} cy={MIDDLE} r="14" />)}
        </svg>
        <ol>
          {phases.map(({ id, label, about, Icon }, index) => {
            const state = phaseState(plan, id);
            return (
              <li key={id} data-phase={id} data-state={state} style={{ left: drawings[index].left }}>
                <Link href={planUrl(plan.id, id)} aria-current={state === "current" ? "step" : undefined}>
                  <span className={styles.badge} aria-hidden="true">{state === "done" ? <Check size={16} /> : index + 1}</span>
                  <Icon className={styles.phaseIcon} aria-hidden="true" />
                  <strong><span className="sr-only">Phase {index + 1}: </span>{label}</strong>
                  <span className={styles.about}>{about}</span>
                  <span className={styles.state}>{phaseWords[state]}</span>
                </Link>
              </li>
            );
          })}
        </ol>
      </div>
    </nav>
  );
}

/** The same four phases on one line, above the guided form. */
export function PhaseLine({ plan, current }: { plan: Plan; current: string }) {
  return (
    <nav aria-label="Plan phases" className={styles.line}>
      <ol>
        {phases.map(({ id, label, Icon }) => {
          const state = phaseState(plan, id);
          return (
            <li key={id} data-phase={id} data-state={state}>
              <Link href={planUrl(plan.id, id)} aria-current={id === current ? "page" : undefined}>
                <span aria-hidden="true">{state === "done" ? <Check size={18} /> : <Icon size={18} />}</span>
                <span>{label}<span className="sr-only">, {phaseWords[state].toLowerCase()}</span></span>
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
