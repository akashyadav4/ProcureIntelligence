import { PageHeading } from "@/components/page-heading";

/** The admin pipeline area (each page checks the role, so the page segment always renders): where data comes from, what changed, and what the rules do with it. */
export default function PipelineLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="w-full">
      <PageHeading />
      {children}
    </div>
  );
}
