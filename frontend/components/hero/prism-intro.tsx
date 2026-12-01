export const prismDescription =
  "PRISM explores how procurement records, project reports, and lessons from past projects can improve the efficiency of procurement planning and inform decisions across World Bank projects.";

export function PrismIntro({ titleId }: { titleId: string }) {
  return (
    <>
      <h1 id={titleId}>PRISM</h1>
      <p className="prism-full-name">Procurement Risk, Intelligence &amp; Strategic Management</p>
      <p>{prismDescription}</p>
    </>
  );
}
