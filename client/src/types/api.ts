export type Assessment = "supported" | "contradicted" | "mixed" | "inconclusive";
export type ClaimAssessment = {
  claim: string;
  searchQueries: string[];
  assessment: Assessment;
  explanation: string;
  evidenceBalance: { supporting: number; contradicting: number; other: number };
  consistency: "conflicting" | "consistent" | "insufficient";
  evidenceStrength: EvidenceStrength;
  sourceAssessments: Array<{
    url: string;
    position: "supporting" | "contradicting" | "other";
    relevance: "relevant" | "partially-relevant" | "irrelevant";
    whyItMatters: string;
  }>;
  supportingEvidenceIds?: string[];
  contradictingEvidenceIds?: string[];
  unresolvedQuestions?: string[];
};

export type ClaimDetail = {
  text: string;
  verdict: Assessment;
  explanation: string;
  supportingEvidenceIds: string[];
  contradictingEvidenceIds: string[];
  unresolvedQuestions: string[];
};

export type StoredEvidence = {
  _id: string;
  verificationId: string;
  claimIndex: number | null;
  url: string;
  title: string;
  publisher: string | null;
  publishedAt: string | null;
  retrievedAt: string;
  excerpt: string | null;
  relationship: "supporting" | "contradicting" | "context" | "unassessed";
  relevance: "relevant" | "partially-relevant" | "irrelevant" | "unassessed";
  provider: string;
  rating: string | null;
  whyItMatters: string | null;
};

export type Source = {
  provider: string;
  publisher: string | null;
  title: string;
  url: string;
  rating: string | null;
  excerpt: string | null;
  publishedAt: string | null;
};

export type EvidenceStrength = {
  level: "low" | "moderate" | "strong";
  relevantSourceCount: number;
  excerptBackedSourceCount: number;
  distinctSourceIdentities: number;
  conflicting: boolean;
  recency: "current-evidence-available" | "stale-or-unknown" | "not-applicable";
  explanation: string;
};

export type Report = {
  id?: string;
  query: string;
  article?: {
    url: string;
    title: string;
    publisher: string | null;
    description: string | null;
    publishedAt: string | null;
    retrievedAt: string;
  } | null;
  provider: string[];
  checkedAt: string;
  sources: Source[];
  claims: string[];
  claimDetails?: ClaimDetail[];
  claimAssessments: ClaimAssessment[];
  searchQueries: string[];
  sourceCoverage: {
    sourceCount: number;
    distinctPublisherCount: number;
    excerptCount: number;
    datedSourceCount: number;
    newestPublishedAt: string | null;
  };
  assessment: Assessment;
  evidenceStrength: EvidenceStrength;
  explanation: string | null;
  evidenceCounts: { supporting: number; contradicting: number; other: number };
  assessmentStatus: "ai-assisted" | "not-configured" | "unavailable" | "insufficient-evidence";
  warnings?: string[];
};

export type ReportAssistantCitation = {
  id: string;
  title: string;
  publisher: string | null;
  provider: string;
  url: string;
  rating: string | null;
  excerpt: string | null;
  publishedAt: string | null;
};

export type ReportAssistantResponse = {
  facts: Array<{ statement: string; citationIds: string[] }>;
  interpretation: string;
  uncertainty: string[];
  citationIds: string[];
  citations: ReportAssistantCitation[];
};

export type Health = {
  status: string;
  maxImageBytes: number;
  providers: {
    factCheck: boolean;
    webSearch: boolean;
    ai: boolean;
    imageReverseSearch: boolean;
    imageForensics: boolean;
    database: boolean;
  };
};

export type ImageAnalysisResponse = {
  error?: string;
  text: string;
  inspection: {
    format: "JPEG" | "PNG" | "WebP" | "Unknown";
    width: number | null;
    height: number | null;
    fileSizeBytes: number;
    metadata: {
      capturedAt: string | null;
      cameraMake: string | null;
      cameraModel: string | null;
      software: string | null;
    };
    checks: Array<{
      name: string;
      status: "passed" | "failed" | "info" | "completed" | "not-requested" | "not-configured" | "unavailable";
      details: string;
    }>;
  };
  transcription: { status: "completed" | "not-requested" | "not-configured" | "unavailable"; message: string };
  reverseSearch: {
    status: "not-requested" | "not-configured" | "completed" | "unavailable";
    results: Array<{ title: string; url: string; matchType: string | null }>;
    message: string;
  };
  forensics: {
    status: "not-requested" | "not-configured" | "completed" | "unavailable";
    finding: "flagged" | "not-flagged" | "inconclusive" | null;
    details: string | null;
    message: string;
  };
  retention: string;
  authenticityNotice: string;
};
