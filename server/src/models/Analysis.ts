import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const sourceSchema = new Schema(
  {
    provider: { type: String, required: true, maxlength: 100 },
    publisher: { type: String, default: null, maxlength: 200 },
    title: { type: String, required: true, maxlength: 500 },
    url: { type: String, required: true, maxlength: 2048 },
    rating: { type: String, default: null, maxlength: 200 },
    excerpt: { type: String, default: null, maxlength: 2000 },
    publishedAt: { type: String, default: null, maxlength: 50 },
  },
  { _id: false },
);

function isHttpUrl(value: string | null): boolean {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

const sourceAssessmentSchema = new Schema(
  {
    url: { type: String, required: true, maxlength: 2048 },
    position: { type: String, enum: ["supporting", "contradicting", "other"], required: true },
    relevance: { type: String, enum: ["relevant", "partially-relevant", "irrelevant"], required: true },
    whyItMatters: { type: String, required: true, maxlength: 500 },
  },
  { _id: false },
);

const evidenceStrengthSchema = new Schema(
  {
    level: { type: String, enum: ["low", "moderate", "strong"], required: true },
    relevantSourceCount: { type: Number, required: true },
    excerptBackedSourceCount: { type: Number, required: true },
    distinctSourceIdentities: { type: Number, required: true },
    conflicting: { type: Boolean, required: true },
    recency: { type: String, enum: ["current-evidence-available", "stale-or-unknown", "not-applicable"], required: true },
    explanation: { type: String, required: true, maxlength: 2000 },
  },
  { _id: false },
);

const articleMetadataSchema = new Schema(
  {
    url: { type: String, required: true, maxlength: 2048 },
    title: { type: String, required: true, maxlength: 500 },
    publisher: { type: String, default: null, maxlength: 200 },
    description: { type: String, default: null, maxlength: 1000 },
    publishedAt: { type: String, default: null, maxlength: 50 },
    retrievedAt: { type: String, required: true },
  },
  { _id: false },
);

const claimAssessmentSchema = new Schema(
  {
    claim: { type: String, required: true, maxlength: 500 },
    searchQueries: { type: [String], default: [] },
    assessment: { type: String, enum: ["supported", "contradicted", "mixed", "inconclusive"], required: true },
    explanation: { type: String, required: true, maxlength: 5000 },
    sourceAssessments: { type: [sourceAssessmentSchema], default: [] },
    evidenceBalance: {
      supporting: { type: Number, default: 0 },
      contradicting: { type: Number, default: 0 },
      other: { type: Number, default: 0 },
    },
    consistency: { type: String, enum: ["conflicting", "consistent", "insufficient"], default: "insufficient" },
    evidenceStrength: { type: evidenceStrengthSchema, required: true },
    supportingEvidenceIds: [{ type: Schema.Types.ObjectId, ref: "Evidence" }],
    contradictingEvidenceIds: [{ type: Schema.Types.ObjectId, ref: "Evidence" }],
    unresolvedQuestions: { type: [String], default: [] },
  },
  { _id: false },
);

const claimDetailSchema = new Schema(
  {
    text: { type: String, required: true, maxlength: 500 },
    verdict: { type: String, enum: ["supported", "contradicted", "mixed", "inconclusive"], required: true },
    explanation: { type: String, required: true, maxlength: 5000 },
    supportingEvidenceIds: [{ type: Schema.Types.ObjectId, ref: "Evidence" }],
    contradictingEvidenceIds: [{ type: Schema.Types.ObjectId, ref: "Evidence" }],
    unresolvedQuestions: { type: [String], default: [] },
  },
  { _id: false },
);

const providerMetadataSchema = new Schema(
  {
    providers: { type: [String], default: [] },
    assessmentStatus: { type: String, enum: ["ai-assisted", "not-configured", "unavailable", "insufficient-evidence"] },
    sourceCount: { type: Number, min: 0 },
    distinctPublisherCount: { type: Number, min: 0 },
    datedSourceCount: { type: Number, min: 0 },
  },
  { _id: false },
);

const analysisSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    isSaved: { type: Boolean, default: true },
    inputType: { type: String, enum: ["text", "article-url"], required: true, default: "text" },
    inputText: { type: String, default: null, maxlength: 12000 },
    inputUrl: {
      type: String,
      default: null,
      maxlength: 2048,
      validate: { validator: isHttpUrl, message: "Input URL must use HTTP or HTTPS without credentials." },
    },
    status: { type: String, enum: ["completed"], required: true, default: "completed" },
    completedAt: { type: Date, required: true, default: Date.now },
    overallVerdict: { type: String, enum: ["supported", "contradicted", "mixed", "inconclusive"], required: true, default: "inconclusive" },
    limitations: { type: [String], default: [] },
    providerMetadata: { type: providerMetadataSchema, default: () => ({}) },
    query: { type: String, required: true, maxlength: 12000 },
    article: { type: articleMetadataSchema, default: null },
    checkedAt: { type: String, required: true },
    claims: { type: [String], default: [] },
    claimDetails: { type: [claimDetailSchema], default: [] },
    claimAssessments: { type: [claimAssessmentSchema], default: [] },
    searchQueries: { type: [String], default: [] },
    sources: { type: [sourceSchema], default: [] },
    explanation: { type: String, default: null, maxlength: 5000 },
    assessment: { type: String, enum: ["supported", "contradicted", "mixed", "inconclusive"], default: "inconclusive" },
    evidenceStrength: { type: evidenceStrengthSchema, required: true },
    evidenceCounts: {
      supporting: { type: Number, default: 0 },
      contradicting: { type: Number, default: 0 },
      other: { type: Number, default: 0 },
    },
    sourceCoverage: {
      sourceCount: { type: Number, default: 0 },
      distinctPublisherCount: { type: Number, default: 0 },
      excerptCount: { type: Number, default: 0 },
      datedSourceCount: { type: Number, default: 0 },
      newestPublishedAt: { type: String, default: null },
    },
    assessmentStatus: { type: String, enum: ["ai-assisted", "not-configured", "unavailable", "insufficient-evidence"], default: "not-configured" },
    warnings: { type: [String], default: [] },
  },
  { timestamps: true },
);

analysisSchema.index({ userId: 1, createdAt: -1 });
analysisSchema.pre("validate", function validateInputReference() {
  if (this.inputType === "text" && !this.inputText) this.invalidate("inputText", "Text verifications must retain the submitted text.");
  if (this.inputType === "article-url" && !this.inputUrl) this.invalidate("inputUrl", "Article URL verifications must retain the source URL.");
});

export type AnalysisRecord = InferSchemaType<typeof analysisSchema>;
export type VerificationRecord = AnalysisRecord;
export const Verification: Model<VerificationRecord> =
  mongoose.models.Verification ?? mongoose.model<VerificationRecord>("Verification", analysisSchema, "analyses");
export const Analysis = Verification;
