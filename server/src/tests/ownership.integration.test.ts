import bcrypt from "bcrypt";
import request from "supertest";
import mongoose, { Types } from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { Evidence } from "../models/Evidence.js";
import { Analysis } from "../models/Analysis.js";
import { SavedReport } from "../models/SavedReport.js";
import { User } from "../models/User.js";

const mongoUri = process.env.MONGODB_TEST_URI;
const suite = describe.skipIf(!mongoUri)("MongoDB-backed ownership and deletion", () => {
  const app = createApp();
  const password = "integration-test-password";
  const firstUserId = new Types.ObjectId();
  const secondUserId = new Types.ObjectId();
  const registeredUserId = new Types.ObjectId();
  const firstReportId = new Types.ObjectId();
  const secondReportId = new Types.ObjectId();
  const firstEmail = `first-${firstUserId.toString()}@example.test`;
  const secondEmail = `second-${secondUserId.toString()}@example.test`;
  const registeredEmail = `registered-${registeredUserId.toString()}@example.test`;

  beforeAll(async () => {
    if (!mongoUri) throw new Error("MONGODB_TEST_URI is required for integration tests.");
    await mongoose.connect(mongoUri);
    const passwordHash = await bcrypt.hash(password, 4);
    await User.create([
      { _id: firstUserId, name: "Integration One", email: firstEmail, passwordHash },
      { _id: secondUserId, name: "Integration Two", email: secondEmail, passwordHash },
    ]);
    const evidenceStrength = {
      level: "low" as const,
      relevantSourceCount: 0,
      excerptBackedSourceCount: 0,
      distinctSourceIdentities: 0,
      conflicting: false,
      recency: "not-applicable" as const,
      explanation: "No relevant excerpts were retrieved.",
    };
    await Analysis.create({
      _id: firstReportId,
      userId: firstUserId,
      inputType: "text",
      inputText: "A private integration claim for owner one.",
      query: "A private integration claim for owner one.",
      checkedAt: new Date().toISOString(),
      evidenceStrength,
      sources: [],
    });
    await Analysis.create({
      _id: secondReportId,
      userId: secondUserId,
      inputType: "text",
      inputText: "A private integration claim for owner two.",
      query: "A private integration claim for owner two.",
      checkedAt: new Date().toISOString(),
      evidenceStrength,
      sources: [],
    });
    await Evidence.create({
      verificationId: firstReportId,
      claimIndex: null,
      url: "https://fixture.example/evidence",
      title: "Integration evidence",
      retrievedAt: new Date(),
      relationship: "unassessed",
      relevance: "unassessed",
      provider: "Integration fixture",
    });
    await SavedReport.create({ userId: firstUserId, verificationId: firstReportId });
  });

  afterAll(async () => {
    await Promise.all([
      Evidence.deleteMany({ verificationId: { $in: [firstReportId, secondReportId] } }),
      SavedReport.deleteMany({ verificationId: { $in: [firstReportId, secondReportId] } }),
      Analysis.deleteMany({ _id: { $in: [firstReportId, secondReportId] } }),
      User.deleteMany({ _id: { $in: [firstUserId, secondUserId] } }),
      User.deleteOne({ _id: registeredUserId }),
    ]);
    await mongoose.disconnect();
  });

  it("prevents cross-user report/evidence access and verifies dashboard/history and cascading account deletion", async () => {
    const firstAgent = request.agent(app);
    const secondAgent = request.agent(app);
    await firstAgent.post("/api/auth/login")
      .set("Origin", "http://localhost:5173")
      .send({ email: firstEmail, password })
      .expect(200);
    await secondAgent.post("/api/auth/login")
      .set("Origin", "http://localhost:5173")
      .send({ email: secondEmail, password })
      .expect(200);
    const registeredAgent = request.agent(app);
    const registration = await registeredAgent.post("/api/auth/register")
      .set("Origin", "http://localhost:5173")
      .send({ name: "Registered Integration User", email: registeredEmail, password })
      .expect(201);
    expect(registration.headers["set-cookie"]?.[0]).toMatch(/HttpOnly/i);
    expect(registration.headers["set-cookie"]?.[0]).toMatch(/SameSite=Lax/i);
    expect(await User.findOne({ email: registeredEmail }).select("+passwordHash").then((user) =>
      user ? user.passwordHash !== password : false,
    )).toBe(true);

    await secondAgent.get(`/api/verifications/${firstReportId}`).expect(404);
    await secondAgent.get(`/api/verifications/${firstReportId}/evidence`).expect(404);
    await secondAgent.delete(`/api/verifications/${firstReportId}`)
      .set("Origin", "http://localhost:5173")
      .expect(404);
    expect(await Analysis.exists({ _id: firstReportId, userId: firstUserId })).toBeTruthy();
    expect(await SavedReport.exists({ userId: firstUserId, verificationId: firstReportId })).toBeTruthy();

    const summary = await firstAgent.get("/api/dashboard/summary").expect(200);
    expect(summary.body.totalReports).toBe(1);
    expect(summary.body.savedReports).toBe(1);
    const history = await firstAgent.get("/api/dashboard/history").expect(200);
    expect(history.body.analyses).toHaveLength(1);
    expect(history.body.analyses[0]._id).toBe(firstReportId.toString());

    await firstAgent.delete("/api/account")
      .set("Origin", "http://localhost:5173")
      .send({ password, confirmation: "DELETE" })
      .expect(204);
    expect(await User.exists({ _id: firstUserId })).toBeNull();
    expect(await Analysis.exists({ _id: firstReportId })).toBeNull();
    expect(await Evidence.exists({ verificationId: firstReportId })).toBeNull();
    expect(await SavedReport.exists({ userId: firstUserId, verificationId: firstReportId })).toBeNull();

    await secondAgent.get(`/api/verifications/${secondReportId}`).expect(200);
    await secondAgent.delete("/api/account")
      .set("Origin", "http://localhost:5173")
      .send({ password, confirmation: "DELETE" })
      .expect(204);
    await registeredAgent.delete("/api/account")
      .set("Origin", "http://localhost:5173")
      .send({ password, confirmation: "DELETE" })
      .expect(204);
  });
});

void suite;
