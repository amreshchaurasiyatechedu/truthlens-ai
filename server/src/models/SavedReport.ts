import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const savedReportSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    verificationId: { type: Schema.Types.ObjectId, ref: "Verification", required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

savedReportSchema.index({ userId: 1, verificationId: 1 }, { unique: true });
savedReportSchema.index({ userId: 1, createdAt: -1 });

export type SavedReportRecord = InferSchemaType<typeof savedReportSchema>;
export const SavedReport: Model<SavedReportRecord> =
  mongoose.models.SavedReport ?? mongoose.model<SavedReportRecord>("SavedReport", savedReportSchema);
