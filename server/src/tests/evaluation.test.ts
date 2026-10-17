import { describe, expect, it } from "vitest";
import { evaluationFixtures } from "../evaluation/fixtures.js";
import { measureEvaluation } from "../evaluation/metrics.js";
import { validateClaimAssessments } from "../verification/report.js";
import type { ClaimPlan, EvidenceReasoning } from "../ai/assessment.js";

function evaluateFixtures() {
  const results = new Map(evaluationFixtures.map((fixture) => {
    const plan: ClaimPlan = { claims: [{ text: fixture.claim, searchQueries: [fixture.claim] }] };
    const reasoning: EvidenceReasoning = {
      claimAssessments: [{
        claimIndex: 0,
        verdict: fixture.candidateAssessment,
        explanation: "Deterministic synthetic evaluation case.",
        sourceAssessments: fixture.candidateSources,
      }],
      overallExplanation: "Synthetic evaluation only.",
    };
    return [
      fixture.id,
      validateClaimAssessments(plan, reasoning, fixture.availableSources, "2026-10-15T00:00:00.000Z")[0],
    ] as const;
  }));
  return { results, metrics: measureEvaluation(evaluationFixtures, results) };
}

describe("labeled synthetic evaluation dataset", () => {
  it("covers all four verdict categories and includes only clearly labeled fixture sources", () => {
    expect(new Set(evaluationFixtures.map((fixture) => fixture.expectedVerdict))).toEqual(
      new Set(["supported", "contradicted", "mixed", "inconclusive"]),
    );
    expect(evaluationFixtures.every((fixture) =>
      fixture.availableSources.every((source) =>
        source.provider === "Simulated evaluation fixture" && new URL(source.url).hostname.endsWith(".test"),
      ),
    )).toBe(true);
  });

  it("measures validator agreement, retrieved-reference correctness, and appropriate abstention", () => {
    const { results, metrics } = evaluateFixtures();
    expect(results.get("insufficient-without-relevant-evidence")?.assessment).toBe("inconclusive");
    expect(metrics).toMatchObject({
      datasetLabel: "SIMULATED FIXTURE EVALUATION — NOT LIVE PROVIDER OR FACTUAL ACCURACY",
      cases: 4,
      verdictAgreement: { correct: 4, total: 4, rate: 1 },
      citationCorrectness: { correct: 4, total: 4, rate: 1 },
      insufficientEvidence: {
        expectedCases: 1,
        correctlyAbstained: 1,
        appropriateAbstentionRate: 1,
        falseAbstentions: 0,
      },
    });
  });
});
