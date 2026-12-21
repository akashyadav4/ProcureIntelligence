import Link from "next/link";
import { Activity, ClipboardCheck, FolderKanban, MessageSquareQuote } from "lucide-react";

// What WBG PRISM does for planners: the product this portal administers.
const PRISM = [
  { icon: FolderKanban, name: "Projects", what: "Every World Bank project, with its reports and links." },
  { icon: Activity, name: "Procurement monitoring", what: "Packages under way, their status and live forecasts." },
  { icon: ClipboardCheck, name: "Assessments", what: "How long a planned package will take, and the risks." },
  { icon: MessageSquareQuote, name: "Cited answers", what: "Every answer traced to its source passages." },
];

/** The sign-in screen: WBG PRISM on a navy panel on the left (hidden below lg), the form on the right. */
export function SignInLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-surface lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <aside className="relative hidden overflow-hidden bg-menu text-white lg:flex lg:flex-col lg:px-16 lg:py-10 xl:px-24">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_25%_15%,rgba(0,114,188,0.55),transparent_55%),radial-gradient(ellipse_at_85%_95%,rgba(0,114,188,0.3),transparent_55%)]" />
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:linear-gradient(#fff_1px,transparent_1px),linear-gradient(90deg,#fff_1px,transparent_1px)] [background-size:44px_44px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
        <div className="relative flex items-center gap-4 self-start">
          {/* eslint-disable-next-line @next/next/no-img-element -- the logo is an SVG file served as it is */}
          <img src="/world-bank-group-logo-on-dark.svg" alt="World Bank Group" width={150} height={30} className="h-[30px] w-auto" />
          <span aria-hidden="true" className="h-6 w-px bg-white/40" />
          <span className="text-base font-bold tracking-tight">WBG PRISM</span>
          <span className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-line">Admin</span>
        </div>
        <div className="relative my-auto max-w-xl py-12">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent-line">WBG PRISM</p>
          <h2 className="mt-3 text-[2rem] font-semibold leading-tight tracking-tight !text-white">Evidence-backed procurement planning from World Bank project history.</h2>
          <ul className="mt-10 space-y-5">
            {PRISM.map(({ icon: Icon, name, what }) => (
              <li key={name} className="flex items-start gap-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-white/15 bg-white/10 text-accent-line"><Icon size={18} strokeWidth={1.75} aria-hidden /></span>
                <span>
                  <span className="block text-sm font-semibold">{name}</span>
                  <span className="mt-0.5 block text-sm leading-snug text-menu-ink">{what}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-white/60">© 2026 The World Bank Group, All Rights Reserved.</p>
      </aside>
      <div className="flex min-w-0 flex-col px-6 py-8 sm:px-12 lg:px-16 xl:px-24">
        <Link href="/" className="flex items-center gap-3 lg:hidden" aria-label="WBG PRISM Admin home">
          <span className="text-base font-bold tracking-tight">WBG PRISM</span>
          <span className="rounded bg-brand-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-brand-strong">Admin</span>
        </Link>
        <main className="mx-auto my-auto w-full max-w-[26rem] py-12">{children}</main>
        <p className="text-xs text-ink-muted lg:hidden">© 2026 The World Bank Group, All Rights Reserved.</p>
      </div>
    </div>
  );
}
