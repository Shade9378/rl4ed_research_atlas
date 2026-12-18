import type { Row } from "../store";

export const paperTypes = {
  research: "Original research",
  methods: "Methods & theory",
  review: "Review & overview",
  proposal: "Proposal",
  correction: "Correction",
};

type PaperType = keyof typeof paperTypes;

const aliases: Record<PaperType, string[]> = {
  research: [
    "research article",
    "primary",
    "historical_primary",
    "educational_primary",
    "empirical study",
    "experimental study",
    "randomized controlled trial",
    "quasi-experimental study",
    "observational study",
    "longitudinal study",
    "case study",
    "qualitative study",
    "mixed-methods study",
    "simulation study",
    "replication study",
    "evaluation study",
    "benchmark study",
    "dataset paper",
    "systems paper",
    "historical adaptive tutoring and learning from student solutions",
    "historical primary program report on optimization limits and deployment readiness",
    "historical optimal-instruction antecedent",
    "early classroom POMDP deployment under shared-computer constraints",
    "classroom evaluation of data-derived hint policies",
    "expanded classroom hint evaluation; shared2009cohort",
    "expanded cognitive planning journal report",
    "adjacent educational adaptive experimentation",
    "adjacent optimal instruction",
    "educational preference optimization",
    "educational assessment audit",
    "adjacent preference optimization",
  ],
  methods: [
    "historical_method",
    "primary methodological study",
    "theoretical study",
    "adaptive-control antecedent",
    "adjacent general POMDP foundation with explicit instructional lineage",
    "historical instructional POMDP theory and approximate dynamic programming",
    "adjacent model-based instruction",
    "adjacent instructional policy optimization",
    "belief-state representation and planning scalability",
    "learner-strategy modeling",
    "pedagogical safety framework and controlled simulation preprint",
    "mathematical sequencing analysis preprint",
  ],
  review: [
    "secondary",
    "secondary_seed",
    "literature review",
    "systematic review",
    "scoping review",
    "meta-analysis",
    "survey",
    "perspective",
    "commentary",
    "historical author program overview: model optimization, learner agency and resource objectives",
    "adjacent adaptive-control implementation history",
  ],
  proposal: [
    "architecture and proposal",
    "study protocol",
    "position paper",
    "historical dynamic-programming proposal and adaptive teaching designs",
  ],
  correction: ["erratum", "corrigendum"],
};

const lookup = new Map<string, PaperType>();
for (const type of Object.keys(paperTypes) as PaperType[]) {
  for (const value of [type, paperTypes[type], ...aliases[type]])
    lookup.set(value.toLowerCase(), type);
}

export function paperType(paper: Row) {
  const values =
    paper.paperType != null
      ? [paper.paperType]
      : [paper.classification, paper.publicationType];
  for (const value of values) {
    const type =
      typeof value === "string" && lookup.get(value.trim().toLowerCase());
    if (type) return type;
  }
  return "";
}
