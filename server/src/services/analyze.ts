import { fallbackClaimPlan, planClaimSearches, reasonAboutEvidence } from "../ai/assessment.js";
import { config } from "../config/index.js";
import { logError } from "../utils/logger.js";
import { retrieveEvidence } from "../search/providers.js";
import { evidenceCounts } from "../verification/counts.js";
import { deduplicateSources, evaluateSourceCoverage, evaluateEvidenceStrength, overallAssessment, overallEvidenceStrength, validateClaimAssessments, type ClaimResult } from "../verification/report.js";
import type { ArticleMetadata } from "../articles/fetch.js";

export async function analyzeClaim(input: string, llmConfigured: boolean, article?: ArticleMetadata) {
  let plan = fallbackClaimPlan(input);
  let planningAvailable = false;
  const warnings: string[] = [];
  if (llmConfigured) {
    try {
      plan = await planClaimSearches(input);
      planningAvailable = true;
    } catch (error) {
      logError("claim-planning", error);
      warnings.push("AI claim extraction was unavailable; the submitted text was searched as provided.");
    }
  } else {
    warnings.push("AI is not configured; the submitted text was searched as provided and no claims were extracted or assessed.");
  }

  const queries = [...new Set([input, ...plan.claims.flatMap((claim) => claim.searchQueries)].map((query) => query.trim()).filter(Boolean))]
    .slice(0, config.MAX_ANALYSIS_QUERIES);
  const batches = await Promise.all(queries.map((query) => retrieveEvidence(query)));
  const sources = deduplicateSources(batches.flat()).slice(0, config.MAX_EVIDENCE_SOURCES);
  const checkedAt = new Date().toISOString();
  let assessmentStatus: "ai-assisted" | "not-configured" | "unavailable" | "insufficient-evidence" =
    !llmConfigured ? "not-configured" : planningAvailable ? "insufficient-evidence" : "unavailable";
  let claimAssessments: ClaimResult[] = planningAvailable ? plan.claims.map(({ text, searchQueries }) => ({
    claim: text,
    searchQueries,
    assessment: "inconclusive" as const,
    explanation: "No independent assessment is available. Review the retrieved sources and their original context.",
    sourceAssessments: [],
    evidenceBalance: { supporting: 0, contradicting: 0, other: 0 },
    consistency: "insufficient" as const,
    evidenceStrength: evaluateEvidenceStrength(text, [], sources, checkedAt),
  })) : [];
  let explanation: string | null = null;

  if (llmConfigured && planningAvailable && sources.length > 0) {
    try {
      const reasoning = await reasonAboutEvidence(input, plan.claims, sources);
      claimAssessments = validateClaimAssessments(plan, reasoning, sources, checkedAt);
      explanation = reasoning.overallExplanation;
      assessmentStatus = claimAssessments.some((result) => result.assessment !== "inconclusive") ? "ai-assisted" : "insufficient-evidence";
    } catch (error) {
      logError("evidence-reasoning", error);
      warnings.push("AI evidence comparison was unavailable; no AI verdict is presented.");
      assessmentStatus = "unavailable";
    }
  }

  const assessment = overallAssessment(claimAssessments);
  return {
    query: article?.url ?? input,
    ...(article ? { article } : {}),
    provider: sources.map((source) => source.provider).filter((value, index, values) => values.indexOf(value) === index),
    checkedAt,
    sources,
    claims: planningAvailable ? plan.claims.map(({ text }) => text) : [],
    claimAssessments,
    searchQueries: queries,
    sourceCoverage: evaluateSourceCoverage(sources),
    assessment,
    evidenceStrength: overallEvidenceStrength(claimAssessments),
    explanation,
    evidenceCounts: evidenceCounts(claimAssessments),
    assessmentStatus,
    ...(planningAvailable ? {} : llmConfigured ? { planningStatus: "fallback" as const } : {}),
    ...(warnings.length ? { warnings } : {}),
  };
}
