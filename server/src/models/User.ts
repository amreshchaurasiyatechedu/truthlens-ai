import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const userSchema = new Schema(
  {
    name: { type: String, required: true, default: "TruthLens user", trim: true, maxlength: 100 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ["user", "admin"], required: true, default: "user" },
    sessionVersion: { type: Number, required: true, default: 0, min: 0 },
    savedReportsMigrated: { type: Boolean, required: true, default: false, select: false },
  },
  { timestamps: true },
);

export type UserRecord = InferSchemaType<typeof userSchema>;
export const User: Model<UserRecord> = mongoose.models.User ?? mongoose.model<UserRecord>("User", userSchema);
