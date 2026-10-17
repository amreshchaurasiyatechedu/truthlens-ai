import mongoose, { Schema, Types, type Model } from "mongoose";

function isSafeSourceUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export interface EvidenceRecord {
  verificationId: Types.ObjectId;
  claimIndex: number | null;
  url: string;
  title: string;
  publisher: string | null;
  publishedAt: string | null;
  retrievedAt: Date;
  excerpt: string | null;
  relationship: "supporting" | "contradicting" | "context" | "unassessed";
  relevance: "relevant" | "partially-relevant" | "irrelevant" | "unassessed";
  provider: string;
  rating: string | null;
  whyItMatters: string | null;
}

const evidenceSchema = new Schema<EvidenceRecord>(
  {
    verificationId: { type: Schema.Types.ObjectId, ref: "Verification", required: true, index: true },
    claimIndex: { type: Number, default: null, min: 0 },
    url: {
      type: String,
      required: true,
      maxlength: 2048,
      validate: { validator: isSafeSourceUrl, message: "Evidence URL must use HTTP or HTTPS without credentials." },
    },
    title: { type: String, required: true, maxlength: 500 },
    publisher: { type: String, default: null, maxlength: 200 },
    publishedAt: { type: String, default: null, maxlength: 50 },
    retrievedAt: { type: Date, required: true },
    excerpt: { type: String, default: null, maxlength: 2000 },
    relationship: { type: String, enum: ["supporting", "contradicting", "context", "unassessed"], required: true },
    relevance: { type: String, enum: ["relevant", "partially-relevant", "irrelevant", "unassessed"], required: true },
    provider: { type: String, required: true, maxlength: 100 },
    rating: { type: String, default: null, maxlength: 200 },
    whyItMatters: { type: String, default: null, maxlength: 500 },
  },
  { timestamps: true },
);

evidenceSchema.index({ verificationId: 1, claimIndex: 1 });

export const Evidence: Model<EvidenceRecord> =
  mongoose.models.Evidence ?? mongoose.model<EvidenceRecord>("Evidence", evidenceSchema);
