import type { ClaimAssessment, ClaimPlan, EvidenceReasoning } from "../ai/assessment.js";
import type { EvidenceSource } from "../evidence/types.js";

export type SourceAssessment = ClaimAssessment["sourceAssessments"][number];
export type EvidenceStrength = {
  level: "low" | "moderate" | "strong";
  relevantSourceCount: number;
  excerptBackedSourceCount: number;
  distinctSourceIdentities: number;
  conflicting: boolean;
  recency: "current-evidence-available" | "stale-or-unknown" | "not-applicable";
  explanation: string;
};
export type ClaimResult = {
  claim: string;
  searchQueries: string[];
  assessment: ClaimAssessment["verdict"];
  explanation: string;
  sourceAssessments: SourceAssessment[];
  evidenceBalance: { supporting: number; contradicting: number; other: number };
  consistency: "conflicting" | "consistent" | "insufficient";
  evidenceStrength: EvidenceStrength;
};

export function deduplicateSources(sources: EvidenceSource[]): EvidenceSource[] {
  const unique = new Map<string, EvidenceSource>();
  for (const source of sources) {
    let url: URL;
    try {
      url = new URL(source.url);
    } catch {
      continue;
    }
    if (url.protocol !== "https:" || url.username || url.password) continue;
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^utm_/i.test(key) || ["fbclid", "gclid"].includes(key.toLowerCase())) url.searchParams.delete(key);
    }
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "");
    const key = url.toString();
    const existing = unique.get(key);
    if (!existing || completeness(source) > completeness(existing)) {
      unique.set(key, { ...source, url: url.toString() });
    }
  }
  return [...unique.values()];
}

function completeness(source: EvidenceSource): number {
  return Number(Boolean(source.publisher)) + Number(Boolean(source.rating)) +
    Number(Boolean(source.excerpt)) + Number(Boolean(source.publishedAt)) +
    Number(source.title !== "Web search result" && source.title !== "Fact-check review");
}

export function validateClaimAssessments(
  plan: ClaimPlan,
  reasoning: EvidenceReasoning,
  sources: EvidenceSource[],
  checkedAt: string,
): ClaimResult[] {
  const validUrls = new Set(sources.map((source) => source.url));
  const byIndex = new Map<number, ClaimAssessment>();
  for (const assessment of reasoning.claimAssessments) {
    if (assessment.claimIndex < plan.claims.length && !byIndex.has(assessment.claimIndex)) {
      byIndex.set(assessment.claimIndex, assessment);
    }
  }
  return plan.claims.map(({ text }, index) => {
    const assessment = byIndex.get(index);
    if (!assessment) {
      return {
        claim: text,
        searchQueries: plan.claims[index].searchQueries,
        assessment: "inconclusive",
        explanation: "No valid AI assessment was returned for this claim.",
        sourceAssessments: [],
        evidenceBalance: { supporting: 0, contradicting: 0, other: 0 },
        consistency: "insufficient",
        evidenceStrength: evaluateEvidenceStrength(text, [], sources, checkedAt),
      };
    }
    const deduplicated = new Map<string, SourceAssessment>();
    for (const item of assessment.sourceAssessments) {
      if (!validUrls.has(item.url)) continue;
      const prior = deduplicated.get(item.url);
      if (!prior || (prior.relevance === "irrelevant" && item.relevance !== "irrelevant")) deduplicated.set(item.url, item);
    }
    const sourceAssessments = [...deduplicated.values()];
    const relevant = sourceAssessments.filter((item) => item.relevance === "relevant" && item.position !== "other");
    const supporting = relevant.some((item) => item.position === "supporting");
    const contradicting = relevant.some((item) => item.position === "contradicting");
    const evidenceBalance = {
      supporting: relevant.filter((item) => item.position === "supporting").length,
      contradicting: relevant.filter((item) => item.position === "contradicting").length,
      other: sourceAssessments.filter((item) => item.position === "other").length,
    };
    const consistency = supporting && contradicting ? "conflicting" as const : relevant.length ? "consistent" as const : "insufficient" as const;
    const substantiated = (assessment.verdict === "supported" && supporting) ||
      (assessment.verdict === "contradicted" && contradicting) ||
      (assessment.verdict === "mixed" && supporting && contradicting);
    if (!substantiated) {
      return {
        claim: text,
        searchQueries: plan.claims[index].searchQueries,
        assessment: "inconclusive",
        explanation: "The retrieved records do not contain enough validated, relevant cited evidence to substantiate this assessment. " + assessment.explanation,
        sourceAssessments,
        evidenceBalance,
        consistency,
        evidenceStrength: evaluateEvidenceStrength(text, sourceAssessments, sources, checkedAt),
      };
    }
    return {
      claim: text,
      searchQueries: plan.claims[index].searchQueries,
      assessment: assessment.verdict,
      explanation: assessment.explanation,
      sourceAssessments,
      evidenceBalance,
      consistency,
      evidenceStrength: evaluateEvidenceStrength(text, sourceAssessments, sources, checkedAt),
    };
  });
}

export function overallAssessment(results: Array<Pick<ClaimResult, "assessment">>): ClaimResult["assessment"] {
  if (results.length === 0 || results.some((result) => result.assessment === "inconclusive")) return "inconclusive";
  const verdicts = new Set(results.map((result) => result.assessment));
  if (verdicts.has("mixed") || (verdicts.has("supported") && verdicts.has("contradicted"))) return "mixed";
  if (verdicts.size === 1) return results[0].assessment;
  return "inconclusive";
}

export function evaluateSourceCoverage(sources: EvidenceSource[]) {
  const publishers = new Set(sources.map((source) => source.publisher?.trim().toLowerCase() || safeHostname(source.url)).filter(Boolean));
  const dates = sources.map((source) => Date.parse(source.publishedAt ?? "")).filter(Number.isFinite);
  const newest = dates.length ? new Date(Math.max(...dates)).toISOString() : null;
  return {
    sourceCount: sources.length,
    distinctPublisherCount: publishers.size,
    excerptCount: sources.filter((source) => Boolean(source.excerpt?.trim())).length,
    datedSourceCount: dates.length,
    newestPublishedAt: newest,
  };
}

export function evaluateEvidenceStrength(
  claim: string,
  sourceAssessments: SourceAssessment[],
  sources: EvidenceSource[],
  checkedAt: string,
): EvidenceStrength {
  const byUrl = new Map(sources.map((source) => [source.url, source]));
  const relevant = sourceAssessments
    .filter((item) => item.relevance === "relevant" && item.position !== "other")
    .map((item) => byUrl.get(item.url))
    .filter((source): source is EvidenceSource => Boolean(source));
  const excerptBacked = relevant.filter((source) => Boolean(source.excerpt?.trim()));
  const sourceIdentities = new Set(relevant.map(sourceIdentity).filter(Boolean));
  const conflicting = new Set(sourceAssessments
    .filter((item) => item.relevance === "relevant" && item.position !== "other")
    .map((item) => item.position)).size > 1;
  const timeSensitive = /\b(currently|current|today|now|latest|ongoing|still|this week|this month|this year|as of now)\b/i.test(claim);
  const checkedTime = Date.parse(checkedAt);
  const recentDatedExcerpts = excerptBacked.filter((source) => {
    const publishedTime = Date.parse(source.publishedAt ?? "");
    return Number.isFinite(checkedTime) && Number.isFinite(publishedTime) &&
      publishedTime <= checkedTime && checkedTime - publishedTime <= 2 * 365.25 * 24 * 60 * 60 * 1000;
  }).length;
  const recency: EvidenceStrength["recency"] = !timeSensitive
    ? "not-applicable"
    : recentDatedExcerpts >= 2 ? "current-evidence-available" : "stale-or-unknown";
  const strong = excerptBacked.length >= 3 && sourceIdentities.size >= 2 &&
    !conflicting && (!timeSensitive || recentDatedExcerpts >= 2);
  const moderate = excerptBacked.length >= 1;
  const level = strong ? "strong" : moderate ? "moderate" : "low";
  const conditions = [
    `${relevant.length} relevant source record${relevant.length === 1 ? "" : "s"} with a supporting or contradicting relationship`,
    `${excerptBacked.length} with provider-returned excerpts`,
    `${sourceIdentities.size} distinct publisher/domain identit${sourceIdentities.size === 1 ? "y" : "ies"} as a limited corroboration proxy`,
    conflicting ? "conflicting relevant source positions" : "no conflict identified among relevant source positions",
    timeSensitive
      ? recentDatedExcerpts >= 2
        ? "at least two dated excerpts fall within the two-year freshness window"
        : "fewer than two dated excerpts fall within the two-year freshness window"
      : "no explicit current-status wording makes a recency cutoff applicable",
  ];
  return {
    level,
    relevantSourceCount: relevant.length,
    excerptBackedSourceCount: excerptBacked.length,
    distinctSourceIdentities: sourceIdentities.size,
    conflicting,
    recency,
    explanation: `${level === "strong" ? "Strong" : level === "moderate" ? "Moderate" : "Low"} under the published qualitative rubric: ${conditions.join("; ")}.`,
  };
}

export function overallEvidenceStrength(results: Array<Pick<ClaimResult, "evidenceStrength">>): EvidenceStrength {
  const rank = { low: 0, moderate: 1, strong: 2 } as const;
  if (results.length === 0) {
    return {
      level: "low",
      relevantSourceCount: 0,
      excerptBackedSourceCount: 0,
      distinctSourceIdentities: 0,
      conflicting: false,
      recency: "not-applicable",
      explanation: "Low: there are no claim-specific evidence assessments to evaluate.",
    };
  }
  const weakest = results.reduce((current, result) =>
    rank[result.evidenceStrength.level] < rank[current.evidenceStrength.level] ? result : current,
  );
  return {
    ...weakest.evidenceStrength,
    explanation: `${weakest.evidenceStrength.level === "strong" ? "Strong" : weakest.evidenceStrength.level === "moderate" ? "Moderate" : "Low"} overall: the report uses the weakest claim-level strength so unresolved or weakly supported claims are not masked by stronger ones. ${results.length} claim${results.length === 1 ? "" : "s"} assessed.`,
  };
}

function sourceIdentity(source: EvidenceSource): string {
  const publisher = source.publisher?.trim().toLocaleLowerCase().replace(/\s+/g, " ");
  if (publisher) return `publisher:${publisher}`;
  try {
    return `host:${new URL(source.url).hostname.toLowerCase()}`;
  } catch {
    return "";
  }
}

function safeHostname(value: string): string {
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return "";
  }
}
