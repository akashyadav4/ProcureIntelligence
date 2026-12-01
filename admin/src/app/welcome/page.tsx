import Link from "next/link";
import { Bug, Cpu, Database, ShieldCheck, Users } from "lucide-react";
import { LoginView } from "../login/login-view";

export const metadata = { title: "Administrator sign-in · Procurement Intelligence" };

// What the administrator side holds, one line each: the reason to sign in here.
const AREAS = [
  { icon: Database, name: "Data pipeline", what: "Connectors, the event log, rules and uploads." },
  { icon: Bug, name: "Debugging", what: "One document through every stage, from parsing to the checked answer." },
  { icon: Cpu, name: "Models and settings", what: "Which models answer, embed, decide and describe, and how search is tuned." },
  { icon: Users, name: "Quality and accounts", what: "Evaluation runs and labels, feedback, and who may sign in." },
];

/** The landing page for visitors without a session: this app is the administrators' (the planner product is the
 * repository's frontend/), so it opens on the administrator sign-in. Planners can still sign in here, from the link at
 * the bottom, for the occasional planner page. */
export default function Welcome() {
  return (
    <div className="mx-auto grid grid-cols-1 max-w-5xl gap-10 py-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start">
      <section className="min-w-0 space-y-6">
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-brand-2">Procurement Intelligence · administration</p>
          <h1 className="text-3xl font-semibold tracking-tight text-balance text-brand-strong">
            Run the platform behind the planners&apos; answers
          </h1>
          <p className="max-w-xl text-ink-muted">
            Where the data comes in, how each document is read and searched, which models do the work, and whether the
            answers hold up.
          </p>
        </div>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {AREAS.map(({ icon: Icon, name, what }) => (
            <li key={name} className="flex gap-3 rounded-lg border border-line bg-surface p-4">
              <Icon size={18} className="mt-0.5 shrink-0 text-brand-2" aria-hidden />
              <div className="min-w-0">
                <h2 className="text-sm font-semibold">{name}</h2>
                <p className="text-sm text-ink-muted">{what}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      {/* the sign-in form brings its own frame (LoginView), so this column has none */}
      <section className="space-y-4" aria-labelledby="admin-sign-in">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-full bg-brand-strong text-on-brand"><ShieldCheck size={18} aria-hidden /></span>
          <div>
            <h2 id="admin-sign-in" className="font-semibold">Administrator sign-in</h2>
            <p className="text-xs text-ink-muted">Administrator accounts are created by an administrator.</p>
          </div>
        </div>
        <LoginView portal="admin" />
        <p className="text-center text-xs text-ink-muted">
          Planning procurement?{" "}
          <Link href="/login/planner" className="underline underline-offset-2 hover:text-foreground">Planner sign-in</Link>
        </p>
      </section>
    </div>
  );
}
