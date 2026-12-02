import Link from "next/link";

/** A page that does not exist (the planner pages are not in this app). */
export default function NotFound() {
  return (
    <div className="mx-auto mt-16 max-w-md space-y-3 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="text-sm text-ink-muted">There is no page at this address in the admin app.</p>
      <Link href="/pipeline" className="inline-block text-sm font-medium text-brand underline underline-offset-2">Go to the Pipeline page</Link>
    </div>
  );
}
