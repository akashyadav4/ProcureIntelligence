export const concepts = {
  signal: {
    title: "One clear signal",
    description: "Three streams of points converge into a single curve.",
  },
  layers: {
    title: "Layers come into register",
    description: "Three dotted plans align to reveal a single drawing.",
  },
  weave: {
    title: "The weave",
    description: "Loose strands join into one band from left to right.",
  },
  path: {
    title: "The path ahead",
    description: "A highlight traces one route across a field of points. Two alternate routes remain visible.",
  },
  records: {
    title: "The record field",
    description: "Scattered points assemble into the outlines of documents along the upper and lower edges.",
  },
  contours: {
    title: "The evidence contours",
    description: "Dotted contour lines gather into two ridges that frame a quieter field of points.",
  },
  refraction: {
    title: "Refraction",
    description: "Several streams enter a prism and emerge as distinct bands of points.",
  },
  constellations: {
    title: "Evidence constellations",
    description: "Scattered points settle into clusters. A few links connect related clusters across the field.",
  },
  "record-order": {
    title: "Records finding order",
    description: "Scattered squares gather into staggered rows of different sizes.",
  },
  "evidence-weave": {
    title: "A weave of evidence",
    description: "Fine dotted strands settle into broad crossings across the hero.",
  },
  "evidence-route": {
    title: "A route through the evidence",
    description: "Dots align along one route through a field of ridges and faint alternatives.",
  },
  "source-layers": {
    title: "Layers revealing connections",
    description: "Several fields of marks shift into alignment in different areas.",
  },
  "project-lessons": {
    title: "Lessons becoming visible",
    description: "Groups of marks settle into related patterns with distinct gaps and details.",
  },
  "landscape-memory": {
    title: "A landscape with memory",
    description: "A minibus crosses the old bridge to reach the highway. The old access road and highway send drawings from their PRISM marks at the same time. When both new access roads are complete, one record returns to a nearby PRISM mark. The old bridge and highway then send drawings at the same time to guide construction of the new bridge. The minibus uses the new crossing, and the completed bridge sends its record to its own PRISM mark.",
  },
  "archive-place": {
    title: "An archive becoming a place",
    description: "Several versions of a drawing align into one profile as folded structures rise from the pages.",
  },
  "planning-table": {
    title: "A shared planning table",
    description: "A report and a translucent plan reveal matching details and one unresolved gap.",
  },
} as const;

export type Concept = keyof typeof concepts;
