import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { hasImageSignature } from "../claims/image.js";

const app = createApp();

describe("TruthLens API", () => {
  it("reports health and provider availability without exposing secrets", async () => {
    const response = await request(app).get("/api/health").expect(200);
    expect(response.body.status).toBe("ok");
    expect(response.body.maxImageBytes).toBeGreaterThan(0);
    expect(response.body.providers).toHaveProperty("factCheck");
    expect(response.body.providers).toHaveProperty("imageReverseSearch");
    expect(response.body.providers).toHaveProperty("imageForensics");
    expect(JSON.stringify(response.body)).not.toContain("API_KEY");
  });

  it("sets baseline security headers and restricts cross-origin browser access", async () => {
    const response = await request(app)
      .get("/api/health")
      .set("Origin", "https://untrusted.example")
      .expect(200);
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-frame-options"]).toBeDefined();
    expect(response.headers["access-control-allow-origin"]).not.toBe("https://untrusted.example");

    const denied = await request(createApp())
      .post("/api/auth/logout")
      .set("Origin", "https://untrusted.example")
      .expect(403);
    expect(denied.body.error).toContain("origin");
  });

  it("rejects mutations without an allowed browser origin", async () => {
    await request(app)
      .post("/api/analyze")
      .send({ claim: "A detailed sample claim for testing" })
      .expect(403);
  });

  it("validates email and password on registration and login", async () => {
    const invalidEmail = await request(app)
      .post("/api/auth/register")
      .set("Origin", "http://localhost:5173")
      .send({ email: "not-an-email", password: "long-enough-password" })
      .expect(400);
    expect(invalidEmail.body.error).toContain("email");

    const shortPassword = await request(app)
      .post("/api/auth/login")
      .set("Origin", "http://localhost:5173")
      .send({ email: "user@example.com", password: "short" })
      .expect(400);
    expect(shortPassword.body.error).toContain("10");

    const missingName = await request(createApp())
      .post("/api/auth/register")
      .set("Origin", "http://localhost:5173")
      .send({ email: "reader@example.com", password: "long-enough-password" })
      .expect(400);
    expect(missingName.body.error).toContain("name");
  });

  it("requires an active signed-in session for private profile and history routes", async () => {
    const currentUser = await request(app).get("/api/auth/me").expect(200);
    expect(currentUser.body).toEqual({ authenticated: false });
    await request(app).patch("/api/auth/profile")
      .set("Origin", "http://localhost:5173")
      .send({ email: "user@example.com", currentPassword: "long-enough-password" })
      .expect(401);
    await request(app).delete("/api/auth/account")
      .set("Origin", "http://localhost:5173")
      .send({ password: "long-enough-password", confirmation: "DELETE" })
      .expect(401);
    await request(app).get("/api/history").expect(401);
    await request(app).get("/api/history/507f1f77bcf86cd799439011").expect(401);
    await request(app).patch("/api/history/507f1f77bcf86cd799439011/saved")
      .set("Origin", "http://localhost:5173")
      .send({ isSaved: false })
      .expect(401);
    await request(app).delete("/api/history/507f1f77bcf86cd799439011")
      .set("Origin", "http://localhost:5173")
      .expect(401);
    await request(app).post("/api/extract-image")
      .set("Origin", "http://localhost:5173")
      .send({ image: "data:image/png;base64,aGVsbG8=" })
      .expect(401);
    await request(app).post("/api/history/507f1f77bcf86cd799439011/assistant")
      .set("Origin", "http://localhost:5173")
      .send({ question: "Why?" })
      .expect(401);
  });

  it("requires authentication for every new private REST API surface", async () => {
    const id = "507f1f77bcf86cd799439011";
    const privateApp = createApp();
    await request(privateApp).post("/api/verifications")
      .set("Origin", "http://localhost:5173")
      .send({ claim: "A factual statement needing verification." })
      .expect(401);
    await request(privateApp).get("/api/verifications/jobs/0a3a9aa2-f7bd-46dd-a6de-2c7e8744fa43").expect(401);
    await request(privateApp).get("/api/verifications").expect(401);
    await request(privateApp).get(`/api/verifications/${id}`).expect(401);
    await request(privateApp).delete(`/api/verifications/${id}`)
      .set("Origin", "http://localhost:5173")
      .expect(401);
    await request(privateApp).get(`/api/verifications/${id}/evidence`).expect(401);
    await request(privateApp).post(`/api/verifications/${id}/explain`)
      .set("Origin", "http://localhost:5173")
      .send({ question: "Why this verdict?" })
      .expect(401);
    await request(privateApp).get(`/api/verifications/${id}/export`).expect(401);
    await request(privateApp).get("/api/dashboard/summary").expect(401);
    await request(privateApp).get("/api/dashboard/history").expect(401);
    await request(privateApp).post("/api/saved-reports")
      .set("Origin", "http://localhost:5173")
      .send({ verificationId: id })
      .expect(401);
    await request(privateApp).get("/api/saved-reports").expect(401);
    await request(privateApp).delete(`/api/saved-reports/${id}`)
      .set("Origin", "http://localhost:5173")
      .expect(401);
    await request(privateApp).get("/api/account/settings").expect(401);
    await request(privateApp).delete("/api/account")
      .set("Origin", "http://localhost:5173")
      .send({ password: "long-enough-password", confirmation: "DELETE" })
      .expect(401);
  });

  it("supports logout and destroys the server-side session", async () => {
    await request(app).post("/api/auth/logout")
      .set("Origin", "http://localhost:5173")
      .expect(204);
  });

  it("validates short claims before contacting external services", async () => {
    const response = await request(app)
      .post("/api/analyze")
      .set("Origin", "http://localhost:5173")
      .send({ claim: "no" })
      .expect(400);
    expect(response.body.error).toContain("at least 5");
  });

  it("blocks private article URL destinations before making an outbound request", async () => {
    const response = await request(app)
      .post("/api/analyze")
      .set("Origin", "http://localhost:5173")
      .send({ claim: "http://127.0.0.1/news" })
      .expect(400);
    expect(response.body.error).toContain("public HTTP/HTTPS");
  });

  it("rejects non-HTTP URL schemes instead of treating them as claim text", async () => {
    const response = await request(app)
      .post("/api/analyze")
      .set("Origin", "http://localhost:5173")
      .send({ claim: "file:///etc/passwd" })
      .expect(400);
    expect(response.body.error).toContain("HTTP or HTTPS");
  });

  it("does not fabricate analysis when providers are not configured", async () => {
    const response = await request(app)
      .post("/api/analyze")
      .set("Origin", "http://localhost:5173")
      .send({ claim: "A detailed sample claim for testing" })
      .expect(503);
    expect(response.body.error).toContain("Configure");
    expect(response.body.sources).toBeUndefined();
  });

  it("accepts only image bytes matching the declared media type", () => {
    const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(hasImageSignature("image/png", pngSignature)).toBe(true);
    expect(hasImageSignature("image/jpeg", pngSignature)).toBe(false);
    expect(hasImageSignature("image/webp", Buffer.from("RIFF0000WEBP"))).toBe(true);
  });
});
