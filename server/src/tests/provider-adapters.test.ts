import { afterEach, describe, expect, it, vi } from "vitest";
import { planClaimSearches } from "../ai/assessment.js";
import { config } from "../config/index.js";
import { retrieveEvidence } from "../search/providers.js";

const originalConfig = {
  factCheckKey: config.GOOGLE_FACT_CHECK_API_KEY,
  searchKey: config.WEB_SEARCH_API_KEY,
  llmKey: config.LLM_API_KEY,
};

afterEach(() => {
  config.GOOGLE_FACT_CHECK_API_KEY = originalConfig.factCheckKey;
  config.WEB_SEARCH_API_KEY = originalConfig.searchKey;
  config.LLM_API_KEY = originalConfig.llmKey;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("provider-independent search and claim extraction adapters", () => {
  it("normalizes actual web-search response fields into evidence sources", async () => {
    config.GOOGLE_FACT_CHECK_API_KEY = undefined;
    config.WEB_SEARCH_API_KEY = "test-only-secret";
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      results: [{
        title: "Retrieved fixture result",
        url: "https://publisher.example/story",
        content: "Provider-returned excerpt.",
        published_date: "2026-10-01",
      }],
    }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(retrieveEvidence("test claim")).resolves.toEqual([{
      provider: "Web search",
      publisher: "publisher.example",
      title: "Retrieved fixture result",
      url: "https://publisher.example/story",
      rating: null,
      excerpt: "Provider-returned excerpt.",
      publishedAt: "2026-10-01",
    }]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const requestOptions = fetchMock.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(String(requestOptions.body)).api_key).toBe("test-only-secret");
  });

  it("returns an actionable configuration error instead of fabricated evidence", async () => {
    config.GOOGLE_FACT_CHECK_API_KEY = undefined;
    config.WEB_SEARCH_API_KEY = undefined;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(retrieveEvidence("test claim")).rejects.toThrow(/Configure a Google Fact Check Tools key or web-search provider/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("extracts a structured claim plan from a valid provider JSON completion", async () => {
    config.LLM_API_KEY = "test-only-secret";
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{
        message: {
          content: JSON.stringify({
            claims: [{ text: "A checkable statement.", searchQueries: ["statement evidence"] }],
          }),
        },
      }],
    }), { status: 200, headers: { "content-type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(planClaimSearches("Untrusted source material")).resolves.toEqual({
      claims: [{ text: "A checkable statement.", searchQueries: ["statement evidence"] }],
    });
    const requestOptions = fetchMock.mock.calls[0][1] as RequestInit;
    expect(requestOptions).toMatchObject({ redirect: "error" });
    expect(requestOptions.headers).toMatchObject({ Authorization: "Bearer test-only-secret" });
    expect(JSON.parse(String(requestOptions.body)).messages[1].content).toContain("Untrusted source material");
  });

  it("rejects invalid structured claim extraction output", async () => {
    config.LLM_API_KEY = "test-only-secret";
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ claims: [{ text: "", searchQueries: [] }] }) } }],
    }), { status: 200 })));

    await expect(planClaimSearches("Untrusted source material")).rejects.toMatchObject({
      name: "ProviderRequestError",
      kind: "invalid-response",
    });
  });
});
