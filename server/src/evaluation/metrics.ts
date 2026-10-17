import type { EvaluationFixture } from "./fixtures.js";
import type { ClaimResult } from "../verification/report.js";

export type EvaluationMetrics = {
  datasetLabel: string;
  cases: number;
  verdictAgreement: { correct: number; total: number; rate: number };
  citationCorrectness: { correct: number; total: number; rate: number | null };
  insufficientEvidence: {
    expectedCases: number;
    correctlyAbstained: number;
    appropriateAbstentionRate: number | null;
    falseAbstentions: number;
  };
};

export function measureEvaluation(
  fixtures: EvaluationFixture[],
  actual: Map<string, ClaimResult>,
): EvaluationMetrics {
  let verdictCorrect = 0;
  let citationsCorrect = 0;
  let citationsTotal = 0;
  let expectedInsufficient = 0;
  let correctlyAbstained = 0;
  let falseAbstentions = 0;

  for (const fixture of fixtures) {
    const result = actual.get(fixture.id);
    if (!result) throw new Error(`Missing evaluation result: ${fixture.id}`);
    if (result.assessment === fixture.expectedVerdict) verdictCorrect += 1;
    if (fixture.expectedVerdict === "inconclusive") {
      expectedInsufficient += 1;
      if (result.assessment === "inconclusive") correctlyAbstained += 1;
    } else if (result.assessment === "inconclusive") {
      falseAbstentions += 1;
    }
    const expectedSources = new Set(fixture.expectedRelevantSourceUrls);
    for (const citation of result.sourceAssessments.filter((item) => item.relevance === "relevant" && item.position !== "other")) {
      citationsTotal += 1;
      if (expectedSources.has(citation.url)) citationsCorrect += 1;
    }
  }

  return {
    datasetLabel: "SIMULATED FIXTURE EVALUATION — NOT LIVE PROVIDER OR FACTUAL ACCURACY",
    cases: fixtures.length,
    verdictAgreement: {
      correct: verdictCorrect,
      total: fixtures.length,
      rate: fixtures.length ? verdictCorrect / fixtures.length : 0,
    },
    citationCorrectness: {
      correct: citationsCorrect,
      total: citationsTotal,
      rate: citationsTotal ? citationsCorrect / citationsTotal : null,
    },
    insufficientEvidence: {
      expectedCases: expectedInsufficient,
      correctlyAbstained,
      appropriateAbstentionRate: expectedInsufficient ? correctlyAbstained / expectedInsufficient : null,
      falseAbstentions,
    },
  };
}
