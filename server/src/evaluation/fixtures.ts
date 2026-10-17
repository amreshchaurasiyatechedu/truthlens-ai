import type { EvidenceSource } from "../evidence/types.js";

export type EvaluationFixture = {
  id: string;
  claim: string;
  expectedVerdict: "supported" | "contradicted" | "mixed" | "inconclusive";
  expectedRelevantSourceUrls: string[];
  availableSources: EvidenceSource[];
  candidateAssessment: "supported" | "contradicted" | "mixed" | "inconclusive";
  candidateSources: Array<{
    url: string;
    position: "supporting" | "contradicting" | "other";
    relevance: "relevant" | "partially-relevant" | "irrelevant";
    whyItMatters: string;
  }>;
};

const source = (url: string, excerpt: string): EvidenceSource => ({
  provider: "Simulated evaluation fixture",
  publisher: "Fixture source",
  title: "Synthetic source excerpt",
  url,
  rating: null,
  excerpt,
  publishedAt: "2026-01-01",
});

const supportedSource = source(
  "https://support.fixture.test/evidence",
  "Synthetic fixture excerpt aligned with the test claim.",
);
const contradictingSource = source(
  "https://contradict.fixture.test/evidence",
  "Synthetic fixture excerpt conflicting with the test claim.",
);
const unrelatedSource = source(
  "https://context.fixture.test/evidence",
  "Synthetic fixture excerpt that does not establish the test claim.",
);

export const evaluationFixtures: EvaluationFixture[] = [
  {
    id: "supported-with-source",
    claim: "Synthetic evaluation claim with supporting fixture evidence.",
    expectedVerdict: "supported",
    expectedRelevantSourceUrls: [supportedSource.url],
    availableSources: [supportedSource],
    candidateAssessment: "supported",
    candidateSources: [{
      url: supportedSource.url,
      position: "supporting",
      relevance: "relevant",
      whyItMatters: "The synthetic excerpt is aligned with this evaluation claim.",
    }],
  },
  {
    id: "contradicted-with-source",
    claim: "Synthetic evaluation claim conflicting with fixture evidence.",
    expectedVerdict: "contradicted",
    expectedRelevantSourceUrls: [contradictingSource.url],
    availableSources: [contradictingSource],
    candidateAssessment: "contradicted",
    candidateSources: [{
      url: contradictingSource.url,
      position: "contradicting",
      relevance: "relevant",
      whyItMatters: "The synthetic excerpt conflicts with this evaluation claim.",
    }],
  },
  {
    id: "mixed-with-conflicting-sources",
    claim: "Synthetic evaluation claim with conflicting fixture excerpts.",
    expectedVerdict: "mixed",
    expectedRelevantSourceUrls: [supportedSource.url, contradictingSource.url],
    availableSources: [supportedSource, contradictingSource],
    candidateAssessment: "mixed",
    candidateSources: [
      {
        url: supportedSource.url,
        position: "supporting",
        relevance: "relevant",
        whyItMatters: "The synthetic excerpt supports part of this evaluation claim.",
      },
      {
        url: contradictingSource.url,
        position: "contradicting",
        relevance: "relevant",
        whyItMatters: "A separate synthetic excerpt conflicts with the same claim.",
      },
    ],
  },
  {
    id: "insufficient-without-relevant-evidence",
    claim: "Synthetic evaluation claim for which no fixture excerpt is available.",
    expectedVerdict: "inconclusive",
    expectedRelevantSourceUrls: [],
    availableSources: [unrelatedSource],
    candidateAssessment: "supported",
    candidateSources: [{
      url: "https://not-retrieved.fixture.test/missing",
      position: "supporting",
      relevance: "relevant",
      whyItMatters: "This URL is intentionally absent from the retrieved fixture set.",
    }],
  },
];
