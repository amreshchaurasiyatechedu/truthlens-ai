import mongoose, { Schema, Types, type Model } from "mongoose";

export interface VerificationJobRecord {
  jobId: string;
  userId: Types.ObjectId;
  status: "queued" | "running" | "completed" | "failed";
  result?: unknown;
  error?: string;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const verificationJobSchema = new Schema<VerificationJobRecord>(
  {
    jobId: { type: String, required: true, unique: true, immutable: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    status: { type: String, enum: ["queued", "running", "completed", "failed"], required: true, default: "queued" },
    result: { type: Schema.Types.Mixed, default: undefined },
    error: { type: String, default: undefined, maxlength: 500 },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true },
);

verificationJobSchema.index({ userId: 1, createdAt: -1 });

export const VerificationJob: Model<VerificationJobRecord> =
  mongoose.models.VerificationJob ?? mongoose.model<VerificationJobRecord>("VerificationJob", verificationJobSchema);
