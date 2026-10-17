import { evaluationFixtures } from "./fixtures.js";
import { measureEvaluation } from "./metrics.js";
import { validateClaimAssessments } from "../verification/report.js";
import type { ClaimPlan, EvidenceReasoning } from "../ai/assessment.js";

const actual = new Map(evaluationFixtures.map((fixture) => {
  const plan: ClaimPlan = { claims: [{ text: fixture.claim, searchQueries: [fixture.claim] }] };
  const reasoning: EvidenceReasoning = {
    claimAssessments: [{
      claimIndex: 0,
      verdict: fixture.candidateAssessment,
      explanation: "Candidate output for deterministic validation-layer evaluation.",
      sourceAssessments: fixture.candidateSources,
    }],
    overallExplanation: "Deterministic synthetic fixture.",
  };
  const result = validateClaimAssessments(plan, reasoning, fixture.availableSources, new Date().toISOString())[0];
  return [fixture.id, result] as const;
}));

console.log(JSON.stringify(measureEvaluation(evaluationFixtures, actual), null, 2));
