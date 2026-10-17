import { describe, expect, it } from "vitest";
import { Evidence } from "../models/Evidence.js";
import { SavedReport } from "../models/SavedReport.js";
import { User } from "../models/User.js";
import { Verification } from "../models/Analysis.js";
import { VerificationJob } from "../models/VerificationJob.js";

const evidenceStrength = {
  level: "low",
  relevantSourceCount: 0,
  excerptBackedSourceCount: 0,
  distinctSourceIdentities: 0,
  conflicting: false,
  recency: "not-applicable",
  explanation: "No relevant excerpts were retrieved.",
};

describe("MongoDB document models", () => {
  it("validates users and declares unique email plus role defaults", async () => {
    const user = new User({ email: "Reader@Example.com", passwordHash: "hashed-password" });
    await expect(user.validate()).resolves.toBeUndefined();
    expect(user.email).toBe("reader@example.com");
    expect(user.name).toBe("TruthLens user");
    expect(user.role).toBe("user");
    expect(User.schema.indexes()).toContainEqual([{ email: 1 }, { unique: true }]);
  });

  it("stores owner-scoped verification metadata, claim references, dates, and history index", async () => {
    const verification = new Verification({
      userId: "507f1f77bcf86cd799439011",
      inputType: "text",
      inputText: "A specific submitted statement.",
      status: "completed",
      claims: ["A specific claim."],
      claimDetails: [{
        text: "A specific claim.",
        verdict: "inconclusive",
        explanation: "Evidence was insufficient.",
        supportingEvidenceIds: [],
        contradictingEvidenceIds: [],
        unresolvedQuestions: ["What primary records are available?"],
      }],
      overallVerdict: "inconclusive",
      evidenceStrength,
      limitations: ["No corroborating record."],
      providerMetadata: { providers: ["Web search"], assessmentStatus: "insufficient-evidence", sourceCount: 0 },
      query: "A specific submitted statement.",
      checkedAt: new Date().toISOString(),
      completedAt: new Date(),
    });
    await expect(verification.validate()).resolves.toBeUndefined();
    expect(verification.claimDetails[0].unresolvedQuestions).toHaveLength(1);
    expect(Verification.collection.collectionName).toBe("analyses");
    expect(Verification.schema.indexes()).toContainEqual([{ userId: 1, createdAt: -1 }, {}]);
    const invalid = new Verification({
      userId: "507f1f77bcf86cd799439011",
      inputType: "unsupported",
      query: "bad",
      checkedAt: "bad",
      evidenceStrength,
    });
    await expect(invalid.validate()).rejects.toBeInstanceOf(Error);
  });

  it("requires retained text or a safe public HTTP(S) input reference", async () => {
    const textWithoutInput = new Verification({
      userId: "507f1f77bcf86cd799439011",
      query: "Claim text",
      checkedAt: new Date().toISOString(),
      evidenceStrength,
    });
    await expect(textWithoutInput.validate()).rejects.toThrow(/submitted text/);

    const privateScheme = new Verification({
      userId: "507f1f77bcf86cd799439011",
      inputType: "article-url",
      inputUrl: "file:///private/article",
      query: "file:///private/article",
      checkedAt: new Date().toISOString(),
      evidenceStrength,
    });
    await expect(privateScheme.validate()).rejects.toBeInstanceOf(Error);
  });

  it("requires verification ownership and source relationship metadata on evidence", async () => {
    const evidence = new Evidence({
      verificationId: "507f1f77bcf86cd799439012",
      claimIndex: 0,
      url: "https://source.example/report",
      title: "Retrieved report",
      retrievedAt: new Date(),
      relationship: "supporting",
      relevance: "relevant",
      provider: "Web search",
    });
    await expect(evidence.validate()).resolves.toBeUndefined();
    expect(Evidence.schema.indexes()).toContainEqual([{ verificationId: 1 }, {}]);
    expect(Evidence.schema.indexes()).toContainEqual([{ verificationId: 1, claimIndex: 1 }, {}]);
    const invalid = new Evidence({ url: "not a URL", title: "Missing required IDs" });
    await expect(invalid.validate()).rejects.toBeInstanceOf(Error);
  });

  it("enforces one saved-report reference per owner and verification", async () => {
    expect(SavedReport.schema.indexes()).toContainEqual([
      { userId: 1, verificationId: 1 },
      { unique: true },
    ]);
    expect(SavedReport.schema.indexes()).toContainEqual([{ userId: 1, createdAt: -1 }, {}]);
    const savedReport = new SavedReport({
      userId: "507f1f77bcf86cd799439011",
      verificationId: "507f1f77bcf86cd799439012",
    });
    await expect(savedReport.validate()).resolves.toBeUndefined();
  });

  it("stores owner-scoped verification jobs with bounded retention", async () => {
    const job = new VerificationJob({
      jobId: "0a3a9aa2-f7bd-46dd-a6de-2c7e8744fa43",
      userId: "507f1f77bcf86cd799439011",
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });
    await expect(job.validate()).resolves.toBeUndefined();
    expect(job.status).toBe("queued");
    expect(VerificationJob.schema.indexes()).toContainEqual([{ jobId: 1 }, { unique: true }]);
    expect(VerificationJob.schema.indexes()).toContainEqual([{ expiresAt: 1 }, { expireAfterSeconds: 0 }]);
    expect(VerificationJob.schema.indexes()).toContainEqual([{ userId: 1, createdAt: -1 }, {}]);
  });
});
