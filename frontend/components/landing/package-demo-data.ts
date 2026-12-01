export const maxDuration = 15;

export const samples = {
  all: {
    count: 24,
    start: 7,
    end: 11,
    median: "9 months",
  },
  country: {
    count: 8,
    start: 8,
    end: 13,
    median: "Not shown",
  },
};

export const records = [
  { id: "D1a", name: "Existing river bridge", sameCountry: true, budget: "US$7.4 million", duration: 8, scope: "Build a two-lane bridge and connect it to the town streets.", context: "The existing crossing used a similar span and bidding method. The design team checked both banks before tender." },
  { id: "D1b", name: "Regional highway", sameCountry: true, budget: "US$8.7 million", duration: 13, scope: "Upgrade the highway and build junctions for local roads.", context: "The project shows what it takes to connect a new approach road to a highway in service." },
  { id: "D1c", name: "Hillcrest bridge replacement", sameCountry: false, budget: "US$6.9 million", duration: 7, scope: "Replace a short crossing and retain the existing approaches.", context: "The designs were complete when procurement began." },
  { id: "D1d", name: "Eastfield river crossing", sameCountry: false, budget: "US$9.2 million", duration: 11, scope: "Build a bridge and connect villages to the regional road.", context: "A longer bid period gave contractors time to inspect both banks." },
];

export const lessons = [
  {
    id: "L1", title: "Check design readiness", phase: "Preparation", page: 18,
    excerpt: "The project team identified a step that could reduce changes during bidding. Complete design reviews before issuing bidding documents.",
    action: "Complete design reviews before issuing bidding documents.",
  },
  {
    id: "L2", title: "Check the approach road", phase: "Preparation", page: 22,
    excerpt: "The junction layout changed after the road authority reviewed it. Earlier agreement on the layout would have reduced the need to revise the tender drawings.",
    action: "Agree on the southern junction layout with the road authority before tender.",
  },
  {
    id: "L3", title: "Allow time for site visits", phase: "Bidding", page: 26,
    excerpt: "Several bidders requested more time to inspect the northern approach. The team added a site visit before the deadline for clarification requests.",
    action: "Schedule a visit to the northern approach before the deadline for clarification requests.",
  },
] satisfies { id: string; title: string; phase: string; page: number; excerpt: string; action: string }[];
