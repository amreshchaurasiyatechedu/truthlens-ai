import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { parseProviderJson, ProviderRequestError, requestProviderJson } from "../services/provider-http.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("provider HTTP adapter", () => {
  it("retries a temporary provider failure and parses bounded JSON", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("busy", { status: 503 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ result: "actual provider response" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(requestProviderJson("https://provider.example/api", { method: "GET" }, {
      name: "test",
      retries: 1,
      timeoutMs: 1000,
    })).resolves.toEqual({ result: "actual provider response" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: "error" });
  });

  it("does not retry invalid JSON or expose response details in provider logs", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("secret response body", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(requestProviderJson("https://provider.example/api", { method: "GET" }, {
      name: "test",
      retries: 2,
      timeoutMs: 1000,
    })).rejects.toMatchObject({ name: "ProviderRequestError", kind: "invalid-response" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls.flat().join(" ")).not.toContain("secret response body");
  });

  it("bounds retries and logs a redacted failure for rate limits", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("private provider details", {
      status: 429,
      headers: { "retry-after": "0" },
    }));
    vi.stubGlobal("fetch", fetchMock);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(requestProviderJson("https://provider.example/api", { method: "POST" }, {
      name: "test",
      retries: 1,
      timeoutMs: 1000,
    })).rejects.toBeInstanceOf(ProviderRequestError);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls.flat().join(" ")).not.toContain("private provider details");
  });

  it("rejects responses that exceed the configured byte limit", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ value: "too large" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(requestProviderJson("https://provider.example/api", { method: "GET" }, {
      name: "test",
      retries: 0,
      maxResponseBytes: 4,
      timeoutMs: 1000,
    })).rejects.toMatchObject({ kind: "invalid-response" });
  });

  it("rejects a provider payload that fails its response schema", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const schema = z.object({ results: z.array(z.string()) });
    expect(() => parseProviderJson({ results: "not-an-array" }, schema, "test"))
      .toThrow(ProviderRequestError);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls.flat().join(" ")).not.toContain("not-an-array");
  });

  it("retries timed-out provider requests only within the configured bound", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new DOMException("timeout", "TimeoutError"));
    vi.stubGlobal("fetch", fetchMock);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(requestProviderJson("https://provider.example/api", { method: "GET" }, {
      name: "test",
      retries: 1,
      timeoutMs: 1000,
    })).rejects.toMatchObject({ kind: "timeout" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledTimes(1);
  });
});
